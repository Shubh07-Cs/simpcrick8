// Everything is saved in the player's browser (no server, no login) — Poki friendly.
import { defaultProfile, fillMissions, awardMatch } from "./progression";

const KEY = "simpcrick8_v2";

const defaults = () => ({
  settings: { sound: true, music: true, hints: true, timingRing: true, tutorialDone: false, team: "tigers", opp: "kings", overs: 2, difficulty: "medium" },
  stats: {
    matches: 0,
    wins: 0,
    best: 0,
    sixes: 0,
    fours: 0,
    perfects: 0,
    bestStreak: 0,
    trophies: 0,
  },
  history: [],
  tournament: null,
  party: null,
  profile: { ...defaultProfile(), missions: fillMissions([]) },
});

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const data = JSON.parse(raw);
    const d = defaults();
    return {
      settings: { ...d.settings, ...data.settings },
      stats: { ...d.stats, ...data.stats },
      history: Array.isArray(data.history) ? data.history : [],
      tournament: data.tournament ?? null,
      party: data.party ?? null,
      profile: {
        ...d.profile,
        ...data.profile,
        owned: { ...d.profile.owned, ...data.profile?.owned },
        equipped: { ...d.profile.equipped, ...data.profile?.equipped },
        daily: { ...d.profile.daily, ...data.profile?.daily },
        missions: fillMissions(data.profile?.missions ?? []),
      },
    };
  } catch {
    return defaults();
  }
}

let cache = read();
const listeners = new Set();

function write() {
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* storage can be blocked (private mode / iframe) — game still works */
  }
  listeners.forEach((fn) => fn(cache));
}

export const store = {
  get: () => cache,
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  setSetting(key, value) {
    cache = { ...cache, settings: { ...cache.settings, [key]: value } };
    write();
  },
  recordMatch(m) {
    const s = { ...cache.stats };
    s.matches += 1;
    if (m.won) s.wins += 1;
    s.best = Math.max(s.best, m.runs);
    s.sixes += m.sixes;
    s.fours += m.fours;
    s.perfects += m.perfects;
    s.bestStreak = Math.max(s.bestStreak, m.bestStreak);
    if (m.trophy) s.trophies += 1;
    const entry = {
      mode: m.mode,
      my: m.my,
      opp: m.opp,
      runs: m.runs,
      wkts: m.wkts,
      target: m.target,
      won: m.won,
      at: Date.now(),
    };
    const isNewBest = m.runs > cache.stats.best;
    const award = awardMatch(cache.profile, m);
    cache = { ...cache, stats: s, history: [entry, ...cache.history].slice(0, 5), profile: award.profile };
    write();
    return { isNewBest, award };
  },
  setProfile(profile) {
    cache = { ...cache, profile };
    write();
  },
  buy(kind, id, price) {
    const p = cache.profile;
    if (p.owned[kind].includes(id) || p.coins < price) return false;
    cache = {
      ...cache,
      profile: { ...p, coins: p.coins - price, owned: { ...p.owned, [kind]: [...p.owned[kind], id] } },
    };
    write();
    return true;
  },
  equip(slot, id) {
    const p = cache.profile;
    cache = { ...cache, profile: { ...p, equipped: { ...p.equipped, [slot]: id } } };
    write();
  },
  setParty(p) {
    cache = { ...cache, party: p };
    write();
  },
  setTournament(t) {
    cache = { ...cache, tournament: t };
    write();
  },
  reset() {
    const settings = cache.settings;
    cache = { ...defaults(), settings };
    write();
  },
};
