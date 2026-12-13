// Core rules: deliveries (pace & spin), reading the ball, shot choice and results.

export const DIFFICULTY = {
  easy: {
    label: "Easy",
    travel: [1050, 1300],
    windows: { perfect: 48, great: 132, good: 175, edge: 225 },
    runRate: [2.0, 2.2], // ~12-13 runs off 6 balls: very chaseable
    extraWicket: 1,
    fielders: 1,
    guideFrom: 0, // line guide shows from release
    markerMs: Infinity, // landing marker stays until the bounce
    speedText: "Slow",
    risk: 0.4, // how often mistakes get punished (catches, edges)
    timingRing: true,
  },
  medium: {
    label: "Medium",
    travel: [800, 1050],
    windows: { perfect: 34, great: 88, good: 135, edge: 180 },
    runRate: [3.9, 4.4],
    extraWicket: 0,
    fielders: 1,
    guideFrom: 0.25,
    markerMs: Infinity,
    speedText: "Medium",
    risk: 0.4,
    timingRing: true,
  },
  hard: {
    label: "Hard",
    travel: [600, 850],
    windows: { perfect: 28, great: 76, good: 108, edge: 140 },
    runRate: [3.5, 3.9],
    extraWicket: 0,
    fielders: 3,
    guideFrom: "bounce", // only after it pitches
    markerMs: 260, // brief flash
    speedText: "Fast",
    risk: 0.8,
    timingRing: false,
  },
};

export const OVER_OPTIONS = [1, 2, 3];

/** Balls and wickets for a match length. */
export function matchRules(difficultyKey, overs) {
  const base = { 1: 2, 2: 3, 3: 3 }[overs] ?? 3;
  return { balls: overs * 6, wickets: base + DIFFICULTY[difficultyKey].extraWicket };
}

export const ZONES = ["left", "straight", "right"];
export const ZONE_LABEL = { left: "Left", straight: "Straight", right: "Right" };

export const DELIVERY_NAMES = {
  good: "Good length",
  outswing: "Outswinger",
  inswing: "Inswinger",
  yorker: "Yorker!",
  bouncer: "Bouncer!",
  slower: "Slower ball!",
  wide: "Short & wide",
  fulltoss: "Full toss!",
  offbreak: "Off-break",
  legbreak: "Leg-break",
  googly: "Googly!",
  topspin: "Top-spinner",
  armball: "Arm ball",
  flighted: "Flighted",
};

const PACE_MIX = { good: 0.24, outswing: 0.14, inswing: 0.14, yorker: 0.12, bouncer: 0.12, slower: 0.1, wide: 0.08, fulltoss: 0.06 };
const SPIN_MIX = { offbreak: 0.24, legbreak: 0.24, googly: 0.14, topspin: 0.14, armball: 0.12, flighted: 0.12 };

