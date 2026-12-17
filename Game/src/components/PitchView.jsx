import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { judge, resolveShot, timingMultiplier, ballLineAt, lengthOf, autoShot, DIFFICULTY } from "../game/engine";
import { THEMES, BATS, TRAILS, BALLS, KITS, byId } from "../game/shop";
import { burst, celebrate, drawFx, drawParticles, drawBallBody, drawTrailDots } from "./fx";
import { sfx } from "../game/audio";
import { drawBatter, drawBowler } from "./characters";

// ---- Layout (logical units, based on the 390 x 844 Stitch gameplay design) ----
const H = 844;
const FAR_Y = 266;
const RELEASE_Y = 294;
const ZONE_Y = 688; // where bat meets ball: just in front of the batter
const STUMPS_Y = 724;
const U_STUMPS = Math.pow((STUMPS_Y - 4 - RELEASE_Y) / (ZONE_Y - RELEASE_Y), 1 / 1.35);
const SWIPE_PX = 26;
const GESTURE_MS = 140;

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const groundY = (u) => RELEASE_Y + (ZONE_Y - RELEASE_Y) * Math.pow(Math.max(0, u), 1.35);
const depthScale = (y) => 0.35 + 0.65 * clamp((y - FAR_Y) / (744 - FAR_Y), 0, 1.3);

const CROWD_COLORS = ["#FFB52E", "#3ED6B5", "#E8364F", "#FFFFFF", "#FFE066", "#2A2FC9"];
const LENGTH_COLOR = { yorker: "#B794FF", full: "#3ED6B5", good: "#FFB52E", short: "#E8364F" };
const LENGTH_TEXT = { yorker: "YORKER", full: "FULL", good: "GOOD", short: "SHORT" };

