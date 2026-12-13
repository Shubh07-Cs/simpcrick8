import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { judge, resolveShot, timingMultiplier, ballLineAt, lengthOf, autoShot, DIFFICULTY } from "../game/engine";
import { THEMES, BATS, TRAILS, byId } from "../game/shop";
import { sfx } from "../game/audio";
import { drawBatter, drawBowler } from "./characters";

// ---- Layout (logical units, based on the 390 x 844 Stitch gameplay design) ----
const H = 844;
const FAR_Y = 348;
const RELEASE_Y = 380;
const ZONE_Y = 690; // where bat meets ball: just in front of the batter
const STUMPS_Y = 728;
const U_STUMPS = Math.pow((STUMPS_Y - 4 - RELEASE_Y) / (ZONE_Y - RELEASE_Y), 1 / 1.35);
const SWIPE_PX = 26; // finger movement that turns a tap into a swipe
const GESTURE_MS = 140; // how long we wait to see if a tap becomes a swipe

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const groundY = (u) => RELEASE_Y + (ZONE_Y - RELEASE_Y) * Math.pow(Math.max(0, u), 1.35);
const depthScale = (y) => 0.35 + 0.65 * clamp((y - FAR_Y) / (744 - FAR_Y), 0, 1.3);

const CROWD_COLORS = ["#FFB52E", "#3ED6B5", "#E8364F", "#FFFFFF", "#FFE066", "#2A2FC9"];
const CONFETTI = ["#FFB52E", "#3ED6B5", "#E8364F", "#FFE066", "#FFFFFF", "#7C3AED"];
const LENGTH_COLOR = { yorker: "#B794FF", full: "#3ED6B5", good: "#FFB52E", short: "#E8364F" };
const LENGTH_TEXT = { yorker: "YORKER", full: "FULL", good: "GOOD", short: "SHORT" };

function ballHeight(d, u) {
  const h0 = 125;
  if (u <= d.bounceAt) {
    const k = u / d.bounceAt;
    return h0 * (1 - k * k);
  }
  const span = 1.3 - d.bounceAt;
  const k = (u - d.bounceAt) / span;
  return d.bounceHeight * 2.2 * k * (1.6 - k);
}

const ballX = (cx, d, u) => cx + ballLineAt(d, u);

/** Which way the line guide points at progress u. */
function guideZone(d, u) {
  const ub = Math.min(d.bounceAt, 1);
  if (d.swing && u > ub * 0.6) return d.zone;
  return u < ub ? d.preZone : d.zone;
}

