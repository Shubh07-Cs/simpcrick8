// Tiny synthesized sound effects (no audio files = tiny download).
import { store } from "./storage";

let ctx = null;
let master = null;
let noiseBuf = null;
let adMuted = false; // true while a Poki ad is playing

/** Silence everything during ads (Poki rule), then bring it back. */
export function setAdMute(m) {
  adMuted = m;
  if (!ctx) return;
  if (m) ctx.suspend?.();
  else ctx.resume?.();
}

function ensure() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.7;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended" && !adMuted) ctx.resume();
  return ctx;
}

const on = () => !adMuted && store.get().settings.sound && ensure();

function noise({ dur = 0.3, freq = 1000, q = 1, type = "bandpass", gain = 0.5, attack = 0.005, delay = 0 }) {
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t, Math.random());
  src.stop(t + dur + 0.05);
  return { f, g, t };
}

function tone({ freq = 440, to = null, dur = 0.15, type = "sine", gain = 0.3, delay = 0 }) {
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export const sfx = {
  unlock() {
    if (store.get().settings.sound) ensure();
  },
  click() {
    if (!on()) return;
    tone({ freq: 660, to: 880, dur: 0.07, type: "triangle", gain: 0.15 });
  },
  bowl() {
    if (!on()) return;
    const n = noise({ dur: 0.35, freq: 600, q: 0.8, gain: 0.12, attack: 0.15 });
    n.f.frequency.linearRampToValueAtTime(1800, n.t + 0.35);
  },
  bounce() {
    if (!on()) return;
    tone({ freq: 180, to: 90, dur: 0.08, type: "sine", gain: 0.25 });
  },
  swing() {
    if (!on()) return;
    const n = noise({ dur: 0.18, freq: 900, q: 1.2, gain: 0.18, attack: 0.04 });
    n.f.frequency.linearRampToValueAtTime(2600, n.t + 0.18);
  },
  hit(strength = 1) {
    if (!on()) return;
    noise({ dur: 0.09, freq: 2400, q: 3, gain: 0.6 * strength, type: "bandpass" });
    tone({ freq: 900, to: 300, dur: 0.12, type: "triangle", gain: 0.35 * strength });
  },
  edge() {
    if (!on()) return;
    noise({ dur: 0.05, freq: 4200, q: 6, gain: 0.3 });
  },
  wicket() {
    if (!on()) return;
    for (let i = 0; i < 3; i++) tone({ freq: 1200 + i * 300, to: 500, dur: 0.12, type: "square", gain: 0.06, delay: i * 0.05 });
    tone({ freq: 160, to: 60, dur: 0.4, type: "sine", gain: 0.35 });
    noise({ dur: 0.9, freq: 400, q: 0.6, gain: 0.12, attack: 0.1, delay: 0.1 });
  },
  cheer(level = 1) {
    if (!on()) return;
    const n = noise({ dur: 1.2 + level, freq: 1300, q: 0.5, gain: 0.12 + 0.1 * level, attack: 0.25 });
    n.f.frequency.linearRampToValueAtTime(1800, n.t + 1);
    noise({ dur: 0.8 + level, freq: 3000, q: 0.8, gain: 0.05 * level, attack: 0.2, delay: 0.1 });
  },
  heartbeat() {
    if (!on()) return;
    tone({ freq: 70, to: 45, dur: 0.14, gain: 0.45 });
    tone({ freq: 65, to: 40, dur: 0.14, gain: 0.35, delay: 0.2 });
  },
  win() {
    if (!on()) return;
    [523, 659, 784, 1046].forEach((f, i) => tone({ freq: f, dur: 0.25, type: "triangle", gain: 0.2, delay: i * 0.12 }));
    this.cheer(1.5);
  },
  lose() {
    if (!on()) return;
    [392, 330, 262].forEach((f, i) => tone({ freq: f, dur: 0.3, type: "triangle", gain: 0.18, delay: i * 0.18 }));
  },
  power() {
    if (!on()) return;
    tone({ freq: 400, to: 1600, dur: 0.4, type: "sawtooth", gain: 0.08 });
  },
};

// ---------- background music (a small synthesized loop, no audio files) ----------
const BPM = 112;
const STEP = 60 / BPM / 2; // eighth notes
// chord roots (A minor → F → C → G), 8 steps each
const ROOTS = [57, 53, 48, 55];
const MELODY = [69, 0, 72, 0, 74, 72, 69, 0, 65, 0, 69, 0, 72, 0, 69, 67, 64, 0, 67, 0, 72, 0, 67, 64, 67, 0, 71, 0, 74, 72, 71, 67];
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

let musicTimer = null;
let musicBus = null;
let nextTime = 0;
let stepIdx = 0;

function note(freq, start, dur, type, gain) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(gain, start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.001, start + dur);
  o.connect(g).connect(musicBus);
  o.start(start);
  o.stop(start + dur + 0.05);
}

function hat(start) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = "highpass";
  f.frequency.value = 7000;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.12, start);
  g.gain.exponentialRampToValueAtTime(0.001, start + 0.05);
  src.connect(f).connect(g).connect(musicBus);
  src.start(start, Math.random());
  src.stop(start + 0.06);
}

function kick(start) {
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(140, start);
  o.frequency.exponentialRampToValueAtTime(45, start + 0.12);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.5, start);
  g.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
  o.connect(g).connect(musicBus);
  o.start(start);
  o.stop(start + 0.2);
}

function schedule() {
  while (nextTime < ctx.currentTime + 0.25) {
    const bar = Math.floor(stepIdx / 8) % ROOTS.length;
    const i = stepIdx % 8;
    const root = ROOTS[bar];
    if (i % 2 === 0) note(midi(root - 12), nextTime, STEP * 1.6, "triangle", 0.22);
    if (i === 0 || i === 4) kick(nextTime);
    hat(nextTime);
    const m = MELODY[stepIdx % MELODY.length];
    if (m) note(midi(m), nextTime, STEP * 1.4, "square", 0.045);
    nextTime += STEP;
    stepIdx++;
  }
}

export const music = {
  start() {
    if (musicTimer || !store.get().settings.sound || store.get().settings.music === false) return;
    if (!ensure()) return;
    musicBus = ctx.createGain();
    musicBus.gain.value = 0.35;
    musicBus.connect(master);
    nextTime = ctx.currentTime + 0.05;
    musicTimer = setInterval(schedule, 100);
  },
  stop() {
    if (!musicTimer) return;
    clearInterval(musicTimer);
    musicTimer = null;
    const bus = musicBus;
    bus.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    setTimeout(() => bus.disconnect(), 600);
    musicBus = null;
  },
};
