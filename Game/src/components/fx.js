// Shared visual effects: six celebrations (shop "Six FX") and the ball's look.
// Used by the match canvas (PitchView) and the shop's live preview, so what you buy is exactly what you see.
// Everything here is cheap: plain arcs/rects, no shadowBlur (that is what made Firefox stutter).

const CONFETTI = ["#FFB52E", "#3ED6B5", "#E8364F", "#FFE066", "#FFFFFF", "#7C3AED"];
const RAINBOW = ["#E8364F", "#FFB52E", "#FFE066", "#3ED6B5", "#2BA3E8", "#7C3AED"];

/** Particle burst into s.particles (same particle format PitchView already moves and draws). */
export function burst(s, x, y, n, colors, speed = 2, grav = 0.001, confetti = false, extra = {}) {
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
      ...extra,
    });
  }
}

function cameraFlashes(s, width, y0, n = 26) {
  for (let i = 0; i < n; i++)
    s.particles.push({ x: Math.random() * width, y: y0 + Math.random() * 30, vx: 0, vy: 0, g: 0, life: 150 + Math.random() * 500, max: 400, color: "#FFFFFF", size: 2 + Math.random() * 2.5, rot: 0, vr: 0 });
}

/**
 * Play the equipped celebration. (x, y) = where the ball landed, width = canvas width in logical px,
 * sky = a y-coordinate in the sky, big = six (true) or four (false).
 */
export function celebrate(s, style, x, y, width, sky, big = true) {
  s.fx = s.fx ?? [];
  const t = s.clock;
  const n = big ? 1 : 0.45;
  if (style === "fireworks") {
    const shots = big ? 5 : 2;
    for (let i = 0; i < shots; i++) {
      const fx = width * (0.15 + Math.random() * 0.7);
      const fy = sky + Math.random() * 70;
      const col = [CONFETTI[(i * 2) % 6], CONFETTI[(i * 2 + 1) % 6]];
      s.fx.push({ kind: "rocket", x: fx, y: fy, from: sky + 200, at: t + i * 220, dur: 380, col, done: false });
    }
  } else if (style === "coins") {
    const count = Math.round(60 * n);
    for (let i = 0; i < count; i++)
      s.particles.push({
        x: Math.random() * width,
        y: sky - 100 - Math.random() * 160,
        vx: (Math.random() - 0.5) * 0.03,
        vy: 0.12 + Math.random() * 0.12,
        g: 0.0006,
        life: 1600 + Math.random() * 600,
        max: 2000,
        color: "#FFC72C",
        size: 5 + Math.random() * 3,
        rot: Math.random() * 6,
        vr: 0.01 + Math.random() * 0.02,
        coin: true,
      });
    s.fx.push({ kind: "text", text: big ? "+6" : "+4", x, y: y - 20, at: t, dur: 900, col: "#FFC72C" });
  } else if (style === "lightning") {
    s.fx.push({ kind: "bolt", x, y, top: sky - 120, at: t, dur: big ? 520 : 300, seed: Math.random() * 1000 });
    if (big) s.fx.push({ kind: "bolt", x: x + (x > width / 2 ? -90 : 90), y: y + 20, top: sky - 120, at: t + 140, dur: 380, seed: Math.random() * 1000 });
    s.fx.push({ kind: "screen", at: t, dur: 220, col: "rgba(220,235,255,0.55)" });
    burst(s, x, y, Math.round(24 * n), ["#FFFFFF", "#9BE7FF", "#FFF27A"], 4, 0.0008);
  } else if (style === "rainbow") {
    for (let i = 0; i < 6; i++) s.fx.push({ kind: "ring", x: width / 2, y: y + 60, at: t + i * 70, dur: big ? 1000 : 650, col: RAINBOW[i], max: (big ? 300 : 170) + i * 12 });
    burst(s, x, y, Math.round(36 * n), RAINBOW, 3.5, 0.0012, true);
  } else {
    // default: confetti + camera flashes
    cameraFlashes(s, width, sky + 40, big ? 26 : 10);
    burst(s, x, y, Math.round(40 * n), CONFETTI, 3.5, 0.0012, true);
  }
}