const PitchView = forwardRef(function PitchView(
  { difficulty, batter, bowler, paused, hints, onRelease, onResolve, onDone, look, timingRing, auto, loftMode, onToggleLoft },
  ref,
) {
  const canvasRef = useRef(null);
  const props = useRef({});
  props.current = { difficulty, batter, bowler, paused, hints, onRelease, onResolve, onDone, look, timingRing, auto, loftMode, onToggleLoft };

  const S = useRef({
    clock: 0,
    phase: "idle",
    t0: 0,
    release: 0,
    delivery: null,
    tapped: false,
    judged: null,
    result: null,
    resolved: false,
    swingT: -9999,
    shot: null,
    stumpsBroken: -1,
    bounced: false,
    doneAt: 0,
    particles: [],
    trail: [],
    shake: 0,
    excite: 0,
    label: null,
    lastBallPos: null,
    pending: null,
    puffs: [],
    flash: null,
    shotType: "ground",
    slowUntil: 0,
    turnFlash: null,
  });

  /** Lock in a shot: aim + shot type, timed from the moment the finger went down. */
  const commit = (aim, shot, atClock) => {
    const s = S.current;
    s.pending = null;
    if (s.phase !== "flight" || s.tapped) return;
    // Easy mode: you only time it, the game picks direction and shot
    if (props.current.auto && shot !== "defend") ({ aim, shot } = autoShot(s.delivery));
    s.tapped = true;
    s.aim = aim;
    s.shotType = shot;
    s.swingT = atClock;
    if (shot !== "defend") sfx.swing();
    const d = s.delivery;
    const arrival = s.release + d.travel;
    const judged = judge(atClock - arrival, props.current.difficulty, timingMultiplier(d, aim, shot));
    s.judged = judged;
    const result = resolveShot(judged.grade, d, { shot, aim, early: judged.early });
    s.result = result;
    if (["six", "four", "runs", "edgeRuns", "caught", "deepCaught", "stopped", "topEdge", "blocked"].includes(result.kind)) {
      startShot(result, aim);
      fireResolve();
    }
    // misses (bowled / lbw / beaten) resolve when the ball gets there
  };

  /** Finger/mouse down: start the swing now, decide the shot type from the gesture. */
  const press = (aim, y) => {
    const s = S.current;
    if (props.current.paused) return;
    sfx.unlock();
    if (s.phase !== "flight" || s.tapped) {
      if (s.phase === "idle") {
        s.swingT = s.clock;
        s.aim = aim;
        s.shotType = "ground";
      }
      return;
    }
    // Easy mode needs no swipe, so commit straight away
    if (props.current.auto) {
      commit(aim, "ground", s.clock);
      return;
    }
    s.pending = { aim, y, at: s.clock };
  };
  const move = (y) => {
    const s = S.current;
    const p = s.pending;
    if (!p) return;
    if (y - p.y < -SWIPE_PX) commit(p.aim, "loft", p.at);
    else if (y - p.y > SWIPE_PX) commit("straight", "defend", p.at);
  };
  const tapShot = () => (props.current.loftMode ? "loft" : "ground");
  const release = () => {
    const p = S.current.pending;
    if (p) commit(p.aim, tapShot(), p.at);
  };

  const fireResolve = () => {
    const s = S.current;
    if (s.resolved) return;
    s.resolved = true;
    const k = s.result.kind;
    if (k === "six") {
      sfx.hit(1.2);
      setTimeout(() => sfx.cheer(2), 90);
      s.excite = 1.4;
    } else if (k === "four") {
      sfx.hit(1);
      setTimeout(() => sfx.cheer(1), 90);
      s.excite = 1;
    } else if (k === "runs") {
      sfx.hit(s.result.dab ? 0.3 : 0.6);
      s.excite = 0.3;
    } else if (k === "deepCaught" || k === "topEdge") {
      sfx.hit(0.7);
      sfx.wicket();
      s.excite = 1;
    } else if (k === "stopped") {
      sfx.hit(0.8);
      s.excite = 0.4;
    } else if (k === "blocked") {
      sfx.bounce();
    } else if (k === "edgeRuns" || k === "caught") {
      sfx.edge();
      if (k === "caught") sfx.wicket();
      s.excite = k === "caught" ? 0.9 : 0.2;
    } else if (k === "bowled" || k === "lbw") {
      sfx.wicket();
      s.excite = 0.9;
    }
    if (s.result.out) s.outAt = s.clock;
    props.current.onResolve?.(s.result, s.judged, s.delivery);
  };

  const startShot = (result, aim) => {
    const s = S.current;
    const kind = result.kind;
    const from = s.lastBallPos ?? { x: s.cx, y: ZONE_Y, h: 20, sc: 0.85 };
    const cx = s.cx;
    const dir = aim === "left" ? -1 : aim === "right" ? 1 : Math.random() < 0.5 ? -0.25 : 0.25;
    const jitter = () => (Math.random() - 0.5) * 40;
    const depth = s.delivery.field?.[aim];
    const spot = fielderSpot(cx, aim, depth ?? "deep");
    let shot;
    if (kind === "six") shot = { to: { x: cx + dir * 150 + jitter(), y: 150 }, lift: 190, dur: 1150, endScale: 0.22 };
    else if (kind === "four" && result.shot === "loft") shot = { to: { x: cx + dir * 185 + jitter(), y: 296 }, lift: 120, dur: 1000, endScale: 0.4 };
    else if (kind === "four") shot = { to: { x: cx + dir * 190 + jitter(), y: 300 }, lift: 14, dur: 950, endScale: 0.42 };
    else if (kind === "runs" && result.cutOff) shot = { to: { x: spot.x, y: spot.y + 8 }, lift: 12, dur: 950, endScale: 0.42, deep: aim };
    else if (kind === "runs") shot = { to: { x: cx + dir * (result.dab ? 50 : 120) + jitter(), y: result.dab ? 600 : 490 + Math.random() * 50 }, lift: result.shot === "loft" ? 70 : 20, dur: result.dab ? 500 : 750, endScale: 0.6 };
    else if (kind === "edgeRuns") shot = { to: { x: cx + (dir || 1) * 160, y: 800 }, lift: 30, dur: 650, endScale: 1.1 };
    else if (kind === "deepCaught") shot = { to: { x: spot.x, y: spot.y }, lift: 150, dur: 1000, endScale: 0.42, deep: aim };
    else if (kind === "stopped") shot = { to: { x: spot.x + 10, y: spot.y + 6 }, lift: 10, dur: 700, endScale: 0.5, deep: aim };
    else if (kind === "topEdge") shot = { to: { x: cx - 40, y: 770 }, lift: 260, dur: 1150, endScale: 1.1, caught: true };
    else if (kind === "blocked") shot = { to: { x: from.x + (Math.random() - 0.5) * 20, y: ZONE_Y + 36 }, lift: 6, dur: 450, endScale: from.sc, dead: true };
    else shot = { to: { x: cx + 62, y: 770 }, lift: 90, dur: 700, endScale: 1.1, caught: true };
    s.shot = { ...shot, kind, from, start: s.clock };
    s.phase = "shot";
    if (kind !== "blocked") s.flash = { x: from.x, y: from.y - from.h * from.sc, at: s.clock, big: kind === "six" || kind === "four" };
    const now = performance.now();
    if (kind === "six") {
      s.shake = 14;
      s.slowUntil = now + 480;
      burst(s, from.x, from.y - from.h * from.sc, 22, ["#FFE066", "#FFFFFF"], 4);
    } else if (kind === "four") {
      s.shake = 7;
      s.slowUntil = now + 260;
      burst(s, from.x, from.y - from.h * from.sc, 10, ["#FFFFFF"], 3);
    }
  };

  useImperativeHandle(ref, () => ({
    bowl(delivery) {
      const s = S.current;
      Object.assign(s, {
        phase: "runup",
        t0: s.clock,
        delivery,
        tapped: false,
        judged: null,
        result: null,
        resolved: false,
        shot: null,
        stumpsBroken: -1,
        bounced: false,
        trail: [],
        shotTrail: [],
        shotBall: null,
        label: null,
        lastBallPos: null,
        pending: null,
        turnFlash: null,
        shotType: "ground",
        lastGuide: null,
      });
    },
    commit,
  }));

  // test hook (only with ?debug in the URL)
  useEffect(() => {
    if (window.location.search.includes("debug")) window.__sc8 = S.current;
  }, []);

  // keyboard: arrows/A/D/W/Space aim, hold Shift to loft, Down/S to defend
  useEffect(() => {
    const onKey = (e) => {
      if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement) return;
      const c = e.code;
      let aim = null;
      if (c === "KeyL") {
        props.current.onToggleLoft?.();
        e.preventDefault();
        return;
      }
      let shot = e.shiftKey || props.current.loftMode ? "loft" : "ground";
      if (c === "ArrowLeft" || c === "KeyA") aim = "left";
      else if (c === "ArrowRight" || c === "KeyD") aim = "right";
      else if (["Space", "Enter", "ArrowUp", "KeyW"].includes(c)) aim = "straight";
      else if (c === "ArrowDown" || c === "KeyS") {
        aim = "straight";
        shot = "defend";
      }
      if (!aim) return;
      e.preventDefault();
      if (e.repeat || props.current.paused) return;
      sfx.unlock();
      const s = S.current;
      if (s.phase === "idle") {
        s.swingT = s.clock;
        s.aim = aim;
        s.shotType = shot;
        return;
      }
      commit(aim, shot, s.clock);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // main loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const g = canvas.getContext("2d");
    let raf = 0;
    let last = performance.now();
    let view = { w: 1, h: 1, dpr: 1, scale: 1, lw: 390 };

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      // wide screens: trim some sky so the pitch is bigger
      const crop = r.width > r.height ? 90 : 0;
      const scale = r.height / (H - crop);
      view = { w: r.width, h: r.height, dpr, scale, lw: r.width / scale, crop };
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const frame = (now) => {
      let dt = Math.min(50, now - last);
      last = now;
      const s = S.current;
      // hit-stop and slow motion on big hits
      if (now < s.slowUntil) dt *= 0.35;
      if (!props.current.paused) {
        s.clock += dt;
        update(s, dt);
      }
      draw(g, view, s, props.current);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function update(s, dt) {
    const p = props.current;
    s.excite = Math.max(0, s.excite - dt / 2200);
    s.shake = Math.max(0, s.shake - dt / 40);
    s.particles = s.particles.filter((q) => (q.life -= dt) > 0);
    for (const q of s.particles) {
      q.vy += q.g * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.rot += q.vr * dt;
    }

    const d = s.delivery;
    // a tap that never became a swipe
    if (s.pending && s.clock - s.pending.at > GESTURE_MS) commit(s.pending.aim, tapShot(), s.pending.at);

    if (s.phase === "runup" && s.clock - s.t0 >= d.runup) {
      s.phase = "flight";
      s.release = s.clock;
      sfx.bowl();
      if (d.superBall) s.label = { text: "SUPER BALL!", at: s.clock };
      else if (p.hints) {
        const disguised = d.type === "googly" && p.difficulty === "hard";
        s.label = { text: disguised ? "Leg-break?" : d.name, sub: d.speedLabel, at: s.clock };
      }
      p.onRelease?.(d);
    }

    if (s.phase === "flight") {
      const u = (s.clock - s.release) / d.travel;
      if (!s.bounced && d.bounceAt <= 1 && u >= d.bounceAt) {
        s.bounced = true;
        s.puffs.push({ x: ballX(s.cx, d, u), y: groundY(u), at: s.clock, sc: depthScale(groundY(u)) });
        sfx.bounce();
        burst(s, ballX(s.cx, d, u), groundY(u), 5, ["#C49354", "#B98749"], 1.2, 0.0006);
      }
      const gz = guideZone(d, u);
      if (s.lastGuide && gz !== s.lastGuide) s.turnFlash = { at: s.clock, text: d.bowler === "spin" ? "TURN!" : "SWING!" };
      s.lastGuide = gz;
      // never swung → decide
      const edgeMs = DIFFICULTY[p.difficulty].windows.edge;
      if (!s.tapped && !s.pending && !s.result && s.clock - (s.release + d.travel) > edgeMs) {
        s.result = resolveShot("miss", d, { shot: "none" });
      }
      if (s.result && !s.resolved) {
        const k = s.result.kind;
        if (k === "bowled" && u >= U_STUMPS) {
          s.stumpsBroken = s.clock;
          s.shake = 9;
          burst(s, s.cx, STUMPS_Y - 4, 10, ["#FFB52E", "#FFE066"], 3.2, 0.002);
          fireResolve();
          s.doneAt = s.clock + 1100;
          s.phase = "after";
        } else if (k === "lbw" && u >= 1.06) {
          s.shake = 5;
          s.lbwAt = s.clock;
          fireResolve();
          s.doneAt = s.clock + 1000;
          s.phase = "after";
        } else if (k !== "bowled" && k !== "lbw" && u >= 1.2) {
          fireResolve();
          s.doneAt = s.clock + 550;
          s.phase = "after";
        }
      }
    }

    if (s.phase === "shot") {
      const sh = s.shot;
      const k = (s.clock - sh.start) / sh.dur;
      if (sh.kind === "six" && k > 0.82 && !sh.confetti) {
        sh.confetti = true;
        // camera flashes around the stands
        for (let i = 0; i < 26; i++) {
          s.particles.push({
            x: Math.random() * s.cx * 2,
            y: 236 + Math.random() * 30,
            vx: 0,
            vy: 0,
            g: 0,
            life: 150 + Math.random() * 500,
            max: 400,
            color: "#FFFFFF",
            size: 2 + Math.random() * 2.5,
            rot: 0,
            vr: 0,
          });
        }
        burst(s, sh.to.x, sh.to.y, 40, CONFETTI, 3.5, 0.0012, true);
      }
      if (k >= 1) {
        s.phase = "after";
        s.doneAt = s.clock + (sh.kind === "six" ? 600 : 350);
      }
    }

    if (s.phase === "after" && s.clock >= s.doneAt) {
      s.phase = "idle";
      p.onDone?.(s.result);
    }
  }

  const aimFromX = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const f = (e.clientX - r.left) / r.width;
    return f < 0.38 ? "left" : f > 0.62 ? "right" : "straight";
  };

  return (
    <canvas
      ref={canvasRef}
      className="pitch-canvas"
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        press(aimFromX(e), e.clientY);
      }}
      onPointerMove={(e) => move(e.clientY)}
      onPointerUp={release}
      onPointerCancel={release}
      aria-label="Cricket pitch. Tap left, middle or right to play a shot. Swipe up to loft, swipe down to defend."
    />
  );
});

