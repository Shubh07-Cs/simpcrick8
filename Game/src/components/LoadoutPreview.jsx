import { useEffect, useRef } from "react";
import { drawBatter } from "./characters";
import { celebrate, drawFx, drawParticles, drawBallBody, drawTrailDots } from "./fx";
import { BATS, BALLS, TRAILS, KITS, THEMES, byId } from "../game/shop";

const W = 360;
const H = 250;
const CYCLE = 2700;

/**
 * A little live scene for the shop: your batter (bat + kit), the ball (skin + trail) flying for a six,
 * your six celebration, all on your stadium. Uses the same drawing code as the real match.
 */
export default function LoadoutPreview({ look, colors }) {
  const ref = useRef(null);
  const lookRef = useRef(look);
  lookRef.current = look;
  const colorsRef = useRef(colors);
  colorsRef.current = colors;

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const g = c.getContext("2d");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = W * dpr;
    c.height = H * dpr;
    const s = { clock: 0, particles: [], fx: [], trail: [], phase: "idle", swingT: -1e9 };
    let raf = 0;
    let last = performance.now();
    let cycleStart = -1e9; // start the first cycle straight away
    let celebrated = false;

    const frame = (now) => {
      const dt = Math.min(50, now - last);
      last = now;
      s.clock += dt;
      const t = s.clock;
      const L = lookRef.current;
      const theme = byId(THEMES, L.theme);
      const bat = byId(BATS, L.bat);
      const ball = byId(BALLS, L.ball);
      const trail = byId(TRAILS, L.trail);
      const kit = byId(KITS, L.kit);

      // ---- timeline: ball comes in (0-850), big hit, flies for six, celebrate, reset ----
      const k = t - cycleStart;
      if (k > CYCLE) {
        cycleStart = t;
        celebrated = false;
        s.trail = [];
        s.phase = "flight";
        s.tapped = false;
        s.result = null;
        s.delivery = { travel: 850, onStumps: true };
        s.release = t;
      }
      if (s.phase === "flight" && k >= 850) {
        s.phase = "shot";
        s.tapped = true;
        s.swingT = t - 90;
        s.shotType = "loft";
        s.aim = "straight";
        s.result = { kind: "six" };
        s.trail = [];
      }
      if (s.phase === "shot" && k > 1750 && !celebrated) {
        celebrated = true;
        celebrate(s, L.fx, W * 0.62, 70, W, 40, true);
      }
      // particles
      s.particles = s.particles.filter((q) => (q.life -= dt) > 0);
      for (const q of s.particles) {
        q.vy += q.g * dt;
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        q.rot += q.vr * dt;
      }

      // ---- background: your stadium ----
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const sky = g.createLinearGradient(0, 0, 0, 120);
      sky.addColorStop(0, theme.sky[0]);
      sky.addColorStop(1, theme.sky[1]);
      g.fillStyle = sky;
      g.fillRect(0, 0, W, 120);
      if (theme.sun) {
        g.fillStyle = "rgba(255,244,194,0.9)";
        g.beginPath();
        g.arc(W * 0.8, 34, 16, 0, Math.PI * 2);
        g.fill();
      }
      if (theme.lights)
        for (const x of [40, W - 40]) {
          g.fillStyle = "#FFE066";
          g.fillRect(x - 12, 14, 24, 8);
          g.fillStyle = "rgba(255,224,102,0.18)";
          g.beginPath();
          g.arc(x, 18, 26, 0, Math.PI * 2);
          g.fill();
        }
      g.fillStyle = theme.stands[0];
      g.fillRect(0, 92, W, 20);
      g.fillStyle = theme.stands[1];
      g.fillRect(0, 108, W, 14);
      const crowd = ["#FFB52E", "#3ED6B5", "#E8364F", "#FFFFFF", "#FFE066"];
      for (let i = 0; i < 30; i++) {
        g.fillStyle = crowd[i % 5];
        g.beginPath();
        g.arc(6 + i * 12.3, 104 + Math.sin(t / 120 + i) * (s.phase === "shot" && k > 1600 ? 3 : 0.8), 4, 0, Math.PI * 2);
        g.fill();
      }
      if (theme.snow) {
        g.fillStyle = "rgba(255,255,255,0.85)";
        for (let i = 0; i < 30; i++) {
          g.beginPath();
          g.arc((i * 47.3 + Math.sin(t / 700 + i) * 8) % W, (i * 31 + t * 0.03) % 130, 1.3, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.fillStyle = theme.cushion;
      g.fillRect(0, 122, W, 6);
      for (let i = 0; i < 8; i++) {
        g.fillStyle = theme.grass[i % 2];
        g.fillRect(0, 128 + i * 16, W, 16);
      }
      // pitch
      g.fillStyle = "#D8A96A";
      g.beginPath();
      g.moveTo(W / 2 - 22, 128);
      g.lineTo(W / 2 + 22, 128);
      g.lineTo(W / 2 + 70, H);
      g.lineTo(W / 2 - 70, H);
      g.closePath();
      g.fill();

      // ---- batter (real match drawing, scaled down) ----
      const sc = 0.78;
      g.setTransform(dpr * sc, 0, 0, dpr * sc, dpr * (W * 0.46 - (195 - 50) * sc), dpr * (H - 8 - 764 * sc));
      drawBatter(g, 195, s, t, colorsRef.current, bat, kit);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);

      // ---- ball ----
      let bx = null;
      let by;
      let r;
      if (s.phase === "flight") {
        const u = Math.min(1, k / 850);
        bx = W / 2 + 6 * u;
        by = 132 + (H - 70 - 132) * Math.pow(u, 1.3) - Math.sin(Math.PI * Math.min(1, u * 1.6)) * 14;
        r = 3 + 6 * u;
      } else if (s.phase === "shot" && k < 1800) {
        const u = (k - 850) / 950;
        bx = W * 0.52 + (W * 0.62 - W * 0.52) * u;
        by = H - 70 - u * (H - 140) - Math.sin(Math.PI * u) * 40;
        r = 9 * (1 + Math.sin(Math.PI * u) * 0.5) * (1 - u * 0.6);
      }
      if (bx != null) {
        s.trail.push({ x: bx, y: by, r });
        if (s.trail.length > 9) s.trail.shift();
        drawTrailDots(g, s.trail, trail, false, t, 0.6, (q, i, n) => q.r * (0.35 + i / (n * 1.6)));
        drawBallBody(g, bx, by, r, false, t / 40, ball, t);
      }

      drawParticles(g, s);
      drawFx(g, s, W, H);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={ref} className="loadout-canvas" style={{ aspectRatio: `${W} / ${H}` }} aria-label="Preview of your bat, ball, trail, six celebration, kit and stadium" />;
}