/** Draw the timed overlays (rockets, bolts, rings, floating text). Particles are drawn by the caller. */
export function drawFx(g, s, width, height) {
  if (!s.fx?.length) return;
  const t = s.clock;
  s.fx = s.fx.filter((f) => t - f.at < f.dur + 1200);
  for (const f of s.fx) {
    const k = (t - f.at) / f.dur;
    if (k < 0) continue;
    if (f.kind === "rocket") {
      if (k < 1) {
        // rising streak
        const y = f.from + (f.y - f.from) * k;
        g.globalAlpha = 0.9;
        g.strokeStyle = "#FFF4C2";
        g.lineWidth = 2.5;
        g.beginPath();
        g.moveTo(f.x, y + 22);
        g.lineTo(f.x, y);
        g.stroke();
      } else if (!f.done) {
        f.done = true;
        burst(s, f.x, f.y, 50, f.col, 6, 0.0004, false, { life: 900 + Math.random() * 300, max: 1100, size: 3.2 });
        burst(s, f.x, f.y, 14, ["#FFFFFF"], 3, 0.0004, false, { size: 2.4 });
      }
    } else if (f.kind === "bolt" && k < 1) {
      g.globalAlpha = 1 - k;
      let px = f.x;
      let py = f.top;
      g.strokeStyle = "#FFFFFF";
      g.lineWidth = 5;
      g.lineJoin = "round";
      g.beginPath();
      g.moveTo(px, py);
      const steps = 7;
      for (let i = 1; i <= steps; i++) {
        const jit = Math.sin(f.seed + i * 12.9) * 26;
        px = f.x + (i === steps ? 0 : jit);
        py = f.top + ((f.y - f.top) * i) / steps;
        g.lineTo(px, py);
      }
      g.stroke();
      g.strokeStyle = "#9BE7FF";
      g.lineWidth = 2;
      g.stroke();
    } else if (f.kind === "screen" && k < 1) {
      g.globalAlpha = 1 - k;
      g.fillStyle = f.col;
      g.fillRect(-50, -50, width + 100, height + 100);
    } else if (f.kind === "ring" && k < 1) {
      g.globalAlpha = (1 - k) * 0.8;
      g.strokeStyle = f.col;
      g.lineWidth = 8 * (1 - k) + 2;
      g.beginPath();
      g.ellipse(f.x, f.y, f.max * k, f.max * k * 0.42, 0, 0, Math.PI * 2);
      g.stroke();
    } else if (f.kind === "text" && k < 1) {
      g.globalAlpha = 1 - k * k;
      g.font = "400 34px Bangers, Nunito, sans-serif";
      g.textAlign = "center";
      g.lineWidth = 5;
      g.strokeStyle = "#15120e";
      g.strokeText(f.text, f.x, f.y - k * 50);
      g.fillStyle = f.col;
      g.fillText(f.text, f.x, f.y - k * 50);
      g.textAlign = "left";
    }
  }
  g.globalAlpha = 1;
}

/** Draw one particle list (confetti, sparks, coins). */
export function drawParticles(g, s) {
  for (const q of s.particles) {
    g.globalAlpha = Math.max(0, Math.min(1, q.life / (q.max * 0.5)));
    g.fillStyle = q.color;
    if (q.coin) {
      // spinning coin: an ellipse that narrows and widens
      const w = Math.abs(Math.cos(q.rot)) * q.size + 1;
      g.beginPath();
      g.ellipse(q.x, q.y, w, q.size, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "#B07A00";
      g.lineWidth = 1.2;
      g.stroke();
    } else if (q.confetti) {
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
}

/** The ball. style = an entry from BALLS. */
export function drawBallBody(g, x, y, r, superBall, rot = 0, style = null, t = 0) {
  const b = style ?? { fill: "#E8364F", rim: "#FFFFFF", seam: "#FFE066" };
  const halo = superBall ? "rgba(255,224,102,0.3)" : b.halo;
  if (halo) {
    g.fillStyle = halo;
    g.beginPath();
    g.arc(x, y, r * (superBall ? 2 : 1.7), 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(x, y, r * 1.35, 0, Math.PI * 2);
    g.fill();
  }
  if (b.flame && !superBall) {
    // little flickering flames around the ball
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + t / 90;
      const fl = r * (1.25 + Math.sin(t / 50 + i * 2) * 0.25);
      g.fillStyle = i % 2 ? "#FFE066" : "#FF6A00";
      g.beginPath();
      g.arc(x + Math.cos(a) * fl * 0.7, y + Math.sin(a) * fl * 0.7, r * 0.45, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.fillStyle = superBall ? "#FFB52E" : b.fill;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = b.rim;
  g.lineWidth = Math.max(1, r / 5);
  g.stroke();
  // seam, rotating so the ball visibly spins
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.strokeStyle = superBall ? "#FFE066" : b.seam;
  g.lineWidth = Math.max(0.8, r / 6);
  g.beginPath();
  g.ellipse(0, 0, r * 0.35, r * 0.92, 0, 0, Math.PI * 2);
  g.stroke();
  g.restore();
}

/** Trail dots behind a moving ball. trail = an entry from TRAILS. */
export function drawTrailDots(g, pts, trail, superBall, t, alpha = 0.6, sizeOf = (q, i, n) => q.r * (0.4 + i / (n * 2))) {
  const n = pts.length;
  pts.forEach((q, i) => {
    g.globalAlpha = (i / n) * (trail.id === "classic" ? alpha * 0.6 : alpha);
    g.fillStyle = superBall ? "#FFE066" : trail.colors[(i + Math.floor(t / 60)) % trail.colors.length];
    const r = sizeOf(q, i, n);
    if (trail.spark && i % 2 === 0) {
      // 4-point star
      g.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + t / 120;
        const rad = k % 2 ? r * 0.45 : r * 1.4;
        g.lineTo(q.x + Math.cos(a) * rad, q.y + Math.sin(a) * rad);
      }
      g.closePath();
      g.fill();
    } else {
      g.beginPath();
      g.arc(q.x, q.y, r, 0, Math.PI * 2);
      g.fill();
    }
  });
  g.globalAlpha = 1;
}