export default PitchView;

// ---------- particles ----------
function burst(s, x, y, n, colors, speed = 2, grav = 0.001, confetti = false) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = (0.3 + Math.random()) * speed * 0.1;
    s.particles.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - (confetti ? 0.25 : 0.08),
      g: grav,
      life: confetti ? 1600 + Math.random() * 800 : 450 + Math.random() * 300,
      max: confetti ? 2400 : 750,
      color: colors[i % colors.length],
      size: confetti ? 5 + Math.random() * 4 : 2 + Math.random() * 3,
      rot: Math.random() * 6,
      vr: (Math.random() - 0.5) * 0.02,
      confetti,
    });
  }
}

// ---------- drawing ----------
function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

function draw(g, view, s, p) {
  const { dpr, scale, lw, crop = 0 } = view;
  g.setTransform(dpr * scale, 0, 0, dpr * scale, 0, -crop * dpr * scale);
  const cx = lw / 2;
  s.cx = cx;
  const t = s.clock;

  const look = p.look ?? {};
  const theme = byId(THEMES, look.theme);
  const bat = byId(BATS, look.bat);
  const trail = byId(TRAILS, look.trail);

  // static scenery is drawn once into cached layers (much lighter, esp. in Firefox)
  const key = `${g.canvas.width}x${g.canvas.height}|${theme.id}|${crop}`;
  if (!bgCache || bgCache.key !== key) {
    const layer = (fn) => {
      const c = document.createElement("canvas");
      c.width = g.canvas.width;
      c.height = g.canvas.height;
      const lg = c.getContext("2d");
      lg.setTransform(dpr * scale, 0, 0, dpr * scale, 0, -crop * dpr * scale);
      fn(lg);
      return c;
    };
    bgCache = {
      key,
      back: layer((lg) => drawStadium(lg, lw, cx, 0, 0, theme, "back")),
      front: layer((lg) => {
        drawStadium(lg, lw, cx, 0, 0, theme, "front");
        drawField(lg, lw, cx, H, theme);
      }),
    };
  }
  const sx = s.shake > 0 ? (Math.random() - 0.5) * s.shake : 0;
  const sy = s.shake > 0 ? (Math.random() - 0.5) * s.shake : 0;
  const px = dpr * scale;
  g.setTransform(1, 0, 0, 1, sx * px, sy * px);
  g.drawImage(bgCache.back, 0, 0);
  g.setTransform(px, 0, 0, px, sx * px, (sy - crop) * px);
  drawStadium(g, lw, cx, t, s.excite, theme, "crowd");
  g.setTransform(1, 0, 0, 1, sx * px, sy * px);
  g.drawImage(bgCache.front, 0, 0);
  g.setTransform(px, 0, 0, px, sx * px, (sy - crop) * px);
  g.save();

  const d = s.delivery;
  // ring glow grows as the ball comes in
  let ringHeat = 0;
  if (s.phase === "flight" && d) {
    const u = (t - s.release) / d.travel;
    ringHeat = clamp((u - 0.55) / 0.45);
  }
  drawFarStumps(g, cx);
  drawFielders(g, cx, s, t, p.bowler);
  drawBowler(g, cx, s, p.bowler, depthScale);
  drawHitZone(g, cx, t, ringHeat, d?.superBall && s.phase !== "idle");

  // ball in flight (behind the batter only after passing him)
  let ballPos = null;
  if (d && (s.phase === "flight" || (s.phase === "after" && !s.shot))) {
    const cap = s.stumpsBroken > 0 ? U_STUMPS : s.result?.kind === "lbw" ? 1.06 : 1.45;
    const u = Math.min((t - s.release) / d.travel, cap);
    if (u >= 0) {
      const y = groundY(u);
      const sc = depthScale(y);
      const h = ballHeight(d, u);
      ballPos = { x: ballX(cx, d, u), y, h, sc, u };
      s.lastBallPos = ballPos;
    }
  }

  const drawBallNow = () => {
    if (!ballPos) return;
    drawBall(g, ballPos.x, ballPos.y, ballPos.h, ballPos.sc, d.superBall, s, trail);
  };

  if (ballPos && ballPos.u < 1.12) drawBallNow();
  drawNearStumps(g, cx, s, t);
  drawBatter(g, cx, s, t, p.batter, bat);
  if (d) drawReadAids(g, cx, s, t, p.difficulty);
  if (d && p.timingRing) drawTimingRing(g, cx, s, t, p.difficulty);
  if (ballPos && ballPos.u >= 1.12) drawBallNow();

  if (s.shot) drawShotBall(g, s, t, trail);

  // bounce dust puffs
  s.puffs = (s.puffs ?? []).filter((q) => t - q.at < 450);
  for (const q of s.puffs) {
    const k = (t - q.at) / 450;
    g.globalAlpha = 0.5 * (1 - k);
    g.fillStyle = "#D8B27A";
    g.beginPath();
    g.ellipse(q.x, q.y, (8 + k * 26) * q.sc, (3 + k * 8) * q.sc, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  // bat-on-ball flash
  if (s.flash && t - s.flash.at < 180) {
    const k = (t - s.flash.at) / 180;
    const R = (s.flash.big ? 34 : 20) * (0.5 + k);
    g.save();
    g.translate(s.flash.x, s.flash.y);
    g.globalAlpha = 1 - k;
    g.strokeStyle = "#FFFFFF";
    g.lineWidth = 3;
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      g.moveTo(Math.cos(a) * R * 0.4, Math.sin(a) * R * 0.4);
      g.lineTo(Math.cos(a) * R, Math.sin(a) * R);
    }
    g.stroke();
    g.fillStyle = "rgba(255,255,220,0.8)";
    g.beginPath();
    g.arc(0, 0, R * 0.35, 0, Math.PI * 2);
    g.fill();
    g.restore();
    g.globalAlpha = 1;
  }

  // particles
  for (const q of s.particles) {
    g.globalAlpha = clamp(q.life / (q.max * 0.5));
    g.fillStyle = q.color;
    if (q.confetti) {
      g.save();
      g.translate(q.x, q.y);
      g.rotate(q.rot);
      g.fillRect(-q.size / 2, -q.size / 4, q.size, q.size / 2);
      g.restore();
    } else {
      g.beginPath();
      g.arc(q.x, q.y, q.size, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.globalAlpha = 1;

  // delivery label
  if (s.label && t - s.label.at < 900) {
    const a = clamp(1 - (t - s.label.at - 600) / 300);
    g.globalAlpha = a;
    g.font = "italic 900 15px Nunito, sans-serif";
    const w = g.measureText(s.label.text).width + 22;
    const lx = cx - 30 - w;
    rr(g, lx, 300, w, 26, 13);
    g.fillStyle = s.label.text === "SUPER BALL!" ? "#FFB52E" : "#0B0F3A";
    g.fill();
    g.strokeStyle = "#FFE066";
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = s.label.text === "SUPER BALL!" ? "#0B0F3A" : "#FFFFFF";
    g.textBaseline = "middle";
    g.fillText(s.label.text, lx + 11, 314);
    // ball speed tag under the delivery name
    if (s.label.sub) {
      g.font = "900 12px Nunito, sans-serif";
      const sw = g.measureText(s.label.sub).width + 18;
      const sx2 = cx - 30 - sw;
      rr(g, sx2, 332, sw, 22, 11);
      g.fillStyle = "#FFE066";
      g.fill();
      g.fillStyle = "#0B0F3A";
      g.fillText(s.label.sub, sx2 + 9, 343);
    }
    g.globalAlpha = 1;
  }
  g.restore();
}

let bgCache = null;

function drawStadium(g, lw, cx, t, excite, theme, part) {
  if (part === "crowd") return drawCrowd(g, lw, cx, t, excite, theme);
  if (part === "front") return drawCushion(g, lw, cx, theme);
  const sky = g.createLinearGradient(0, 0, 0, 295);
  sky.addColorStop(0, theme.sky[0]);
  sky.addColorStop(1, theme.sky[1]);
  g.fillStyle = sky;
  g.fillRect(0, 0, lw, 300);
  const glow = g.createRadialGradient(cx, 180, 10, cx, 180, 320);
  glow.addColorStop(0, theme.glow);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, lw, 300);
  if (theme.sun) {
    const sx = cx + 120;
    const sun = g.createRadialGradient(sx, 120, 4, sx, 120, 70);
    sun.addColorStop(0, "rgba(255,250,220,1)");
    sun.addColorStop(0.35, "rgba(255,230,150,0.9)");
    sun.addColorStop(1, "rgba(255,200,120,0)");
    g.fillStyle = sun;
    g.beginPath();
    g.arc(sx, 120, 70, 0, Math.PI * 2);
    g.fill();
  }
  // floodlights
  for (const fx of theme.lights ? [cx - 157, cx + 157, cx - 330, cx + 330] : []) {
    if (fx < -40 || fx > lw + 40) continue;
    g.fillStyle = "#171B45";
    g.fillRect(fx - 3, 138, 6, 80);
    rr(g, fx - 17, 122, 34, 20, 5);
    g.fillStyle = "#1E2359";
    g.fill();
    g.strokeStyle = "#575B89";
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = "#FFE066";
    for (const o of [-8, 0, 8]) {
      g.beginPath();
      g.arc(fx + o, 132, 3, 0, Math.PI * 2);
      g.fill();
    }
    const beam = g.createRadialGradient(fx, 132, 2, fx, 132, 40);
    beam.addColorStop(0, "rgba(255,224,102,0.35)");
    beam.addColorStop(1, "rgba(255,224,102,0)");
    g.fillStyle = beam;
    g.fillRect(fx - 40, 92, 80, 80);
  }

  // stands
  const curve = (y0) => {
    g.beginPath();
    g.moveTo(0, y0 + 24);
    g.quadraticCurveTo(cx, y0, lw, y0 + 24);
    g.lineTo(lw, 300);
    g.lineTo(0, 300);
    g.closePath();
  };
  curve(204, 296);
  g.fillStyle = theme.stands[0];
  g.fill();
  curve(224, 296);
  g.fillStyle = theme.stands[1];
  g.fill();
}

function drawCrowd(g, lw, cx, t, excite, theme) {
  if (theme.neon) {
    g.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      g.strokeStyle = ["rgba(62,214,181,0.5)", "rgba(124,58,237,0.6)", "rgba(232,54,79,0.45)"][i];
      g.beginPath();
      g.moveTo(0, 190 + i * 9);
      g.quadraticCurveTo(cx, 160 + i * 9 + Math.sin(t / 400 + i) * 6, lw, 190 + i * 9);
      g.stroke();
    }
  }
  // one path per colour instead of one per person
  const amp = 1.5 + excite * 7;
  const paths = CROWD_COLORS.map(() => new Path2D());
  for (let row = 0; row < 2; row++) {
    const baseY = row === 0 ? 246 : 259;
    const rad = row ? 8 : 7.5;
    for (let i = 0, x = (row ? 26 : 18) - ((cx - 195) % 18 + 18) % 18; x < lw + 10; i++, x += row ? 20 : 18) {
      const dx = (x - cx) / (lw / 2);
      const y = baseY + dx * dx * 8 + Math.sin(t / (110 - excite * 30) + i * 1.7 + row) * amp * (0.4 + ((i * 7) % 5) / 5);
      const path = paths[(i * 3 + row * 2) % CROWD_COLORS.length];
      path.moveTo(x + rad, y);
      path.arc(x, y, rad, 0, Math.PI * 2);
    }
  }
  paths.forEach((path, i) => {
    g.fillStyle = CROWD_COLORS[i];
    g.fill(path);
  });
}

function drawCushion(g, lw, cx, theme) {
  g.beginPath();
  g.moveTo(0, 278 + 14);
  g.quadraticCurveTo(cx, 262, lw, 278 + 14);
  g.lineTo(lw, 294 + 10);
  g.quadraticCurveTo(cx, 278, 0, 294 + 10);
  g.closePath();
  g.fillStyle = theme.cushion;
  g.fill();
  g.strokeStyle = theme.neon ? "#3ED6B5" : "#FFB52E";
  g.lineWidth = 3;
  g.stroke();
}

function drawField(g, lw, cx, h, theme) {
  g.fillStyle = theme.grass[0];
  g.beginPath();
  g.moveTo(0, 300);
  g.quadraticCurveTo(cx, 280, lw, 300);
  g.lineTo(lw, h);
  g.lineTo(0, h);
  g.fill();
  g.fillStyle = theme.grass[1];
  for (const [a, b] of [[330, 395], [465, 545], [625, 725]]) g.fillRect(0, a, lw, b - a);

  g.setLineDash([10, 8]);
  g.strokeStyle = "rgba(255,255,255,0.35)";
  g.lineWidth = 3;
  g.beginPath();
  g.ellipse(cx, 535, 175, 185, 0, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);

  const pg = g.createLinearGradient(0, 348, 0, h);
  pg.addColorStop(0, "#B98749");
  pg.addColorStop(1, "#D8A96A");
  g.fillStyle = pg;
  g.beginPath();
  g.moveTo(cx - 31, 348);
  g.lineTo(cx + 31, 348);
  g.lineTo(cx + 97, h);
  g.lineTo(cx - 97, h);
  g.closePath();
  g.fill();
  g.strokeStyle = "#9C6E35";
  g.lineWidth = 3;
  g.stroke();
  g.fillStyle = "rgba(196,147,84,0.45)";
  g.beginPath();
  g.moveTo(cx - 11, 350);
  g.lineTo(cx + 11, 350);
  g.lineTo(cx + 31, h);
  g.lineTo(cx - 31, h);
  g.fill();

  g.strokeStyle = "rgba(255,255,255,0.9)";
  g.lineWidth = 2.5;
  for (const [y, w] of [[366, 39], [382, 43]]) {
    g.beginPath();
    g.moveTo(cx - w, y);
    g.lineTo(cx + w, y);
    g.stroke();
  }
  g.lineWidth = 4;
  for (const [y, w] of [[696, 83], [744, 93]]) {
    g.beginPath();
    g.moveTo(cx - w, y);
    g.lineTo(cx + w, y);
    g.stroke();
  }
}

function drawFarStumps(g, cx) {
  g.save();
  g.translate(cx, 344);
  for (const x of [-10, -1.75, 6.5]) {
    rr(g, x, 0, 3.5, 22, 1.5);
    g.fillStyle = "#FFE066";
    g.fill();
  }
  g.fillStyle = "#FFB52E";
  g.fillRect(-9, -2, 8, 2.5);
  g.fillRect(1, -2, 8, 2.5);
  g.restore();
}

function drawHitZone(g, cx, t, heat, gold) {
  const pulse = 1 + Math.sin(t / 143) * 0.035 + heat * 0.08;
  g.save();
  g.translate(cx, ZONE_Y);
  g.scale(pulse, pulse);
  // cheap glow: a wide, soft stroke under the ring
  g.beginPath();
  g.ellipse(0, 0, 50, 22, 0, 0, Math.PI * 2);
  g.strokeStyle = gold ? "rgba(255,224,102,0.35)" : `rgba(255,181,46,${0.18 + heat * 0.3})`;
  g.lineWidth = 14 + heat * 10 + (gold ? 6 : 0);
  g.stroke();
  const fill = g.createRadialGradient(0, 0, 2, 0, 0, 50);
  fill.addColorStop(0, `rgba(255,224,102,${0.35 + heat * 0.3})`);
  fill.addColorStop(0.75, "rgba(255,181,46,0.18)");
  fill.addColorStop(1, "rgba(255,181,46,0.02)");
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(0, 0, 50, 22, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = gold ? "#FFE066" : "#FFB52E";
  g.lineWidth = 5;
  g.stroke();
  g.setLineDash([6, 5]);
  g.lineDashOffset = -t / 40;
  g.strokeStyle = "#FFE066";
  g.lineWidth = 2.5;
  g.beginPath();
  g.ellipse(0, 0, 34, 14, 0, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);
  g.restore();
}

function drawBall(g, x, y, h, sc, superBall, s, trail) {
  const r = 12 * sc;
  // shadow: smaller and fainter the higher the ball is
  const hk = 1 / (1 + h * 0.012);
  g.globalAlpha = 0.32 * hk;
  g.fillStyle = "#0B0F3A";
  g.beginPath();
  g.ellipse(x, y, r * 1.2 * hk, r * 0.5 * hk, 0, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
  const by = y - h * sc;
  // trail
  s.trail.push({ x, y: by });
  if (s.trail.length > 7) s.trail.shift();
  s.trail.forEach((q, i) => {
    g.globalAlpha = (i / s.trail.length) * (trail.id === "classic" ? 0.35 : 0.6);
    g.fillStyle = superBall ? "#FFE066" : trail.colors[(i + Math.floor(s.clock / 60)) % trail.colors.length];
    g.beginPath();
    g.arc(q.x, q.y, r * (0.4 + i / 14), 0, Math.PI * 2);
    g.fill();
  });
  g.globalAlpha = 1;
  drawBallBody(g, x, by, r, superBall, s.clock / (s.delivery?.bowler === "spin" ? 22 : 40));
}

function drawBallBody(g, x, y, r, superBall, rot = 0) {
  if (superBall) {
    // cheap halo
    g.fillStyle = "rgba(255,224,102,0.28)";
    g.beginPath();
    g.arc(x, y, r * 2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "rgba(255,224,102,0.35)";
    g.beginPath();
    g.arc(x, y, r * 1.45, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = superBall ? "#FFB52E" : "#E8364F";
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "#FFFFFF";
  g.lineWidth = Math.max(1, r / 5);
  g.stroke();
  // seam, rotating so the ball visibly spins
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.strokeStyle = "#FFE066";
  g.lineWidth = Math.max(0.8, r / 6);
  g.beginPath();
  g.ellipse(0, 0, r * 0.35, r * 0.92, 0, 0, Math.PI * 2);
  g.stroke();
  g.restore();
}

function drawShotBall(g, s, t, trail) {
  const sh = s.shot;
  const k = clamp((t - sh.start) / sh.dur);
  const e = easeOut(k);
  const x = lerp(sh.from.x, sh.to.x, e);
  const gy = lerp(sh.from.y, sh.to.y, e);
  const lift = Math.sin(Math.PI * k) * sh.lift + lerp(sh.from.h * sh.from.sc, 0, k);
  const sc = lerp(sh.from.sc, sh.endScale, e);
  const r = 12 * sc * (sh.kind === "six" ? 1 + Math.sin(Math.PI * k) * 0.8 : 1);
  if (sh.kind === "six" && k > 0.92) return; // gone into the crowd
  if (sh.deep && k >= 1) return; // safely in the fielder's hands
  s.shotBall = { x, y: gy };
  // trail
  s.shotTrail = s.shotTrail ?? [];
  s.shotTrail.push({ x, y: gy - lift, r });
  if (s.shotTrail.length > 9) s.shotTrail.shift();
  if (trail.id !== "classic" || sh.kind === "six") {
    s.shotTrail.forEach((q, i) => {
      g.globalAlpha = (i / s.shotTrail.length) * 0.55;
      g.fillStyle = trail.colors[(i + Math.floor(t / 60)) % trail.colors.length];
      g.beginPath();
      g.arc(q.x, q.y, q.r * (0.3 + i / 12), 0, Math.PI * 2);
      g.fill();
    });
  }
  g.globalAlpha = 0.25;
  g.fillStyle = "#0B0F3A";
  g.beginPath();
  g.ellipse(x, gy, r, r * 0.4, 0, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
  drawBallBody(g, x, gy - lift, r, s.delivery?.superBall, t / 25);
  if (sh.caught && k > 0.9) {
    // keeper's gloves
    g.fillStyle = "#FFB52E";
    g.strokeStyle = "#0B0F3A";
    g.lineWidth = 2;
    for (const o of [-9, 9]) {
      rr(g, x + o - 8, gy - lift - 6, 16, 18, 6);
      g.fill();
      g.stroke();
    }
  }
}

function drawNearStumps(g, cx, s, t) {
  const broken = s.stumpsBroken > 0;
  const bt = broken ? clamp((t - s.stumpsBroken) / 450) : 0;
  g.save();
  g.translate(cx, STUMPS_Y);
  [-22, -3.5, 15].forEach((x, i) => {
    g.save();
    g.translate(x + 3.5, 44);
    if (broken) g.rotate(easeOut(bt) * [-0.5, 0.15, 0.6][i]);
    rr(g, -3.5, -44, 7, 44, 3);
    g.fillStyle = "#FFE066";
    g.fill();
    g.strokeStyle = "#805600";
    g.lineWidth = 2;
    g.stroke();
    g.restore();
  });
  // bails
  const fly = easeOut(bt);
  [[-20, -1], [4, 1]].forEach(([x, dir]) => {
    g.save();
    g.translate(x + 8 + dir * fly * 50, -2 - Math.sin(bt * Math.PI) * 60 + fly * 30);
    g.rotate(fly * dir * 4);
    rr(g, -8, -2.5, 16, 5, 2);
    g.fillStyle = "#FFB52E";
    g.fill();
    g.strokeStyle = "#805600";
    g.lineWidth = 1;
    g.stroke();
    g.restore();
  });
  g.restore();
}

// ---------- fielders ----------
function fielderSpot(cx, zone, depth = "deep") {
  if (depth === "ring") {
    if (zone === "left") return { x: cx - 105, y: 515 };
    if (zone === "right") return { x: cx + 105, y: 515 };
    return { x: cx + 78, y: 446 };
  }
  if (zone === "left") return { x: cx - 165, y: 412 };
  if (zone === "right") return { x: cx + 165, y: 412 };
  return { x: cx + 62, y: 318 };
}

function drawFielders(g, cx, s, t, colors) {
  const d = s.delivery;
  if (!d || !d.field || s.phase === "idle") return;
  const sh = s.shot;
  for (const [zone, depth] of Object.entries(d.field)) {
    const home = fielderSpot(cx, zone, depth);
    let x = home.x;
    let y = home.y;
    let moving = false;
    let celebrate = false;
    let mine = false;
    if (sh && sh.from) {
      const k = clamp((t - sh.start) / sh.dur);
      if (sh.deep === zone) {
        mine = true;
        x = lerp(home.x, sh.to.x, easeOut(Math.min(1, k * 1.15)));
        y = lerp(home.y, sh.to.y, easeOut(Math.min(1, k * 1.15)));
        moving = k < 0.9;
        celebrate = sh.kind === "deepCaught" && k >= 0.95;
      } else if (s.shotBall && ["four", "six", "runs"].includes(sh.kind)) {
        const c = easeOut(k) * 0.35;
        x = lerp(home.x, s.shotBall.x, c);
        y = lerp(home.y, s.shotBall.y, c);
        moving = k < 1;
      }
    } else if (s.phase === "flight") {
      const u = clamp((t - s.release) / d.travel);
      y = home.y + u * 8;
      moving = true;
    }
    const sc = depthScale(y + 30) * 1.55;
    const hop = celebrate ? Math.abs(Math.sin(t / 90)) * 8 : 0;
    // depth tag under the fielder (helps you read the field)
    if (!sh && s.phase !== "after") {
      g.font = "800 9px Commissioner, sans-serif";
      g.textAlign = "center";
      g.fillStyle = depth === "ring" ? "rgba(255,224,102,0.95)" : "rgba(255,255,255,0.85)";
      g.fillText(depth === "ring" ? "RING" : "DEEP", x, y + 48 * sc + 8);
      g.textAlign = "left";
    }
    g.save();
    g.translate(x, y - hop);
    g.scale(sc, sc);
    g.globalAlpha = 0.28;
    g.fillStyle = "#0B0F3A";
    g.beginPath();
    g.ellipse(0, 40 + hop / sc, 13, 4.5, 0, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
    const stride = moving ? Math.sin(t / 50) * 7 : 2;
    g.strokeStyle = "#FFFFFF";
    g.lineCap = "round";
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(-4, 24);
    g.lineTo(-6 - stride, 38);
    g.moveTo(4, 24);
    g.lineTo(6 + stride, 38);
    g.stroke();
    g.strokeStyle = "#F6C89F";
    g.lineWidth = 4;
    g.beginPath();
    const up = celebrate || (mine && clamp((t - sh.start) / sh.dur) > 0.7);
    g.moveTo(-8, 10);
    g.lineTo(up ? -14 : -13, up ? -8 : 20);
    g.moveTo(8, 10);
    g.lineTo(up ? 14 : 13, up ? -8 : 20);
    g.stroke();
    rr(g, -10, 6, 20, 20, 7);
    g.fillStyle = colors.primary;
    g.fill();
    g.strokeStyle = "#0B0F3A";
    g.lineWidth = 2;
    g.stroke();
    g.beginPath();
    g.arc(0, -2, 9, 0, Math.PI * 2);
    g.fillStyle = "#F6C89F";
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(-9, -4);
    g.quadraticCurveTo(0, -14, 9, -4);
    g.closePath();
    g.fillStyle = colors.secondary;
    g.fill();
    g.lineWidth = 1.5;
    g.stroke();
    if (celebrate) drawBallBody(g, 0, -16, 5, false);
    g.restore();
  }
}

// ---------- reading the ball ----------
function drawReadAids(g, cx, s, t, difficulty) {
  const d = s.delivery;
  if (s.phase !== "flight") return;
  const cfg = DIFFICULTY[difficulty];
  const u = (t - s.release) / d.travel;
  const ub = Math.min(d.bounceAt, 1);

  // 1) landing marker: where the ball will pitch, coloured by length
  const len = lengthOf(d);
  if (len !== "fulltoss" && u < ub + 0.05 && t - s.release < cfg.markerMs) {
    const my = groundY(ub);
    const mx = cx + d.pitchLine;
    const sc = Math.max(0.85, depthScale(my) * 1.5);
    const pulse = 1 + Math.sin(t / 80) * 0.08;
    g.save();
    g.translate(mx, my);
    g.scale(sc * pulse, sc * pulse);
    g.globalAlpha = 0.9;
    g.strokeStyle = LENGTH_COLOR[len];
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(0, 0, 18, 7, 0, 0, Math.PI * 2);
    g.stroke();
    g.globalAlpha = 0.35;
    g.fillStyle = LENGTH_COLOR[len];
    g.fill();
    g.globalAlpha = 1;
    g.font = "900 italic 12px Nunito, sans-serif";
    g.textAlign = "center";
    g.lineWidth = 3;
    g.strokeStyle = "#0B0F3A";
    g.strokeText(LENGTH_TEXT[len], 0, -11);
    g.fillStyle = LENGTH_COLOR[len];
    g.fillText(LENGTH_TEXT[len], 0, -11);
    g.textAlign = "left";
    g.restore();
  }

  // 2) line guide on the hit ring: which shot direction the ball needs
  const from = cfg.guideFrom === "bounce" ? ub : cfg.guideFrom;
  if (u >= from && u < 1.15) {
    const zone = guideZone(d, u);
    const segs = { left: [-50, -17], straight: [-17, 17], right: [17, 50] };
    g.save();
    g.translate(cx, ZONE_Y);
    g.beginPath();
    g.ellipse(0, 0, 50, 22, 0, 0, Math.PI * 2);
    g.clip();
    const [x0, x1] = segs[zone];
    const grad = g.createLinearGradient(0, -22, 0, 22);
    grad.addColorStop(0, "rgba(62,214,181,0.85)");
    grad.addColorStop(1, "rgba(62,214,181,0.35)");
    g.fillStyle = grad;
    g.fillRect(x0, -22, x1 - x0, 44);
    g.strokeStyle = "rgba(255,255,255,0.5)";
    g.lineWidth = 1.5;
    for (const x of [-17, 17]) {
      g.beginPath();
      g.moveTo(x, -22);
      g.lineTo(x, 22);
      g.stroke();
    }
    g.restore();
    // arrow above the ring
    const ax = cx + (x0 + x1) / 2;
    g.fillStyle = "#3ED6B5";
    g.strokeStyle = "#0B0F3A";
    g.lineWidth = 2;
    g.beginPath();
    const dir = zone === "left" ? -1 : zone === "right" ? 1 : 0;
    g.save();
    g.translate(ax, ZONE_Y - 34);
    g.rotate(dir * 0.6);
    g.moveTo(0, -10);
    g.lineTo(8, 2);
    g.lineTo(3, 2);
    g.lineTo(3, 9);
    g.lineTo(-3, 9);
    g.lineTo(-3, 2);
    g.lineTo(-8, 2);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }

  // 3) "TURN!" / "SWING!" flash when the line changes
  if (s.turnFlash && t - s.turnFlash.at < 650 && u >= from) {
    const a = clamp(1 - (t - s.turnFlash.at - 350) / 300);
    g.globalAlpha = a;
    g.font = "900 italic 20px Nunito, sans-serif";
    g.textAlign = "center";
    g.lineWidth = 4;
    g.strokeStyle = "#0B0F3A";
    g.strokeText(s.turnFlash.text, cx, ZONE_Y - 52);
    g.fillStyle = "#FFE066";
    g.fillText(s.turnFlash.text, cx, ZONE_Y - 52);
    g.textAlign = "left";
    g.globalAlpha = 1;
  }
}

// ---------- timing ring: shrinks onto the hit zone, green = swing now ----------
const RING_LEAD_MS = 560;
function drawTimingRing(g, cx, s, t, difficulty) {
  const d = s.delivery;
  if (s.phase !== "flight" || s.tapped) return;
  const remaining = s.release + d.travel - t;
  // faster balls give less warning, so the ring also needs reading
  const lead = Math.min(RING_LEAD_MS, d.travel * 0.55);
  if (remaining > lead || remaining < -120) return;
  const w = DIFFICULTY[difficulty].windows;
  const k = Math.max(0, remaining / lead);
  const scale = 1 + 1.7 * k;
  const inGreat = Math.abs(remaining) <= w.great;
  const inPerfect = Math.abs(remaining) <= w.perfect;
  g.save();
  g.translate(cx, ZONE_Y);
  g.globalAlpha = 0.35 + 0.65 * (1 - k);
  g.lineWidth = inGreat ? 5 : 3;
  g.strokeStyle = inPerfect ? "#FFE066" : inGreat ? "#3ED6B5" : "#FFFFFF";
  g.beginPath();
  g.ellipse(0, 0, 50 * scale, 22 * scale, 0, 0, Math.PI * 2);
  if (inGreat) {
    const keep = g.lineWidth;
    g.lineWidth = 14;
    g.strokeStyle = inPerfect ? "rgba(255,224,102,0.35)" : "rgba(62,214,181,0.35)";
    g.stroke();
    g.lineWidth = keep;
    g.strokeStyle = inPerfect ? "#FFE066" : "#3ED6B5";
  }
  g.stroke();
  g.globalAlpha = 1;
  if (inGreat) {
    g.font = "900 italic 18px Nunito, sans-serif";
    g.textAlign = "center";
    g.lineWidth = 4;
    g.strokeStyle = "#0B0F3A";
    g.strokeText("NOW!", 68, 6);
    g.fillStyle = inPerfect ? "#FFE066" : "#3ED6B5";
    g.fillText("NOW!", 68, 6);
    g.textAlign = "left";
  }
  g.restore();
}