function ballHeight(d, u) {
  const h0 = d.type === "flighted" ? 148 : d.bowler === "spin" ? 136 : 124;
  if (u <= d.bounceAt) {
    const k = u / d.bounceAt;
    const loop = d.bowler === "spin" ? Math.sin(Math.PI * k) * (d.type === "flighted" ? 28 : 14) : 0;
    return h0 * (1 - k * k) + loop;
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
    scuffs: [],
    shake: 0,
    excite: 0,
    label: null,
    lastBallPos: null,
    pending: null,
    pendingHit: null,
    contactAt: 0,
    puffs: [],
    flash: null,
    shotType: "ground",
    slowUntil: 0,
    turnFlash: null,
  });

  const commit = (aim, shot, atClock, hitDelayScale = 1) => {
    const s = S.current;
    s.pending = null;
    if (s.phase !== "flight" || s.tapped) return;
    if (props.current.auto && shot !== "defend") ({ aim, shot } = autoShot(s.delivery));
    const lead = shot === "loft" ? 54 : shot === "defend" ? 38 : 48;
    const swingStart = s.clock - lead * (1 - hitDelayScale);
    s.tapped = true;
    s.aim = aim;
    s.shotType = shot;
    s.swingT = swingStart;
    s.contactAt = swingStart + lead;
    if (shot !== "defend") sfx.swing();
    const d = s.delivery;
    const arrival = s.release + d.travel;
    const judged = judge(atClock - arrival, props.current.difficulty, timingMultiplier(d, aim, shot));
    s.judged = judged;
    const result = resolveShot(judged.grade, d, { shot, aim, early: judged.early });
    s.result = result;
    if (["six", "four", "runs", "edgeRuns", "caught", "deepCaught", "stopped", "topEdge", "blocked"].includes(result.kind)) {
      s.pendingHit = { result, aim };
    }
  };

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
    if (y - p.y < -SWIPE_PX) commit(p.aim, "loft", p.at, 0.5);
    else if (y - p.y > SWIPE_PX) commit("straight", "defend", p.at, 0.5);
  };
  const tapShot = () => (props.current.loftMode ? "loft" : "ground");
  const release = () => {
    const p = S.current.pending;
    if (p) commit(p.aim, tapShot(), p.at, 0.45);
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
    const dir = aim === "left" ? -1 : aim === "right" ? 1 : (Math.random() - 0.5) * 0.14;
    const jitter = () => (Math.random() - 0.5) * (aim === "straight" ? 16 : 34);
    const curve = aim === "left" ? -34 : aim === "right" ? 34 : 0;
    const depth = s.delivery.field?.[aim];
    const spot = fielderSpot(cx, aim, depth ?? "deep");
    let shot;
    if (kind === "six") shot = { to: { x: cx + dir * 165 + jitter(), y: 125 }, lift: 195, dur: 1150, endScale: 0.24, curve };
    else if (kind === "four" && result.shot === "loft") shot = { to: { x: cx + dir * 185 + jitter(), y: 210 }, lift: 130, dur: 1000, endScale: 0.4, curve };
    else if (kind === "four") shot = { to: { x: cx + dir * 188 + jitter(), y: 215 }, lift: 22, dur: 950, endScale: 0.42, curve: curve * 0.9, skid: true };
    else if (kind === "runs" && result.cutOff) shot = { to: { x: spot.x, y: spot.y + 8 }, lift: 18, dur: 950, endScale: 0.42, deep: aim, curve: curve * 0.55, skid: true };
    else if (kind === "runs") shot = { to: { x: cx + dir * (result.dab ? 50 : 120) + jitter(), y: result.dab ? 580 : 420 + Math.random() * 50 }, lift: result.shot === "loft" ? 78 : 24, dur: result.dab ? 500 : 750, endScale: 0.6, curve: curve * 0.65, skid: result.shot !== "loft" };
    else if (kind === "edgeRuns") shot = { to: { x: cx + (dir || 1) * 160, y: 800 }, lift: 30, dur: 650, endScale: 1.1 };
    else if (kind === "deepCaught") shot = { to: { x: spot.x, y: spot.y }, lift: 150, dur: 1000, endScale: 0.42, deep: aim, curve: curve * 0.6 };
    else if (kind === "stopped") shot = { to: { x: spot.x + 10, y: spot.y + 6 }, lift: 16, dur: 700, endScale: 0.5, deep: aim, curve: curve * 0.5, skid: true };
    else if (kind === "topEdge") shot = { to: { x: cx - 40, y: 770 }, lift: 260, dur: 1150, endScale: 1.1, caught: true };
    else if (kind === "blocked") shot = { to: { x: from.x + (Math.random() - 0.5) * 20, y: ZONE_Y + 36 }, lift: 8, dur: 450, endScale: from.sc, dead: true };
    else shot = { to: { x: cx + 62, y: 770 }, lift: 90, dur: 700, endScale: 1.1, caught: true };
    s.shot = { ...shot, kind, from, start: s.clock, skidPuff: false, fieldPuff: false };
    s.phase = "shot";
    if (kind !== "blocked") s.flash = { x: from.x, y: from.y - from.h * from.sc, at: s.clock, big: kind === "six" || kind === "four" };
    const now = performance.now();
    if (kind === "six") {
      s.shake = 14;
      s.slowUntil = now + 320;
      burst(s, from.x, from.y - from.h * from.sc, 22, ["#FFE066", "#FFFFFF"], 4);
    } else if (kind === "four") {
      s.shake = 7;
      s.slowUntil = now + 180;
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
        pendingHit: null,
        contactAt: 0,
        turnFlash: null,
        shotType: "ground",
        lastGuide: null,
      });
    },
    commit,
    press,
    move,
    release,
  }));

  useEffect(() => {
    if (import.meta.env.MODE !== "production" && window.location.search.includes("debug")) window.__sc8 = S.current;
  }, []);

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
      else if (c === "ArrowUp" || c === "KeyW") aim = "straight";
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
      const crop = r.width > r.height ? 30 : 0; // wide screens: trim a little sky (not the stadium scenery) so the pitch is bigger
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
    if (s.pending && s.clock - s.pending.at > GESTURE_MS) commit(s.pending.aim, tapShot(), s.pending.at, 0.45);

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
      if (s.pendingHit && s.clock >= s.contactAt) {
        const hit = s.pendingHit;
        s.pendingHit = null;
        startShot(hit.result, hit.aim);
        fireResolve();
      } else {
        const u = (s.clock - s.release) / d.travel;
        if (!s.bounced && d.bounceAt <= 1 && u >= d.bounceAt) {
          s.bounced = true;
          const bx = ballX(s.cx, d, u);
          const by = groundY(u);
          const bsc = depthScale(by);
          s.puffs.push({ x: bx, y: by, at: s.clock, sc: bsc });
          s.scuffs.push({ x: bx - (s.cx ?? 195), y: by, sc: bsc });
          if (s.scuffs.length > 6) s.scuffs.shift();
          sfx.bounce();
          burst(s, bx, by, 5, ["#C49354", "#B98749"], 1.2, 0.0006);
        }
        const gz = guideZone(d, u);
        if (s.lastGuide && gz !== s.lastGuide) s.turnFlash = { at: s.clock, text: d.bowler === "spin" ? "TURN!" : "SWING!" };
        s.lastGuide = gz;
        const edgeMs = DIFFICULTY[p.difficulty].windows.edge;
        if (!s.tapped && !s.pending && !s.result && s.clock - (s.release + d.travel) > edgeMs) {
          s.result = resolveShot("miss", d, { shot: "none" });
        }
        if (s.result && !s.resolved && !s.pendingHit) {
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
    }

    if (s.phase === "shot") {
      const sh = s.shot;
      const k = (s.clock - sh.start) / sh.dur;
      if (sh.skid && !sh.skidPuff && k >= 0.45) {
        sh.skidPuff = true;
        const se = easeOut(0.45);
        const bx = lerp(sh.from.x, sh.to.x, se) + Math.sin(Math.PI * se) * (sh.curve ?? 0);
        const by = lerp(sh.from.y, sh.to.y, se);
        s.puffs.push({ x: bx, y: by, at: s.clock, sc: depthScale(by) * 0.9 });
      }
      if ((sh.kind === "stopped" || (sh.kind === "runs" && sh.deep)) && !sh.fieldPuff && k >= 0.85) {
        sh.fieldPuff = true;
        s.puffs.push({ x: sh.to.x, y: sh.to.y + 4, at: s.clock, sc: depthScale(sh.to.y) * 1.4 });
      }
      if ((sh.kind === "six" ? k > 0.82 : sh.kind === "four" && k > 0.9) && !sh.confetti) {
        sh.confetti = true;
        celebrate(s, p.look?.fx ?? "confetti", sh.to.x, Math.max(sh.to.y, 175), s.cx * 2, 130, sh.kind === "six");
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
  const ballStyle = byId(BALLS, look.ball);
  const kit = byId(KITS, look.kit);

  const key = `${g.canvas.width}x${g.canvas.height}|${theme.id}|${ballStyle.id}|${crop}`;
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
        drawSightscreen(lg, cx, theme, ballStyle);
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
  drawBoundaryLED(g, lw, cx, t, s.excite, theme);
  g.save();

  for (let i = 0; i < s.scuffs.length; i++) {
    const scf = s.scuffs[i];
    const ageAlpha = 0.08 + (i / Math.max(1, s.scuffs.length)) * 0.14;
    g.globalAlpha = ageAlpha;
    g.fillStyle = "#7D5225";
    g.beginPath();
    g.ellipse(cx + scf.x, scf.y, 4.5 * scf.sc, 2.2 * scf.sc, 0.1, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;

  const d = s.delivery;
  let ringHeat = 0;
  if (s.phase === "flight" && d) {
    const u = (t - s.release) / d.travel;
    ringHeat = clamp((u - 0.55) / 0.45);
  }
  drawFarStumps(g, cx);
  drawFielders(g, cx, s, t, p.bowler);
  drawBowler(g, cx, s, p.bowler, depthScale);
  drawHitZone(g, cx, t, ringHeat, d?.superBall && s.phase !== "idle");

  if (d && s.phase === "flight" && t - s.release < 160) {
    const rk = (t - s.release) / 160;
    const rx = ballX(cx, d, 0);
    const rh = ballHeight(d, 0);
    const rsc = depthScale(RELEASE_Y);
    g.save();
    g.globalAlpha = 0.65 * (1 - rk);
    g.strokeStyle = d.superBall ? "#FFE066" : "#FFFFFF";
    g.lineWidth = 2;
    g.beginPath();
    g.arc(rx, RELEASE_Y - rh * rsc, (8 + rk * 16) * rsc, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }

  let ballPos = null;
  if (d && (s.phase === "flight" || (s.phase === "after" && !s.shot))) {
    const cap = s.stumpsBroken > 0 ? U_STUMPS : s.pendingHit ? 1.04 : s.result?.kind === "lbw" ? 1.06 : 1.45;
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
    drawBall(g, ballPos.x, ballPos.y, ballPos.h, ballPos.sc, d.superBall, s, trail, ballStyle);
  };

  if (ballPos && ballPos.u < 1.12) drawBallNow();
  // batter stands at the crease, a step in front of the stumps, so the stumps (nearer the camera) are drawn over him
  drawBatter(g, cx, s, t, p.batter, bat, kit, { scale: 1.18, offsetX: 46, footY: 730 });
  drawNearStumps(g, cx, s, t);
  if (d) drawReadAids(g, cx, s, t, p.difficulty);
  if (d && p.timingRing) drawTimingRing(g, cx, s, t, p.difficulty);
  if (ballPos && ballPos.u >= 1.12) drawBallNow();

  if (s.shot) drawShotBall(g, s, t, trail, ballStyle);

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

  if (theme.snow) {
    g.fillStyle = "rgba(255,255,255,0.45)";
    const fieldFlakes = new Path2D();
    for (let i = 0; i < 28; i++) {
      const fx = (((i * 131.7) % lw) + Math.sin(t / 1100 + i * 1.4) * 18 + lw) % lw;
      const fy = 200 + ((i * 79 + t * (0.025 + (i % 4) * 0.007)) % (H - 200));
      const fr = 1.2 + (i % 3) * 0.6;
      fieldFlakes.moveTo(fx + fr, fy);
      fieldFlakes.arc(fx, fy, fr, 0, Math.PI * 2);
    }
    g.fill(fieldFlakes);
  }
  if (theme.petals) {
    for (let i = 0; i < 22; i++) {
      const px = (((i * 113.3 + t * 0.022) % lw) + Math.sin(t / 850 + i) * 20 + lw) % lw;
      const py = 200 + ((i * 83 + t * (0.02 + (i % 3) * 0.006)) % (H - 200));
      g.fillStyle = i % 2 ? "rgba(255,183,197,0.72)" : "rgba(255,220,232,0.72)";
      g.beginPath();
      g.ellipse(px, py, 3.2, 1.8, i + t / 420, 0, Math.PI * 2);
      g.fill();
    }
  }

  if (s.flash && t - s.flash.at < 210) {
    const k = (t - s.flash.at) / 210;
    const R = (s.flash.big ? 36 : 20) * (0.45 + k * 0.8);
    g.save();
    g.translate(s.flash.x, s.flash.y);
    g.globalAlpha = (1 - k) * 0.9;
    const glow = g.createRadialGradient(0, 0, 2, 0, 0, R);
    glow.addColorStop(0, s.flash.big ? "rgba(127,231,255,0.85)" : "rgba(255,245,190,0.8)");
    glow.addColorStop(1, "rgba(127,231,255,0)");
    g.fillStyle = glow;
    g.beginPath();
    g.arc(0, 0, R, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#FFFFFF";
    g.lineWidth = s.flash.big ? 3 : 2.2;
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.2;
      const len = i % 2 === 0 ? R : R * 0.68;
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a) * len, Math.sin(a) * len);
    }
    g.stroke();
    g.fillStyle = "#FFFFFF";
    g.beginPath();
    g.arc(0, 0, R * 0.22, 0, Math.PI * 2);
    g.fill();
    g.restore();
    g.globalAlpha = 1;
  }

  drawParticles(g, s);
  drawFx(g, s, lw, H);

  if (s.label && t - s.label.at < 900) {
    const a = clamp(1 - (t - s.label.at - 600) / 300);
    g.globalAlpha = a;
    g.font = "italic 900 15px Nunito, sans-serif";
    const w = g.measureText(s.label.text).width + 22;
    const lx = cx - 32 - w;
    rr(g, lx, 224, w, 26, 13);
    g.fillStyle = s.label.text === "SUPER BALL!" ? "#FFB52E" : "#0B0F3A";
    g.fill();
    g.strokeStyle = "#FFE066";
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = s.label.text === "SUPER BALL!" ? "#0B0F3A" : "#FFFFFF";
    g.textBaseline = "middle";
    g.fillText(s.label.text, lx + 11, 238);
    if (s.label.sub) {
      g.font = "900 12px Nunito, sans-serif";
      const sw = g.measureText(s.label.sub).width + 18;
      const sx2 = cx - 32 - sw;
      rr(g, sx2, 256, sw, 22, 11);
      g.fillStyle = "#FFE066";
      g.fill();
      g.fillStyle = "#0B0F3A";
      g.fillText(s.label.sub, sx2 + 9, 267);
    }
    g.globalAlpha = 1;
  }
  g.restore();
}

let bgCache = null;

function drawStadium(g, lw, cx, t, excite, theme, part) {
  if (part === "crowd") return drawCrowd(g, lw, cx, t, excite, theme);
  if (part === "front") return drawCushion(g, lw, cx, theme);

  const sky = g.createLinearGradient(0, 0, 0, 210);
  sky.addColorStop(0, theme.sky[0]);
  sky.addColorStop(1, theme.sky[1]);
  g.fillStyle = sky;
  g.fillRect(0, 0, lw, 210);

  const glow = g.createRadialGradient(cx, 120, 10, cx, 120, 320);
  glow.addColorStop(0, theme.glow);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, lw, 210);

  if (theme.sun) {
    const sx = cx + 130;
    const sun = g.createRadialGradient(sx, 78, 4, sx, 78, 60);
    sun.addColorStop(0, "rgba(255,250,220,1)");
    sun.addColorStop(0.35, "rgba(255,230,150,0.9)");
    sun.addColorStop(1, "rgba(255,200,120,0)");
    g.fillStyle = sun;
    g.beginPath();
    g.arc(sx, 78, 60, 0, Math.PI * 2);
    g.fill();
  }

  for (const fx of theme.lights ? [cx - 170, cx + 170, cx - 360, cx + 360] : []) {
    if (fx < -40 || fx > lw + 40) continue;
    g.fillStyle = "#171B45";
    g.fillRect(fx - 3, 78, 6, 56);
    rr(g, fx - 17, 62, 34, 19, 5);
    g.fillStyle = "#1E2359";
    g.fill();
    g.strokeStyle = theme.neon ? "#3ED6B5" : "#575B89";
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = "#FFE066";
    for (const o of [-8, 0, 8]) {
      g.beginPath();
      g.arc(fx + o, 71.5, 2.8, 0, Math.PI * 2);
      g.fill();
    }
    const beam = g.createRadialGradient(fx, 72, 2, fx, 72, 42);
    beam.addColorStop(0, "rgba(255,224,102,0.35)");
    beam.addColorStop(1, "rgba(255,224,102,0)");
    g.fillStyle = beam;
    g.fillRect(fx - 42, 30, 84, 84);
  }

  if (theme.stars || theme.id === "night") {
    g.fillStyle = theme.stars ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.4)";
    const starCount = theme.stars ? 48 : 22;
    for (let i = 0; i < starCount; i++) {
      const sx = ((i * 137.5) % lw);
      const sy = 14 + ((i * 59.3) % 114);
      g.beginPath();
      g.arc(sx, sy, i % 4 === 0 ? 1.5 : 0.9, 0, Math.PI * 2);
      g.fill();
    }
  }

  drawStadiumArch(g, lw, cx, theme);

  // stands sitting cleanly at the top edge
  const curve = (y0) => {
    g.beginPath();
    g.moveTo(0, y0 + 18);
    g.quadraticCurveTo(cx, y0, lw, y0 + 18);
    g.lineTo(lw, 210);
    g.lineTo(0, 210);
    g.closePath();
  };
  curve(126);
  g.fillStyle = theme.stands[0];
  g.fill();
  curve(144);
  g.fillStyle = theme.stands[1];
  g.fill();
}

function drawStadiumArch(g, lw, cx, theme) {
  const a = theme.arch;
  if (!a || a === "bowl") return;
  g.save();
  if (a === "pavilion") {
    for (const side of [-1, 1]) {
      for (const off of [125, 250]) {
        const px = cx + side * off;
        if (px < -60 || px > lw + 60) continue;
        g.fillStyle = "#F4F6FB";
        g.strokeStyle = "#0B0F3A";
        g.lineWidth = 2;
        g.fillRect(px - 32, 114, 64, 24);
        g.strokeRect(px - 32, 114, 64, 24);
        g.beginPath();
        g.moveTo(px - 36, 114);
        g.lineTo(px, 95);
        g.lineTo(px + 36, 114);
        g.closePath();
        g.fillStyle = "#E8364F";
        g.fill();
        g.stroke();
        g.fillStyle = "#2A2FC9";
        for (const wx of [-18, 0, 18]) g.fillRect(px + wx - 4, 119, 8, 9);
      }
    }
  } else if (a === "arches") {
    g.fillStyle = "#9C4E34";
    g.fillRect(0, 112, lw, 26);
    g.fillStyle = "#F4DFC8";
    for (let x = ((cx - 18) % 36) - 36; x < lw + 36; x += 36) {
      g.beginPath();
      g.roundRect(x, 118, 20, 20, [10, 10, 0, 0]);
      g.fill();
    }
    g.fillStyle = "#FFE066";
    g.fillRect(0, 110, lw, 3);
  } else if (a === "coastal" || a === "beach") {
    if (a === "beach") {
      g.fillStyle = "#18C6E8";
      g.fillRect(0, 114, lw, 22);
      g.fillStyle = "rgba(255,255,255,0.55)";
      g.fillRect(0, 114, lw, 2);
    }
    for (const px of [cx - 135, cx + 135, cx - 255, cx + 255, cx - 375, cx + 375]) {
      if (px < -40 || px > lw + 40) continue;
      const lean = px < cx ? 1 : -1;
      g.strokeStyle = a === "beach" ? "#6F4E2E" : "#1D0E2E";
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(px, 136);
      g.quadraticCurveTo(px + lean * 10, 110, px + lean * 6, 94);
      g.stroke();
      g.strokeStyle = a === "beach" ? "#1E8E49" : "#1D0E2E";
      g.lineWidth = 3;
      g.lineCap = "round";
      for (const [dx, dy] of [[-18, -3], [18, -2], [-15, 7], [15, 7], [0, -10]]) {
        g.beginPath();
        g.moveTo(px + lean * 6, 94);
        g.quadraticCurveTo(px + lean * 6 + dx * 0.6, 90 + dy * 0.4, px + lean * 6 + dx, 96 + dy);
        g.stroke();
      }
    }
  } else if (a === "peaks") {
    g.fillStyle = "#2A3D6E";
    g.beginPath();
    g.moveTo(0, 138);
    for (let x = 0, i = 0; x <= lw + 90; x += 72, i++) {
      const py = 92 + ((i * 37) % 24);
      g.lineTo(x, py);
      g.lineTo(x + 36, 128);
    }
    g.lineTo(lw, 138);
    g.closePath();
    g.fill();
    g.fillStyle = "rgba(240,248,255,0.85)";
    for (let x = 0, i = 0; x <= lw + 90; x += 72, i++) {
      const py = 92 + ((i * 37) % 24);
      g.beginPath();
      g.moveTo(x, py);
      g.lineTo(x - 14, py + 15);
      g.lineTo(x + 14, py + 15);
      g.closePath();
      g.fill();
    }
  } else if (a === "skyline") {
    const step = 120;
    for (let base = ((cx - 60) % step) - step; base < lw + step; base += step) {
      for (const [ox, bw, bh] of [[10, 26, 46], [40, 22, 62], [68, 28, 38], [100, 18, 52]]) {
        const bx = base + ox;
        if (Math.abs(bx + bw / 2 - cx) < 62) continue;
        g.fillStyle = "#0F1536";
        g.fillRect(bx, 138 - bh, bw, bh);
        g.fillStyle = ox % 20 === 0 ? "rgba(62,214,181,0.55)" : "rgba(255,224,102,0.5)";
        for (let wy = 144 - bh; wy < 126; wy += 9) {
          for (let wx = bx + 4; wx < bx + bw - 5; wx += 7) g.fillRect(wx, wy, 4, 4);
        }
      }
    }
  } else if (a === "dome" || a === "space") {
    if (a === "space") {
      const px = cx - 125;
      const py = 104;
      g.fillStyle = "#9BE7FF";
      g.beginPath();
      g.arc(px, py, 14, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "#FFE066";
      g.lineWidth = 2.5;
      g.beginPath();
      g.ellipse(px, py, 26, 6, -0.25, 0, Math.PI * 2);
      g.stroke();
    }
    g.strokeStyle = theme.trim ?? "#3ED6B5";
    g.lineWidth = 3;
    g.globalAlpha = 0.65;
    for (const dy of [0, 14]) {
      g.beginPath();
      g.moveTo(0, 134 + dy);
      g.quadraticCurveTo(cx, 72 + dy, lw, 134 + dy);
      g.stroke();
    }
    g.globalAlpha = 1;
  } else if (a === "pagoda") {
    for (const px of [cx - 135, cx + 135, cx - 280, cx + 280]) {
      if (px < -50 || px > lw + 50) continue;
      g.fillStyle = "#2A1238";
      g.fillRect(px - 22, 114, 44, 24);
      for (const [ry, rw] of [[116, 30], [104, 22]]) {
        g.beginPath();
        g.moveTo(px - rw, ry);
        g.quadraticCurveTo(px, ry - 12, px + rw, ry);
        g.lineTo(px + rw - 6, ry + 5);
        g.lineTo(px - rw + 6, ry + 5);
        g.closePath();
        g.fill();
      }
      g.fillStyle = "rgba(255,183,197,0.85)";
      g.beginPath();
      g.arc(px - 34, 122, 14, 0, Math.PI * 2);
      g.arc(px + 34, 122, 14, 0, Math.PI * 2);
      g.fill();
    }
  } else if (a === "dunes") {
    g.fillStyle = "#E5A952";
    g.beginPath();
    g.moveTo(0, 138);
    g.quadraticCurveTo(cx * 0.5, 102, cx, 126);
    g.quadraticCurveTo(cx * 1.5, 100, lw, 134);
    g.lineTo(lw, 142);
    g.lineTo(0, 142);
    g.fill();
    for (const px of [cx - 140, cx + 140, cx - 280, cx + 280]) {
      if (px < -40 || px > lw + 40) continue;
      g.fillStyle = "#A3612B";
      g.fillRect(px - 22, 112, 44, 26);
      for (let mx = -22; mx <= 14; mx += 11) g.fillRect(px + mx, 106, 7, 6);
    }
  } else if (a === "palace") {
    for (const px of [cx - 125, cx + 125, cx - 265, cx + 265]) {
      if (px < -50 || px > lw + 50) continue;
      g.fillStyle = "#7A1F3D";
      g.strokeStyle = "#FFE066";
      g.lineWidth = 2;
      g.fillRect(px - 28, 114, 56, 24);
      g.strokeRect(px - 28, 114, 56, 24);
      g.beginPath();
      g.moveTo(px - 20, 114);
      g.quadraticCurveTo(px, 84, px + 20, 114);
      g.closePath();
      g.fillStyle = "#FFE066";
      g.fill();
      g.stroke();
    }
  }
  g.restore();
}

function drawCrowd(g, lw, cx, t, excite, theme) {
  if (theme.neon) {
    g.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) {
      g.strokeStyle = ["rgba(62,214,181,0.5)", "rgba(124,58,237,0.6)", "rgba(232,54,79,0.45)"][i];
      g.beginPath();
      g.moveTo(0, 118 + i * 7);
      g.quadraticCurveTo(cx, 102 + i * 7 + Math.sin(t / 400 + i) * 4, lw, 118 + i * 7);
      g.stroke();
    }
  }
  const amp = 1.4 + excite * 6;
  const paths = CROWD_COLORS.map(() => new Path2D());
  for (let row = 0; row < 2; row++) {
    const baseY = row === 0 ? 156 : 168;
    const rad = row ? 7.5 : 7;
    for (let i = 0, x = (row ? 26 : 18) - ((cx - 195) % 18 + 18) % 18; x < lw + 10; i++, x += row ? 20 : 18) {
      const dx = (x - cx) / (lw / 2);
      const y = baseY + dx * dx * 6 + Math.sin(t / (110 - excite * 30) + i * 1.7 + row) * amp * (0.4 + ((i * 7) % 5) / 5);
      const path = paths[(i * 3 + row * 2) % CROWD_COLORS.length];
      path.moveTo(x + rad, y);
      path.arc(x, y, rad, 0, Math.PI * 2);
    }
  }
  paths.forEach((path, i) => {
    g.fillStyle = CROWD_COLORS[i];
    g.fill(path);
  });
  if (theme.snow) {
    g.fillStyle = "rgba(255,255,255,0.85)";
    const flakes = new Path2D();
    for (let i = 0; i < 50; i++) {
      const fx = (((i * 97.3) % lw) + Math.sin(t / 900 + i) * 14 + lw) % lw;
      const fy = (i * 53 + t * (0.02 + (i % 5) * 0.006)) % 210;
      const fr = 1 + (i % 3) * 0.7;
      flakes.moveTo(fx + fr, fy);
      flakes.arc(fx, fy, fr, 0, Math.PI * 2);
    }
    g.fill(flakes);
  }
  if (theme.petals) {
    g.fillStyle = "rgba(255,195,215,0.9)";
    for (let i = 0; i < 32; i++) {
      const fx = (((i * 107.1 + t * 0.018) % lw) + Math.sin(t / 700 + i) * 16 + lw) % lw;
      const fy = (i * 47 + t * (0.018 + (i % 4) * 0.005)) % 210;
      g.beginPath();
      g.ellipse(fx, fy, 2.8, 1.5, i + t / 360, 0, Math.PI * 2);
      g.fill();
    }
  }
}

function drawCushion(g, lw, cx, theme) {
  g.save();
  g.beginPath();
  g.moveTo(0, 192 + 12);
  g.quadraticCurveTo(cx, 178, lw, 192 + 12);
  g.lineTo(lw, 206 + 8);
  g.quadraticCurveTo(cx, 192, 0, 206 + 8);
  g.closePath();
  g.fillStyle = theme.cushion;
  g.fill();
  g.strokeStyle = theme.trim ?? (theme.neon ? "#3ED6B5" : "#FFB52E");
  g.lineWidth = 3;
  g.stroke();

  g.beginPath();
  g.moveTo(0, 208 + 8);
  g.quadraticCurveTo(cx, 195, lw, 208 + 8);
  g.strokeStyle = "rgba(255,255,255,0.55)";
  g.lineWidth = 2;
  g.setLineDash([8, 5]);
  g.stroke();
  g.setLineDash([]);
  g.restore();
}

function drawBoundaryLED(g, lw, cx, t, excite, theme) {
  if (excite < 0.15) return;
  g.save();
  const segW = 32;
  const shift = (t * 0.18) % (segW * 2);
  g.beginPath();
  g.moveTo(0, 192 + 12);
  g.quadraticCurveTo(cx, 178, lw, 192 + 12);
  g.lineTo(lw, 206 + 8);
  g.quadraticCurveTo(cx, 192, 0, 206 + 8);
  g.closePath();
  g.clip();
  g.globalAlpha = clamp(excite * 0.75, 0, 0.65);
  for (let x = -segW * 2 + shift, i = 0; x < lw + segW; x += segW, i++) {
    g.fillStyle = i % 2 === 0 ? (theme.trim ?? (theme.neon ? "#3ED6B5" : "#FFE066")) : "#FFFFFF";
    g.fillRect(x, 176, segW * 0.45, 42);
  }
  g.restore();
}

function drawSightscreen(g, cx, theme, ballStyle) {
  const lightBall = ["white", "neon", "gold"].includes(ballStyle?.id);
  const brightTheme = ["day", "colosseum", "beach", "desert"].includes(theme.id);
  const w = 104;
  const h = 54;
  const x = cx - w / 2;
  const y = 128;
  g.save();
  g.fillStyle = "rgba(11,15,58,0.38)";
  rr(g, x + 3, y + 4, w, h, 3);
  g.fill();
  rr(g, x, y, w, h, 3);
  g.fillStyle = lightBall ? "#111636" : brightTheme ? "#F7F8FC" : "#DDE4F4";
  g.fill();
  g.strokeStyle = "#0B0F3A";
  g.lineWidth = 2.5;
  g.stroke();
  // center divider seam like a real sightscreen
  g.strokeStyle = lightBall ? "rgba(255,255,255,0.12)" : "rgba(11,15,58,0.14)";
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(cx, y + 3);
  g.lineTo(cx, y + h - 3);
  g.stroke();
  g.restore();
}

function drawField(g, lw, cx, h, theme) {
  g.save();
  g.beginPath();
  g.moveTo(0, 204);
  g.quadraticCurveTo(cx, 188, lw, 204);
  g.lineTo(lw, h);
  g.lineTo(0, h);
  g.closePath();
  g.fillStyle = theme.grass[0];
  g.fill();
  g.clip();

  if (theme.turfPattern === "radial") {
    g.strokeStyle = theme.grass[1];
    g.lineWidth = 34;
    for (let r = 80; r <= 720; r += 84) {
      g.beginPath();
      g.ellipse(cx, 480, r * 0.9, r * 0.95, 0, 0, Math.PI * 2);
      g.stroke();
    }
  } else {
    // clean perspective mowing stripes across the outfield
    const bands = [
      [220, 254],
      [298, 344],
      [400, 462],
      [532, 614],
      [702, 798],
    ];
    g.fillStyle = theme.grass[1];
    for (const [a, b] of bands) g.fillRect(0, a, lw, b - a);
    if (theme.turfPattern === "checks") {
      g.globalAlpha = 0.28;
      for (let side = -6; side <= 6; side += 2) {
        g.beginPath();
        g.moveTo(cx + side * 48, 190);
        g.lineTo(cx + (side + 1) * 48, 190);
        g.lineTo(cx + (side + 1) * 96, h);
        g.lineTo(cx + side * 96, h);
        g.closePath();
        g.fill();
      }
      g.globalAlpha = 1;
    }
  }

  if (theme.apron) {
    g.fillStyle = theme.apron;
    g.beginPath();
    g.moveTo(0, 204);
    g.quadraticCurveTo(cx, 188, lw, 204);
    g.lineTo(lw, 224);
    g.quadraticCurveTo(cx, 208, 0, 224);
    g.closePath();
    g.fill();
  }
  g.restore();

  // 30-yard dashed circle framing the whole pitch
  g.setLineDash([10, 8]);
  g.strokeStyle = "rgba(255,255,255,0.38)";
  g.lineWidth = 3;
  g.beginPath();
  g.ellipse(cx, 480, 175, 224, 0, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);

  // 22-yard pitch strip
  const pg = g.createLinearGradient(0, FAR_Y, 0, h);
  pg.addColorStop(0, "#B98749");
  pg.addColorStop(1, "#D8A96A");
  g.fillStyle = pg;
  g.beginPath();
  g.moveTo(cx - 30, FAR_Y);
  g.lineTo(cx + 30, FAR_Y);
  g.lineTo(cx + 96, h);
  g.lineTo(cx - 96, h);
  g.closePath();
  g.fill();
  g.strokeStyle = "#9C6E35";
  g.lineWidth = 3;
  g.stroke();

  g.fillStyle = "rgba(196,147,84,0.45)";
  g.beginPath();
  g.moveTo(cx - 10, FAR_Y + 2);
  g.lineTo(cx + 10, FAR_Y + 2);
  g.lineTo(cx + 30, h);
  g.lineTo(cx - 30, h);
  g.fill();

  // subtle bowler landing & batter crease wear
  g.fillStyle = "rgba(125,82,37,0.16)";
  for (const [wx, wy, rx, ry] of [
    [cx + 16, 294, 8, 3.5],
    [cx - 16, 294, 8, 3.5],
    [cx - 28, 720, 14, 7],
  ]) {
    g.beginPath();
    g.ellipse(wx, wy, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
  }

  // Far creases
  g.strokeStyle = "rgba(255,255,255,0.9)";
  g.lineWidth = 2.5;
  for (const [y, w] of [[282, 37], [296, 41]]) {
    g.beginPath();
    g.moveTo(cx - w, y);
    g.lineTo(cx + w, y);
    g.stroke();
  }
  for (const side of [-1, 1]) {
    g.beginPath();
    g.moveTo(cx + side * 23, 270);
    g.lineTo(cx + side * 26, 296);
    g.stroke();
  }

  // Near popping & bowling creases + return creases
  g.lineWidth = 4;
  for (const [y, w] of [[694, 83], [742, 93]]) {
    g.beginPath();
    g.moveTo(cx - w, y);
    g.lineTo(cx + w, y);
    g.stroke();
  }
  g.lineWidth = 2.5;
  for (const side of [-1, 1]) {
    g.beginPath();
    g.moveTo(cx + side * 56, 694);
    g.lineTo(cx + side * 66, 770);
    g.stroke();
  }
}

function drawFarStumps(g, cx) {
  g.save();
  g.translate(cx, FAR_Y - 4);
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

function drawBall(g, x, y, h, sc, superBall, s, trail, ballStyle) {
  const r = 12 * sc;
  const hk = 1 / (1 + h * 0.012);
  g.globalAlpha = 0.32 * hk;
  g.fillStyle = "#0B0F3A";
  g.beginPath();
  g.ellipse(x, y, r * 1.2 * hk, r * 0.5 * hk, 0, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
  const by = y - h * sc;
  s.trail.push({ x, y: by, r });
  if (s.trail.length > 7) s.trail.shift();
  drawTrailDots(g, s.trail, trail, superBall, s.clock, 0.6, (q, i) => r * (0.4 + i / 14));
  drawBallBody(g, x, by, r, superBall, s.clock / (s.delivery?.bowler === "spin" ? 20 : 38), ballStyle, s.clock);
}

function drawShotBall(g, s, t, trail, ballStyle) {
  const sh = s.shot;
  const k = clamp((t - sh.start) / sh.dur);
  const e = easeOut(k);
  const x = lerp(sh.from.x, sh.to.x, e) + Math.sin(Math.PI * e) * (sh.curve ?? 0);
  const gy = lerp(sh.from.y, sh.to.y, e);
  const bounceArc = sh.skid
    ? Math.abs(Math.sin(Math.PI * Math.min(1, k * 2.2))) * sh.lift * (1 - k * 0.6)
    : Math.sin(Math.PI * k) * sh.lift;
  const lift = bounceArc + lerp(sh.from.h * sh.from.sc, 0, k);
  const sc = lerp(sh.from.sc, sh.endScale, e);
  const r = 12 * sc * (sh.kind === "six" ? 1 + Math.sin(Math.PI * k) * 0.8 : 1);
  if (sh.kind === "six" && k > 0.92) return;
  if (sh.deep && k >= 1) return;
  s.shotBall = { x, y: gy };
  s.shotTrail = s.shotTrail ?? [];
  s.shotTrail.push({ x, y: gy - lift, r });
  if (s.shotTrail.length > 24) s.shotTrail.shift();
  // Smooth tapered white comet arc behind every shot (just like the 6-panel reference)
  if (!sh.dead && s.shotTrail.length >= 2) {
    const pts = s.shotTrail;
    const n = pts.length;
    g.save();
    g.lineCap = "round";
    g.lineJoin = "round";
    for (let i = 1; i < n; i++) {
      const f = i / (n - 1);
      g.globalAlpha = 0.08 + f * 0.72;
      g.strokeStyle = s.delivery?.superBall ? "#FFE066" : "#FFFFFF";
      g.lineWidth = Math.max(1.4, pts[i].r * (0.35 + f * 1.1));
      g.beginPath();
      g.moveTo(pts[i - 1].x, pts[i - 1].y);
      g.lineTo(pts[i].x, pts[i].y);
      g.stroke();
    }
    g.restore();
    g.globalAlpha = 1;
  }
  if (trail.id !== "classic") drawTrailDots(g, s.shotTrail, trail, false, t, 0.55, (q, i, n) => q.r * (0.25 + (i / n) * 0.7));
  const shk = 1 / (1 + lift * 0.012);
  g.globalAlpha = 0.28 * shk;
  g.fillStyle = "#0B0F3A";
  g.beginPath();
  g.ellipse(x, gy, r * shk, r * 0.4 * shk, 0, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
  drawBallBody(g, x, gy - lift, r, s.delivery?.superBall, t / 25, ballStyle, t);
  if (sh.caught && k > 0.9) {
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
    if (zone === "left") return { x: cx - 105, y: 475 };
    if (zone === "right") return { x: cx + 105, y: 475 };
    return { x: cx + 76, y: 390 };
  }
  if (zone === "left") return { x: cx - 175, y: 365 };
  if (zone === "right") return { x: cx + 175, y: 365 };
  return { x: cx + 68, y: 232 };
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
    let dive = 0;
    let mine = false;
    let crouch = 0;

    if (sh && sh.from) {
      const k = clamp((t - sh.start) / sh.dur);
      if (sh.deep === zone) {
        mine = true;
        x = lerp(home.x, sh.to.x, easeOut(Math.min(1, k * 1.15)));
        y = lerp(home.y, sh.to.y, easeOut(Math.min(1, k * 1.15)));
        moving = k < 0.88;
        celebrate = sh.kind === "deepCaught" && k >= 0.94;
        if ((sh.kind === "stopped" || sh.kind === "runs") && k > 0.72) {
          const dk = Math.sin(clamp((k - 0.72) / 0.28) * Math.PI);
          dive = (sh.to.x >= home.x ? 1 : -1) * dk * 0.65;
        }
      } else if (s.shotBall && ["four", "six", "runs"].includes(sh.kind)) {
        const c = easeOut(k) * 0.35;
        x = lerp(home.x, s.shotBall.x, c);
        y = lerp(home.y, s.shotBall.y, c);
        moving = k < 1;
      }
    } else if (s.phase === "runup") {
      const rk = clamp((t - s.t0) / (d.runup ?? 950));
      y = home.y + rk * 8;
      moving = rk < 0.85;
      crouch = rk > 0.8 ? (rk - 0.8) * 10 : 0;
    } else if (s.phase === "flight") {
      const u = clamp((t - s.release) / d.travel);
      y = home.y + 8 + u * 6;
      crouch = 2.5;
      moving = true;
    }

    const sc = depthScale(y + 30) * 1.55;
    const hop = celebrate ? Math.abs(Math.sin(t / 90)) * 9 : 0;
    if (!sh && s.phase !== "after") {
      g.font = "800 9px Commissioner, sans-serif";
      g.textAlign = "center";
      g.fillStyle = depth === "ring" ? "rgba(255,224,102,0.95)" : "rgba(255,255,255,0.85)";
      g.fillText(depth === "ring" ? "RING" : "DEEP", x, y + 48 * sc + 8);
      g.textAlign = "left";
    }
    g.save();
    g.translate(x, y - hop + crouch * 0.5);
    g.scale(sc, sc);
    g.globalAlpha = 0.28;
    g.fillStyle = "#0B0F3A";
    g.beginPath();
    g.ellipse(0, 40 + hop / sc, 13, 4.5, 0, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;

    g.rotate(dive);
    const stride = moving ? Math.sin(t / (sh ? 45 : 85)) * (sh ? 8 : 4.5) : 2;
    g.strokeStyle = "#FFFFFF";
    g.lineCap = "round";
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(-4, 24);
    g.lineTo(-6 - stride, 38 - crouch * 0.4);
    g.moveTo(4, 24);
    g.lineTo(6 + stride, 38 - crouch * 0.4);
    g.stroke();
    g.strokeStyle = "#F6C89F";
    g.lineWidth = 4;
    g.beginPath();
    const up = celebrate || (mine && clamp((t - sh.start) / sh.dur) > 0.7);
    const reach = dive ? 1 : 0;
    g.moveTo(-8, 10);
    g.lineTo(up ? -14 : reach ? -16 : -13, up ? -8 : reach ? 2 : 20);
    g.moveTo(8, 10);
    g.lineTo(up ? 14 : reach ? 18 : 13, up ? -8 : reach ? 0 : 20);
    g.stroke();
    rr(g, -10, 6 + crouch * 0.3, 20, 20, 7);
    g.fillStyle = colors.primary;
    g.fill();
    g.strokeStyle = "#0B0F3A";
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = colors.secondary;
    g.fillRect(-9, 13 + crouch * 0.3, 18, 3.5);
    g.beginPath();
    g.arc(0, -2 + crouch * 0.3, 9, 0, Math.PI * 2);
    g.fillStyle = "#F6C89F";
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(-9, -4 + crouch * 0.3);
    g.quadraticCurveTo(0, -14 + crouch * 0.3, 9, -4 + crouch * 0.3);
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
