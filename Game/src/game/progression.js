// Coins, XP levels, missions, Daily Challenge and Endless records.
import { seededRng, makeTarget } from "./engine";
import { ALL_TEAMS } from "./teams";

export const defaultProfile = () => ({
  coins: 0,
  xp: 0,
  owned: { bats: ["classic"], balls: ["red"], trails: ["classic"], fx: ["confetti"], kits: ["team"], themes: ["night"] },
  equipped: { bat: "classic", ball: "red", trail: "classic", fx: "confetti", kit: "team", theme: "night" },
  missions: [],
  daily: { lastWin: null, streak: 0 },
  endlessBest: 0,
});

// ---------- levels ----------
export function levelInfo(xp) {
  let level = 1;
  let need = 100;
  let left = xp;
  while (left >= need) {
    left -= need;
    level++;
    need = 100 + (level - 1) * 50;
  }
  return { level, into: left, need };
}

// ---------- missions ----------
const MISSIONS = [
  { type: "sixesMatch", ns: [2, 3, 4], text: (n) => `Hit ${n} sixes in one match`, reward: (n) => 30 + n * 20 },
  { type: "foursMatch", ns: [2, 3], text: (n) => `Hit ${n} fours in one match`, reward: (n) => 30 + n * 15 },
  { type: "runsMatch", ns: [20, 30, 40], text: (n) => `Score ${n}+ runs in a match`, reward: (n) => n * 2 },
  { type: "streak", ns: [2, 3, 4], text: (n) => `Hit ${n} perfect shots in a row`, reward: (n) => 30 + n * 20 },
  { type: "gaps", ns: [2, 3], text: (n) => `Hit ${n} boundaries into the gaps`, reward: (n) => 40 + n * 15 },
  { type: "winMedium", ns: [1], text: () => "Win a match on Medium or Hard", reward: () => 70 },
  { type: "winHard", ns: [1], text: () => "Win a match on Hard", reward: () => 130 },
  { type: "playTotal", ns: [3, 5], text: (n) => `Play ${n} matches`, reward: (n) => n * 15, total: true },
  { type: "sixesTotal", ns: [10, 20], text: (n) => `Hit ${n} sixes in total`, reward: (n) => n * 6, total: true },
  { type: "endless", ns: [30, 50], text: (n) => `Score ${n} in Endless mode`, reward: (n) => n * 2 },
  { type: "tourWin", ns: [1], text: () => "Win a tournament match", reward: () => 60 },
];

function newMission(existing) {
  const used = new Set(existing.map((m) => m.type));
  const pool = MISSIONS.filter((m) => !used.has(m.type));
  const def = pool[Math.floor(Math.random() * pool.length)];
  const n = def.ns[Math.floor(Math.random() * def.ns.length)];
  return {
    id: `${def.type}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
    type: def.type,
    n,
    progress: 0,
    reward: def.reward(n),
    text: def.text(n),
    total: !!def.total,
  };
}

export function fillMissions(missions) {
  const list = [...missions];
  while (list.length < 3) list.push(newMission(list));
  return list;
}

/** How far a match moves a mission (value compared with mission.n). */
function missionValue(type, m) {
  switch (type) {
    case "sixesMatch":
      return m.sixes;
    case "foursMatch":
      return m.fours;
    case "runsMatch":
      return m.mode === "duel" ? 0 : m.runs;
    case "streak":
      return m.bestStreak;
    case "gaps":
      return m.gaps;
    case "winMedium":
      return m.won && m.mode !== "duel" && m.difficulty !== "easy" ? 1 : 0;
    case "winHard":
      return m.won && m.mode !== "duel" && m.difficulty === "hard" ? 1 : 0;
    case "playTotal":
      return 1;
    case "sixesTotal":
      return m.sixes;
    case "endless":
      return m.mode === "endless" ? m.runs : 0;
    case "tourWin":
      return m.mode === "tour" && m.won ? 1 : 0;
    default:
      return 0;
  }
}

// ---------- daily challenge ----------
export const todayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const yesterdayKey = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return todayKey(d);
};

/** Same match for every player on the same day. */
export function dailyChallenge(key = todayKey()) {
  const rng = seededRng(`sc8-${key}`);
  const overs = 2;
  const balls = overs * 6;
  const difficulty = "medium";
  const target = makeTarget(difficulty, balls, rng) + 2;
  const teams = [...ALL_TEAMS];
  const opp = teams[Math.floor(rng() * teams.length)];
  return { key, overs, balls, wickets: 3, difficulty, target, oppId: opp.id, seed: `sc8-balls-${key}` };
}

export const dailyReward = (streak) => 100 + 20 * Math.min(streak, 7);

// ---------- rewards ----------
/**
 * Apply one finished match to the profile.
 * m = { mode, won, runs, sixes, fours, perfects, bestStreak, gaps, difficulty, trophy, daily }
 */
export function awardMatch(profile, m) {
  const p = { ...profile, daily: { ...profile.daily } };
  const lines = [];
  const mult = { easy: 1, medium: 1.5, hard: 2 }[m.difficulty] ?? 1;

  let coins = Math.round(m.runs / 2) + m.sixes;
  if (m.mode !== "duel" && m.won) {
    const bonus = Math.round(25 * mult);
    coins += bonus;
    lines.push({ label: "Win bonus", coins: bonus });
  }
  if (m.trophy) {
    coins += 150;
    lines.push({ label: "Tournament trophy", coins: 150 });
  }
  let newBest = false;
  if (m.mode === "endless" && m.runs > (p.endlessBest ?? 0)) {
    newBest = p.endlessBest > 0;
    p.endlessBest = m.runs;
    if (newBest) {
      coins += 50;
      lines.push({ label: "New Endless high score", coins: 50 });
    }
  }
  if (m.mode === "daily" && m.won && p.daily.lastWin !== todayKey()) {
    p.daily.streak = p.daily.lastWin === yesterdayKey() ? p.daily.streak + 1 : 1;
    p.daily.lastWin = todayKey();
    const r = dailyReward(p.daily.streak);
    coins += r;
    lines.push({ label: `Daily Challenge (day ${p.daily.streak} streak)`, coins: r });
  }

  // missions
  const done = [];
  const missions = fillMissions(p.missions ?? []).map((ms) => {
    const v = missionValue(ms.type, m);
    const progress = ms.total ? ms.progress + v : Math.max(ms.progress, v);
    return { ...ms, progress: Math.min(ms.n, progress) };
  });
  const keep = [];
  for (const ms of missions) {
    if (ms.progress >= ms.n) {
      done.push(ms);
      coins += ms.reward;
      lines.push({ label: `Mission: ${ms.text}`, coins: ms.reward });
    } else keep.push(ms);
  }
  p.missions = fillMissions(keep);

  const xpGain = m.runs + (m.won ? 20 : 5) + done.length * 10;
  const before = levelInfo(p.xp).level;
  p.xp += xpGain;
  const after = levelInfo(p.xp).level;
  let levelBonus = 0;
  for (let l = before + 1; l <= after; l++) levelBonus += 50 + l * 10;
  if (levelBonus) {
    coins += levelBonus;
    lines.push({ label: `Level up! Level ${after}`, coins: levelBonus });
  }
  p.coins += coins;
  return { profile: p, coins, xp: xpGain, levelUp: after > before ? after : null, missionsDone: done, lines, newBest };
}
