import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { judge, resolveShot, timingMultiplier, ballLineAt, lengthOf, DIFFICULTY } from "../game/engine";
import { THEMES, BATS, TRAILS, byId } from "../game/shop";
import { sfx } from "../game/audio";

// ---- Layout (logical units, based on the 390 x 844 Stitch gameplay design) ----
const H = 844;
const FAR_Y = 348;
const RELEASE_Y = 380;
const ZONE_Y = 636;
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
  { difficulty, batter, bowler, paused, hints, onRelease, onResolve, onDone, look, timingRing },
  ref,
) {
  const canvasRef = useRef(null);
  const props = useRef({});
  props.current = { difficulty, batter, bowler, paused, hints, onRelease, onResolve, onDone, look, timingRing };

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
    shotType: "ground",
    hitStop: 0,
    slowUntil: 0,
    turnFlash: null,
  });

  /** Lock in a shot: aim + shot type, timed from the moment the finger went down. */
  const commit = (aim, shot, atClock) => {
    const s = S.current;
    s.pending = null;
    if (s.phase !== "flight" || s.tapped) return;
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
    s.pending = { aim, y, at: s.clock };
  };
  const move = (y) => {
    const s = S.current;
    const p = s.pending;
    if (!p) return;
    if (y - p.y < -SWIPE_PX) commit(p.aim, "loft", p.at);
    else if (y - p.y > SWIPE_PX) commit("straight", "defend", p.at);
  };
  const release = () => {
    const p = S.current.pending;
    if (p) commit(p.aim, "ground", p.at);
  };

  const fireResolve = () => {
    const s = S.current;
    if (s.resolved) return;
    s.resolved = true;
    const k = s.result.kind;
    if (k === "six") {
      sfx.hit(1.2);
      sfx.cheer(2);
      s.excite = 1.4;
    } else if (k === "four") {
      sfx.hit(1);
      sfx.cheer(1);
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
    const now = performance.now();
    if (kind === "six") {
      s.shake = 14;
      s.hitStop = now + 90;
      s.slowUntil = now + 90 + 480;
      burst(s, from.x, from.y - from.h * from.sc, 22, ["#FFE066", "#FFFFFF"], 4);
    } else if (kind === "four") {
      s.shake = 7;
      s.hitStop = now + 60;
      s.slowUntil = now + 60 + 260;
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
      let shot = e.shiftKey ? "loft" : "ground";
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
      if (now < s.hitStop) dt = 0;
      else if (now < s.slowUntil) dt *= 0.35;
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
    if (s.pending && s.clock - s.pending.at > GESTURE_MS) commit(s.pending.aim, "ground", s.pending.at);

    if (s.phase === "runup" && s.clock - s.t0 >= d.runup) {
      s.phase = "flight";
      s.release = s.clock;
      sfx.bowl();
      if (d.superBall) s.label = { text: "SUPER BALL!", at: s.clock };
      else if (p.hints) {
        const disguised = d.type === "googly" && p.difficulty !== "easy";
        s.label = { text: disguised ? "Leg-break?" : d.name, at: s.clock };
      }
      p.onRelease?.(d);
    }

    if (s.phase === "flight") {
      const u = (s.clock - s.release) / d.travel;
      if (!s.bounced && d.bounceAt <= 1 && u >= d.bounceAt) {
        s.bounced = true;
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

  g.save();
  if (s.shake > 0) g.translate((Math.random() - 0.5) * s.shake, (Math.random() - 0.5) * s.shake);

  const look = p.look ?? {};
  const theme = byId(THEMES, look.theme);
  const bat = byId(BATS, look.bat);
  const trail = byId(TRAILS, look.trail);
  drawStadium(g, lw, cx, t, s.excite, theme);
  drawField(g, lw, cx, H, theme);

  const d = s.delivery;
  // ring glow grows as the ball comes in
  let ringHeat = 0;
  if (s.phase === "flight" && d) {
    const u = (t - s.release) / d.travel;
    ringHeat = clamp((u - 0.55) / 0.45);
  }
  drawFarStumps(g, cx);
  drawFielders(g, cx, s, t, p.bowler);
  drawBowler(g, cx, s, p.bowler);
  drawHitZone(g, cx, t, ringHeat, d?.superBall && s.phase !== "idle");
  if (d) drawReadAids(g, cx, s, t, p.difficulty);
  if (d && p.timingRing) drawTimingRing(g, cx, s, t, p.difficulty);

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
  if (ballPos && ballPos.u >= 1.12) drawBallNow();

  if (s.shot) drawShotBall(g, s, t, trail);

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
    g.globalAlpha = 1;
  }
  g.restore();
}

function drawStadium(g, lw, cx, t, excite, theme) {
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

  // crowd
  const amp = 1.5 + excite * 7;
  for (let row = 0; row < 2; row++) {
    const baseY = row === 0 ? 246 : 259;
    for (let i = 0, x = (row ? 26 : 18) - ((cx - 195) % 18 + 18) % 18; x < lw + 10; i++, x += row ? 20 : 18) {
      const dx = (x - cx) / (lw / 2);
      const y = baseY + dx * dx * 8 + Math.sin(t / (110 - excite * 30) + i * 1.7 + row) * amp * (0.4 + ((i * 7) % 5) / 5);
      g.fillStyle = CROWD_COLORS[(i * 3 + row * 2) % CROWD_COLORS.length];
      g.beginPath();
      g.arc(x, y, row ? 8 : 7.5, 0, Math.PI * 2);
      g.fill();
    }
  }

  // boundary cushion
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

function drawBowler(g, cx, s, colors) {
  const t = s.clock;
  let y = 336;
  let x = cx + 23;
  let k = 1; // 0..1 run-up progress
  let running = false;
  let armAngle = -0.9; // radians, arm raised
  if (s.phase === "runup") {
    const spin = s.delivery?.bowler === "spin";
    k = clamp((t - s.t0) / (s.delivery?.runup ?? 950));
    running = true;
    y = lerp(spin ? 318 : 292, 336, easeOut(k));
    x = cx + lerp(spin ? 30 : 40, 23, k);
    if (k > 0.72) armAngle = lerp(2.2, -0.9 + Math.PI * 2, (k - 0.72) / 0.28);
    else armAngle = 2.2;
  } else if (s.phase === "flight" && t - s.release < 300) {
    armAngle = lerp(-0.9, 1.6, clamp((t - s.release) / 300));
  } else if (s.phase === "flight") {
    armAngle = 1.6;
  }
  const sc = depthScale(y + 40) * 1.6;
  g.save();
  g.translate(x, y);
  g.scale(sc, sc);
  g.globalAlpha = 0.28;
  g.fillStyle = "#0B0F3A";
  g.beginPath();
  g.ellipse(0, 40, 14, 5, 0, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
  const stride = running ? Math.sin(t / 55) * 7 : 3;
  g.strokeStyle = "#FFFFFF";
  g.lineCap = "round";
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(-4, 24);
  g.lineTo(-6 - stride, 38);
  g.moveTo(4, 24);
  g.lineTo(6 + stride, 38);
  g.stroke();
  rr(g, -10, 6, 20, 20, 7);
  g.fillStyle = colors.primary;
  g.fill();
  g.strokeStyle = "#0B0F3A";
  g.lineWidth = 2;
  g.stroke();
  g.fillStyle = colors.secondary;
  g.fillRect(-9, 13, 18, 4);
  // bowling arm
  g.save();
  g.translate(8, 10);
  g.rotate(armAngle);
  g.strokeStyle = "#F6C89F";
  g.lineWidth = 4.5;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(0, -16);
  g.stroke();
  const holding = s.phase === "runup" || s.phase === "idle";
  if (holding) {
    g.fillStyle = s.delivery?.superBall && s.phase === "runup" ? "#FFE066" : "#E8364F";
    g.beginPath();
    g.arc(0, -18, 4.5, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#fff";
    g.lineWidth = 1.2;
    g.stroke();
  }
  g.restore();
  g.beginPath();
  g.arc(0, -2, 9, 0, Math.PI * 2);
  g.fillStyle = "#F6C89F";
  g.fill();
  g.strokeStyle = "#0B0F3A";
  g.lineWidth = 2;
  g.stroke();
  g.beginPath();
  g.moveTo(-9, -4);
  g.quadraticCurveTo(0, -14, 9, -4);
  g.closePath();
  g.fillStyle = colors.primary;
  g.fill();
  g.lineWidth = 1.5;
  g.stroke();
  g.restore();
}

function drawHitZone(g, cx, t, heat, gold) {
  const pulse = 1 + Math.sin(t / 143) * 0.035 + heat * 0.08;
  g.save();
  g.translate(cx, ZONE_Y);
  g.scale(pulse, pulse);
  g.shadowColor = gold ? "rgba(255,224,102,1)" : "rgba(255,181,46,0.85)";
  g.shadowBlur = 12 + heat * 18 + (gold ? 10 : 0);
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
  g.shadowBlur = 0;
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
  // shadow
  g.globalAlpha = 0.3;
  g.fillStyle = "#0B0F3A";
  g.beginPath();
  g.ellipse(x, y, r * 1.1, r * 0.45, 0, 0, Math.PI * 2);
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
  drawBallBody(g, x, by, r, superBall);
}

function drawBallBody(g, x, y, r, superBall) {
  if (superBall) {
    g.shadowColor = "#FFE066";
    g.shadowBlur = 16;
  }
  g.fillStyle = superBall ? "#FFB52E" : "#E8364F";
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.shadowBlur = 0;
  g.strokeStyle = "#FFFFFF";
  g.lineWidth = Math.max(1, r / 5);
  g.stroke();
  g.strokeStyle = "#FFE066";
  g.lineWidth = Math.max(0.8, r / 7);
  g.beginPath();
  g.arc(x - r * 0.9, y + r * 0.2, r * 0.95, -0.9, 0.6);
  g.stroke();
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
  drawBallBody(g, x, gy - lift, r, s.delivery?.superBall);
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

function drawBatter(g, cx, s, t, colors, bat) {
  const swingK = clamp((t - s.swingT) / (s.shotType === "loft" ? 420 : 340));
  const swinging = swingK < 1;
  g.save();
  g.translate(cx - 41, 670);
  g.globalAlpha = 0.35;
  g.fillStyle = "#0B0F3A";
  g.beginPath();
  g.ellipse(14, 96, 30, 10, 0, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
  g.strokeStyle = "#0B0F3A";
  // pads
  g.lineWidth = 2.5;
  for (const x of [-4, 16]) {
    rr(g, x, 54, 15, 38, 6);
    g.fillStyle = "#FFFFFF";
    g.fill();
    g.stroke();
  }
  g.lineWidth = 2;
  for (const x of [3, 24]) {
    g.beginPath();
    g.ellipse(x, 93, 9, 5, 0, 0, Math.PI * 2);
    g.fillStyle = colors.primary;
    g.fill();
    g.stroke();
  }
  // jersey
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(-8, 16);
  g.quadraticCurveTo(14, 8, 36, 16);
  g.lineTo(32, 58);
  g.lineTo(-4, 58);
  g.closePath();
  g.fillStyle = colors.primary;
  g.fill();
  g.stroke();
  g.fillStyle = colors.secondary;
  g.beginPath();
  g.moveTo(2, 22);
  g.lineTo(26, 22);
  g.lineTo(24, 34);
  g.lineTo(4, 34);
  g.fill();
  g.fillStyle = "#FFFFFF";
  g.font = "italic 900 14px Nunito, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  g.fillText("8", 14, 50);
  g.textAlign = "left";
  // helmet
  g.beginPath();
  g.arc(14, -2, 18, 0, Math.PI * 2);
  g.fillStyle = colors.primary;
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(-3, -4);
  g.quadraticCurveTo(14, -18, 31, -4);
  g.fillStyle = colors.secondary;
  g.fill();
  g.lineWidth = 2;
  g.stroke();
  // bat (swings on tap)
  let ang = 0;
  let ox = 0;
  let oy = 0;
  const defend = s.shotType === "defend";
  const loft = s.shotType === "loft";
  // where the swing finishes depends on the aim; lofted shots finish high
  const end = (s.aim === "left" ? 1.85 : s.aim === "right" ? 0.55 : 1.25) + (loft ? 0.45 : 0);
  if (swinging && defend) {
    // short forward push, bat straight
    const k = swingK < 0.3 ? swingK / 0.3 : swingK < 0.8 ? 1 : 1 - (swingK - 0.8) / 0.2;
    ang = lerp(0, -0.42, k);
    ox = lerp(0, 8, k);
    oy = lerp(0, -2, k);
  } else if (swinging) {
    if (swingK < 0.35) {
      const k = swingK / 0.35;
      ang = lerp(0, -0.84, k);
      ox = lerp(0, -8, k);
      oy = lerp(0, -10, k);
    } else if (swingK < 0.75) {
      const k = (swingK - 0.35) / 0.4;
      ang = lerp(-0.84, end, easeOut(k));
      ox = lerp(-8, 6, k);
      oy = lerp(-10, loft ? -30 : -14, k);
    } else {
      const k = (swingK - 0.75) / 0.25;
      ang = lerp(end, 0, k);
      ox = lerp(6, 0, k);
      oy = lerp(loft ? -30 : -14, 0, k);
    }
  } else if (s.phase === "flight" && !s.tapped && s.delivery && (t - s.release) / s.delivery.travel > 1.0 && !s.delivery.onStumps) {
    // leaving the ball: bat lifted out of the way
    ang = -1.1;
    ox = -6;
    oy = -18;
  }
  g.save();
  g.translate(28 + ox, 30 + oy);
  g.rotate(ang + 0.42);
  rr(g, 6, -8, 7, 22, 3);
  g.fillStyle = bat.grip;
  g.fill();
  if (bat.glow) {
    g.shadowColor = "rgba(255,224,102,0.9)";
    g.shadowBlur = 14 + Math.sin(t / 200) * 5;
  }
  rr(g, 2, 12, 15, 52, 5);
  g.fillStyle = bat.body;
  g.fill();
  g.shadowBlur = 0;
  g.strokeStyle = bat.edge;
  g.lineWidth = 2.5;
  g.stroke();
  g.strokeStyle = bat.stripe;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(9.5, 16);
  g.lineTo(9.5, 58);
  g.stroke();
  g.restore();
  // gloves
  g.beginPath();
  g.arc(32 + ox, 30 + oy, 8, 0, Math.PI * 2);
  g.fillStyle = "#FFB52E";
  g.fill();
  g.strokeStyle = "#0B0F3A";
  g.lineWidth = 2;
  g.stroke();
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
  if (remaining > RING_LEAD_MS || remaining < -120) return;
  const w = DIFFICULTY[difficulty].windows;
  const k = Math.max(0, remaining / RING_LEAD_MS);
  const scale = 1 + 1.7 * k;
  const inGreat = Math.abs(remaining) <= w.great;
  const inPerfect = Math.abs(remaining) <= w.perfect;
  g.save();
  g.translate(cx, ZONE_Y);
  g.globalAlpha = 0.35 + 0.65 * (1 - k);
  g.lineWidth = inGreat ? 5 : 3;
  g.strokeStyle = inPerfect ? "#FFE066" : inGreat ? "#3ED6B5" : "#FFFFFF";
  if (inGreat) {
    g.shadowColor = inPerfect ? "#FFE066" : "#3ED6B5";
    g.shadowBlur = 16;
  }
  g.beginPath();
  g.ellipse(0, 0, 50 * scale, 22 * scale, 0, 0, Math.PI * 2);
  g.stroke();
  g.shadowBlur = 0;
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