/** Small seeded random generator (Daily Challenge: same balls for everyone). */
export function seededRng(seed) {
  let h = 1779033703 ^ String(seed).length;
  for (const ch of String(seed)) {
    h = Math.imul(h ^ ch.charCodeAt(0), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(mix, rng) {
  let r = rng();
  for (const [k, w] of Object.entries(mix)) {
    if ((r -= w) <= 0) return k;
  }
  return Object.keys(mix)[0];
}

/** Sideways position at the batter → which shot direction it needs. */
export const zoneOf = (line) => (line < -9 ? "left" : line > 9 ? "right" : "straight");

export function lengthOf(d) {
  if (d.type === "fulltoss") return "fulltoss";
  if (d.bounceAt > 0.88) return "yorker";
  if (d.bounceAt > 0.66) return "full";
  if (d.bounceAt > 0.45) return "good";
  return "short";
}

/**
 * Build one delivery.
 * The ball's sideways path: release (startX) → pitch (pitchLine) → batter (line).
 * Swing bends it in the air, spin changes direction after the bounce.
 */
export function createDelivery(difficultyKey, { bowler = "pace", superBall = false, rng = Math.random, speed = 1, type: forcedType } = {}) {
  const r = (a, b) => a + rng() * (b - a);
  const anyZone = () => [r(-22, -12), r(-7, 7), r(12, 22)][Math.floor(rng() * 3)];
  const d = DIFFICULTY[difficultyKey];
  const type = forcedType ?? pick(bowler === "spin" ? SPIN_MIX : PACE_MIX, rng);

  let travel = r(d.travel[0], d.travel[1]) * speed;
  let bounceAt = r(0.5, 0.62);
  let bounceHeight = r(22, 34);
  let line = anyZone();
  let pitchLine = line * 0.7;
  let swing = 0; // air curve
  let runup = 950;

  switch (type) {
    case "outswing":
      pitchLine = r(3, 9);
      line = r(13, 22);
      swing = r(8, 12);
      break;
    case "inswing":
      pitchLine = r(-5, 2);
      line = r(-20, -10);
      swing = -r(8, 12);
      break;
    case "yorker":
      bounceAt = r(0.9, 0.95);
      bounceHeight = r(4, 8);
      line = r(-6, 6);
      pitchLine = line;
      break;
    case "bouncer":
      bounceAt = r(0.3, 0.38);
      bounceHeight = r(66, 80);
      line = r(-20, -10);
      pitchLine = line * 0.6;
      break;
    case "slower":
      travel *= 1.38;
      break;
    case "wide":
      bounceAt = r(0.4, 0.46);
      bounceHeight = r(36, 44);
      line = r(16, 26);
      pitchLine = line * 0.8;
      break;
    case "fulltoss":
      bounceAt = 1.08;
      line = anyZone();
      pitchLine = line;
      break;
    // ---- spin ----
    case "offbreak":
      pitchLine = r(8, 16);
      line = r(-18, -10);
      break;
    case "legbreak":
      pitchLine = r(-16, -8);
      line = r(12, 22);
      break;
    case "googly":
      // released like a leg-break, but spins the other way
      pitchLine = r(8, 16);
      line = r(-22, -11);
      break;
    case "topspin":
      bounceHeight = r(46, 56);
      line = r(-6, 6);
      pitchLine = line;
      break;
    case "armball":
      travel *= 0.85;
      line = r(10, 18);
      pitchLine = line * 0.9;
      break;
    case "flighted":
      bounceAt = r(0.7, 0.8);
      travel *= 1.12;
      line = anyZone();
      pitchLine = line + r(-6, 6);
      break;
    default:
      break;
  }
  if (bowler === "spin") {
    travel *= 1.22;
    runup = 650;
    bounceHeight = Math.max(bounceHeight, 26);
  }

  const zone = zoneOf(line);
  // Easy & Medium: the guide never changes its mind, so it shows the final direction from the start.
  // Only Hard keeps the late swing/turn surprise.
  const preZone = difficultyKey === "hard" ? zoneOf(pitchLine) : zone;
  return {
    type,
    bowler,
    name: DELIVERY_NAMES[type],
    travel: Math.max(420, travel),
    runup,
    bounceAt,
    bounceHeight,
    startX: bowler === "spin" ? 10 : 18,
    pitchLine,
    line,
    swing,
    zone, // the shot direction this ball needs
    preZone, // where it looks like it's going before swing/turn
    turns: zone !== preZone,
    onStumps: Math.abs(line) < 9 && type !== "bouncer" && type !== "wide",
    length: null,
    superBall,
    difficulty: difficultyKey,
    field: null,
  };
}

/** Sideways position of the ball at progress u (0 release → 1 batter). */
export function ballLineAt(d, u) {
  const ub = Math.min(d.bounceAt, 1);
  if (u <= ub) {
    const k = u / ub;
    return d.startX + (d.pitchLine - d.startX) * k + d.swing * Math.sin(Math.PI * k) * 0.5;
  }
  const k = (u - ub) / Math.max(0.05, 1 - ub);
  return d.pitchLine + (d.line - d.pitchLine) * k;
}

/** Easy mode: the game picks the best direction and shot for you. */
export function autoShot(d) {
  const fielder = d.superBall ? null : d.field?.[d.zone];
  const len = lengthOf(d);
  const shot = len === "yorker" || fielder === "deep" ? "ground" : "loft";
  return { aim: d.zone, shot };
}

/** Grade a tap. diff = tapTime - arrivalTime (ms, negative = early). mult widens the windows. */
export function judge(diff, difficultyKey, mult = 1) {
  const w = DIFFICULTY[difficultyKey].windows;
  const a = Math.abs(diff) / mult;
  let grade = "miss";
  if (a <= w.perfect) grade = "perfect";
  else if (a <= w.great) grade = "great";
  else if (a <= w.good) grade = "good";
  else if (a <= w.edge) grade = "edge";
  return { grade, early: diff < 0, diff };
}

/** How much easier the timing is for this shot choice. */
export function timingMultiplier(d, aim, shot) {
  let m = 1;
  if (d.superBall) m *= 1.8;
  if (d.type === "fulltoss") m *= 1.4;
  if (shot === "defend") return m * 1.5;
  if (aim === d.zone) m *= 1.25;
  else if ((aim === "left" && d.zone === "right") || (aim === "right" && d.zone === "left")) m *= 0.75;
  return m;
}

const chance = (p) => Math.random() < p;

/**
 * Turn a swing into a result.
 * shot: ground | loft | defend | none     aim: left | straight | right
 * kinds: six four runs stopped deepCaught caught edgeRuns topEdge blocked bowled lbw beaten left
 */
export function resolveShot(grade, d, { shot = "ground", aim = "straight", early = false } = {}) {
  const field = d.superBall ? {} : d.field ?? {};
  const fielder = field[aim]; // undefined | "ring" | "deep"
  const match = aim === d.zone;
  const opposite = (aim === "left" && d.zone === "right") || (aim === "right" && d.zone === "left");
  const len = lengthOf(d);
  const base = { aim, shot, match };
  const risk = DIFFICULTY[d.difficulty]?.risk ?? 1;
  const risky = (p) => chance(p * risk);

  if (shot === "none") {
    return d.onStumps ? { ...base, kind: "bowled", runs: 0, out: true } : { ...base, kind: "left", runs: 0, out: false };
  }

  if (grade === "miss") {
    if (!d.onStumps) return { ...base, kind: "beaten", runs: 0, out: false };
    return !match && shot !== "defend" && chance(0.5) ? { ...base, kind: "lbw", runs: 0, out: true } : { ...base, kind: "bowled", runs: 0, out: true };
  }

  if (shot === "defend") {
    if (grade === "edge") return chance(0.25) ? { ...base, kind: "caught", runs: 0, out: true } : { ...base, kind: "blocked", runs: 0, out: false };
    if (grade === "perfect" && chance(0.4)) return { ...base, kind: "runs", runs: 1, out: false, dab: true };
    return { ...base, kind: "blocked", runs: 0, out: false };
  }

  if (grade === "edge") return chance(0.5) ? { ...base, kind: "caught", runs: 0, out: true } : { ...base, kind: "edgeRuns", runs: 1, out: false };

  // wrong line → edges
  if (!match && !d.superBall && risky(opposite ? 0.45 : 0.18)) {
    return chance(0.5) ? { ...base, kind: "caught", runs: 0, out: true, wrongLine: true } : { ...base, kind: "edgeRuns", runs: 1, out: false, wrongLine: true };
  }
  // length rules
  if (len === "yorker" && shot === "loft" && grade !== "perfect" && risky(0.5)) return { ...base, kind: "bowled", runs: 0, out: true, dugOut: true };
  if (len === "short" && shot === "ground" && grade !== "perfect" && risky(0.3)) return { ...base, kind: "topEdge", runs: 0, out: true };

  if (shot === "ground") {
    if (grade === "perfect" || grade === "great") {
      if (fielder === "ring") return { ...base, kind: "stopped", runs: grade === "perfect" ? 1 : 0, out: false };
      // a perfect shot can still beat the deep fielder on easier levels
      if (fielder === "deep" && !(grade === "perfect" && chance(1 - risk))) return { ...base, kind: "runs", runs: 2, out: false, cutOff: true };
      return { ...base, kind: "four", runs: 4, out: false, gap: true };
    }
    if (fielder === "ring") return { ...base, kind: "stopped", runs: 0, out: false };
    return { ...base, kind: "runs", runs: early ? 1 : chance(0.6) ? 2 : 1, out: false, gap: !fielder };
  }

  // loft
  if (grade === "perfect") {
    if (fielder === "deep" && risky(0.3)) return { ...base, kind: "deepCaught", runs: 0, out: true };
    return { ...base, kind: "six", runs: 6, out: false, gap: !fielder, overRing: fielder === "ring" };
  }
  if (grade === "great") {
    if (fielder === "deep") return risky(0.55) ? { ...base, kind: "deepCaught", runs: 0, out: true } : { ...base, kind: "four", runs: 4, out: false };
    if (fielder === "ring") return { ...base, kind: "six", runs: 6, out: false, overRing: true };
    return chance(0.6) ? { ...base, kind: "six", runs: 6, out: false, gap: true } : { ...base, kind: "four", runs: 4, out: false, gap: true };
  }
  // good timing on a lofted shot = mis-hit
  if (risky(fielder ? 0.6 : 0.4)) return { ...base, kind: fielder === "deep" ? "deepCaught" : "caught", runs: 0, out: true, skied: true };
  return { ...base, kind: "runs", runs: chance(0.5) ? 2 : 1, out: false };
}

export function makeTarget(difficultyKey, balls, rng = Math.random) {
  const d = DIFFICULTY[difficultyKey];
  return Math.max(6, Math.round(balls * (d.runRate[0] + rng() * (d.runRate[1] - d.runRate[0]))));
}

/** Random field for the first over: zone → "ring" | "deep". */
export function randomField(difficultyKey, rng = Math.random) {
  const n = DIFFICULTY[difficultyKey].fielders;
  const zones = [...ZONES];
  const field = {};
  for (let i = 0; i < n; i++) {
    const z = zones.splice(Math.floor(rng() * zones.length), 1)[0];
    field[z] = rng() < 0.5 ? "ring" : "deep";
  }
  return field;
}

/**
 * The captain's field for the next over, based on where you scored.
 * history: [{ aim, shot, runs }] for recent balls.
 */
export function captainField(difficultyKey, history, rng = Math.random) {
  const n = DIFFICULTY[difficultyKey].fielders;
  const score = { left: 0, straight: 0, right: 0 };
  const lofted = { left: 0, straight: 0, right: 0 };
  for (const b of history) {
    if (!b.aim || b.shot === "defend" || b.shot === "none") continue;
    score[b.aim] += b.runs + 0.5;
    if (b.shot === "loft") lofted[b.aim] += 1;
  }
  const order = [...ZONES].sort((a, b) => score[b] - score[a] + (rng() - 0.5) * 0.3);
  const field = {};
  order.slice(0, n).forEach((z) => {
    field[z] = lofted[z] > 0 && lofted[z] >= (history.filter((b) => b.aim === z).length - lofted[z]) ? "deep" : "ring";
    if (score[z] === 0) field[z] = rng() < 0.5 ? "ring" : "deep";
  });
  const top = order[0];
  const msg = score[top] > 0 ? `Captain moves a ${field[top] === "deep" ? "deep" : "ring"} fielder to ${ZONE_LABEL[top].toUpperCase()}` : null;
  return { field, msg };
}

const LINES = {
  six: ["Into the crowd!", "That's huge!", "Out of the ground!", "Sweet as you like!"],
  four: ["Races to the rope!", "Cracking shot!", "Pierced the gap!"],
  runs: ["Good running!", "Pushed into the gap.", "Smart cricket."],
  edgeRuns: ["Thick edge, they run!", "Lucky! Off the edge."],
  caught: ["Edged and taken!", "Caught behind!"],
  deepCaught: ["Straight to the fielder!", "Taken in the deep!", "Found the fielder!"],
  stopped: ["Great stop in the field!", "Fielder cuts it off.", "Hit it straight at him!"],
  topEdge: ["Top edge, and taken!", "Tried to drive a short one…"],
  blocked: ["Solid defence.", "Blocked out.", "Dead bat."],
  bowled: ["Clean bowled!", "Timber! Stumps everywhere!"],
  lbw: ["Plumb LBW!", "Trapped in front!"],
  beaten: ["Beaten all ends up!", "Swing and a miss!"],
  left: ["Left alone.", "Watched it go by."],
};

export const commentary = (kind, d) => {
  const list = LINES[kind] ?? [""];
  const line = list[Math.floor(Math.random() * list.length)];
  return d?.name ? `${d.name.replace(/!$/, "")} — ${line}` : line;
};

export function calloutFor(result, judged, superBall) {
  const { kind } = result;
  const choice = result.match && (kind === "six" || kind === "four") ? "PERFECT SHOT CHOICE!" : undefined;
  if (kind === "six") return { title: superBall ? "SUPER SIX!" : "SIX!", tone: "gold", big: true, sub: result.overRing ? "OVER THE INFIELD!" : choice ?? "FOUND THE GAP!" };
  if (kind === "four") return { title: "FOUR!", tone: "mint", big: true, sub: choice ?? "FOUND THE GAP!" };
  if (kind === "bowled") return { title: "BOWLED!", tone: "red", big: true, sub: result.dugOut ? "DON'T LOFT A YORKER" : undefined };
  if (kind === "lbw") return { title: "LBW!", tone: "red", big: true, sub: "WRONG LINE" };
  if (kind === "caught") return { title: "CAUGHT!", tone: "red", big: true, sub: result.wrongLine ? "WRONG LINE" : result.skied ? "MIS-HIT" : undefined };
  if (kind === "topEdge") return { title: "TOP EDGE!", tone: "red", big: true, sub: "PULL SHORT BALLS IN THE AIR" };
  if (kind === "deepCaught") return { title: "DEEP CATCH!", tone: "red", big: true, sub: "DEEP FIELDER — KEEP IT LOW" };
  if (kind === "stopped") return { title: "STOPPED!", tone: "white", big: false, sub: "RING FIELDER — GO OVER THE TOP" };
  if (kind === "blocked") return { title: "BLOCKED", tone: "white", big: false, sub: "SAFE" };
  if (kind === "left") return { title: "LEFT", tone: "white", big: false };
  const timing = judged ? (judged.early ? "EARLY!" : "LATE!") : "";
  if (kind === "runs") return { title: `${result.runs} RUN${result.runs > 1 ? "S" : ""}`, tone: "white", big: false, sub: result.cutOff ? "CUT OFF IN THE DEEP" : result.dab ? "DABBED AWAY" : timing };
  if (kind === "edgeRuns") return { title: "EDGE!", tone: "white", big: false, sub: result.wrongLine ? "WRONG LINE · 1 RUN" : "1 RUN" };
  return { title: timing || "MISSED!", tone: "white", big: false, sub: "DOT BALL" };
}
