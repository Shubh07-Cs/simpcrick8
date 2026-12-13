// Online rooms ("Same Ball Race") on top of Poki's free peer-to-peer Netlib.
// No server of our own: the room's shared state (settings, round, seed) lives in the lobby's customData,
// which Netlib's signaling keeps for us, and the leader (host) is re-elected automatically if they leave.
// Scores, names and emotes travel directly between players' browsers.
import { store } from "./storage";
import { safeName, randomName } from "./names";

const GAME_ID = "5c8b0e1a-3d1e-4f0a-9c8e-51c0dec8a0b7"; // our own id for Netlib's lobby namespace
const MAX_PLAYERS = 8;
const EMOTES = ["🔥", "👏", "😂", "😱", "GG", "Lucky!", "Too easy", "Nooo!"];
export { EMOTES };

// ?localnet links browser tabs for testing (dev / test builds only)
const isLocal = () => import.meta.env.MODE !== "production" && typeof location !== "undefined" && /[?&]localnet\b/.test(location.search);

// one key per browser tab (survives a reload, so a player who refreshes gets their score back)
const keyOf = () => {
  try {
    let k = sessionStorage.getItem("sc8_player_key");
    if (!k) {
      k = Math.random().toString(36).slice(2, 12);
      sessionStorage.setItem("sc8_player_key", k);
    }
    return k;
  } catch {
    return Math.random().toString(36).slice(2, 12);
  }
};

const initialMe = () => {
  const saved = store.get().settings;
  return { key: keyOf(), name: safeName(saved.onlineName || randomName()), team: saved.team, ready: false };
};

let net = null;
let state = {
  status: "idle", // idle | connecting | menu | busy | room | error
  error: null,
  code: null,
  myId: null,
  leaderId: null,
  me: initialMe(),
  players: {}, // peerId -> {key, name, team, ready}
  room: null, // {phase: lobby|playing|results, round, seed, overs, difficulty, keys}
  scores: {}, // key -> {round, name, runs, wkts, balls, sixes, done, left}
  emotes: [], // {id, key, e, at}
  playedRound: 0, // last round I started
  rewarded: 0, // last round I got rewards for
  lastRoom: (() => {
    try {
      return sessionStorage.getItem("sc8_last_room");
    } catch {
      return null;
    }
  })(),
  lastAward: null,
};
const listeners = new Set();
const set = (patch) => {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn(state));
};

export const online = {
  get: () => state,
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  isHost: () => state.myId && state.leaderId === state.myId,
  local: isLocal,

  async connect() {
    if (net && state.status !== "error") return;
    set({ status: "connecting", error: null });
    try {
      if (import.meta.env.MODE !== "production" && isLocal()) {
        const { LocalNetwork } = await import("./netlocal");
        net = new LocalNetwork();
      } else {
        const { Network } = await import("@poki/netlib");
        net = new Network(GAME_ID);
      }
    } catch {
      return set({ status: "error", error: "Couldn't load online play. Check your internet and try again." });
    }
    wire(net);
    const timer = setTimeout(() => {
      if (state.status === "connecting") set({ status: "error", error: "Can't reach the online service. Your network (school Wi-Fi?) may be blocking it." });
    }, 12000);
    net.on("ready", () => {
      clearTimeout(timer);
      set({ status: "menu", myId: net.id });
    });
  },

  setProfile(patch) {
    const me = { ...state.me, ...patch };
    if (patch.name != null) store.setSetting("onlineName", patch.name);
    set({ me, players: state.myId ? { ...state.players, [state.myId]: me } : state.players });
    sayHi();
  },

  async createRoom() {
    set({ status: "busy", error: null });
    try {
      await net.create({ maxPlayers: MAX_PLAYERS, public: false, codeFormat: "short", canUpdateBy: "leader", customData: freshRoom() });
    } catch {
      set({ status: "menu", error: "Couldn't create a room. Try again." });
    }
  },
  async joinRoom(code) {
    set({ status: "busy", error: null });
    const typed = String(code).trim();
    // send the code exactly as Poki made it; try CAPITALS first, then small letters
    for (const c of [...new Set([typed.toUpperCase(), typed.toLowerCase(), typed])]) {
      try {
        const info = await net.join(c);
        if (info || net.currentLobby) return;
      } catch {
        /* try the next spelling */
      }
    }
    set({ status: "menu", error: `No room called “${typed.toUpperCase()}”. Check the code, and keep the host's room open.` });
  },
  async quickMatch() {
    set({ status: "busy", error: null });
    try {
      await net.joinOrCreate({ maxPlayers: MAX_PLAYERS, codeFormat: "short", canUpdateBy: "leader", customData: freshRoom(), filter: {} });
    } catch {
      set({ status: "menu", error: "Quick match failed. Try again or create a room." });
    }
  },
  async leave() {
    try {
      await net?.leave();
    } catch {
      /* ignore */
    }
    set({ status: net ? "menu" : "idle", code: null, room: null, players: {}, scores: {}, emotes: [], leaderId: null, me: { ...state.me, ready: false } });
  },

  setReady(ready) {
    online.setProfile({ ready });
  },

  // ---- host controls (only the leader can change lobby data) ----
  hostSettings(patch) {
    if (!online.isHost() || !state.room) return;
    pushRoom({ ...state.room, ...patch });
  },
  start() {
    if (!online.isHost() || !state.room) return;
    const keys = Object.values(state.players).map((p) => p.key);
    pushRoom({ ...state.room, phase: "playing", round: (state.room.round ?? 0) + 1, seed: Math.floor(Math.random() * 1e9), keys });
  },
  rematch() {
    online.start();
  },
  backToLobby() {
    if (!online.isHost() || !state.room) return;
    pushRoom({ ...state.room, phase: "lobby" });
    // everyone un-readies for the next game
  },

  // ---- during a race ----
  markStarted(round) {
    set({ playedRound: round });
  },
  sendScore(side, done = false, extra = {}) {
    const r = state.room;
    if (!r) return;
    const s = { round: r.round, name: state.me.name, team: state.me.team, runs: side.runs, wkts: side.wkts, balls: side.balls, sixes: side.sixes, fours: side.fours, perfects: side.perfects, bestStreak: side.bestStreak, gaps: side.gaps, done, ...extra };
    setScore(state.me.key, s);
    net?.broadcast("reliable", JSON.stringify({ t: "score", key: state.me.key, s }));
    checkResults();
  },
  forfeit() {
    const r = state.room;
    const mine = state.scores[state.me.key];
    if (!r || r.phase !== "playing" || !r.keys?.includes(state.me.key)) return;
    if (mine?.round === r.round && mine.done) return;
    online.sendScore(mine?.round === r.round ? mine : { runs: 0, wkts: 0, balls: 0, sixes: 0 }, true, { left: true });
  },
  emote(e) {
    const now = Date.now();
    if (now - (state._lastEmote ?? 0) < 1200) return; // no spam
    state._lastEmote = now;
    addEmote(state.me.key, e);
    net?.broadcast("reliable", JSON.stringify({ t: "emote", key: state.me.key, e }));
  },
};

/* ---------------- internals ---------------- */

const freshRoom = () => {
  const s = store.get().settings;
  return { phase: "lobby", round: 0, seed: 0, overs: Math.min(s.overs, 2), difficulty: s.difficulty, keys: [] };
};

function pushRoom(room) {
  applyRoom(room);
  net?.setLobbySettings({ customData: room, canUpdateBy: "leader" }).catch?.(() => {});
}

function applyRoom(room) {
  if (!room || typeof room !== "object") return;
  const prev = state.room;
  const patch = { room };
  if (room.phase === "lobby" && prev?.phase !== "lobby") patch.me = { ...state.me, ready: false };
  set(patch);
  if (patch.me) sayHi();
  checkResults();
}

function setScore(key, s) {
  set({ scores: { ...state.scores, [key]: s } });
}

function addEmote(key, e) {
  if (!EMOTES.includes(e)) return;
  const id = Math.random();
  set({ emotes: [...state.emotes.slice(-12), { id, key, e, at: Date.now() }] });
  setTimeout(() => set({ emotes: state.emotes.filter((x) => x.id !== id) }), 2600);
}

function sayHi(to) {
  if (!net?.currentLobby) return;
  const msg = JSON.stringify({ t: "hi", p: state.me });
  if (to) net.send("reliable", to, msg);
  else net.broadcast("reliable", msg);
}

function sendMyScore(to) {
  const mine = state.scores[state.me.key];
  if (mine && net?.currentLobby) net.send("reliable", to, JSON.stringify({ t: "score", key: state.me.key, s: mine }));
}

/** Everyone who started this round and is still here (or finished before leaving) has to be done. */
function checkResults() {
  const r = state.room;
  if (!r || r.phase !== "playing") return;
  const here = new Set(Object.values(state.players).map((p) => p.key));
  const racers = (r.keys ?? []).filter((k) => here.has(k) || state.scores[k]?.round === r.round);
  if (!racers.length) return;
  const allDone = racers.every((k) => {
    const s = state.scores[k];
    return (s && s.round === r.round && s.done) || (!here.has(k) && s?.round === r.round);
  });
  if (!allDone) return;
  giveRewards();
  if (online.isHost()) pushRoom({ ...r, phase: "results" });
}

export function standings() {
  const r = state.room;
  if (!r) return [];
  return Object.entries(state.scores)
    .filter(([, s]) => s.round === r.round)
    .map(([key, s]) => ({ key, ...s, me: key === state.me.key }))
    .sort((a, b) => b.runs - a.runs || a.wkts - b.wkts || a.balls - b.balls || (a.left ? 1 : 0) - (b.left ? 1 : 0));
}

function giveRewards() {
  const r = state.room;
  if (!r || state.rewarded === r.round || !r.keys?.includes(state.me.key)) return;
  const mine = state.scores[state.me.key];
  if (!mine || mine.round !== r.round || mine.left) {
    set({ rewarded: r.round });
    return;
  }
  const rank = standings().findIndex((x) => x.key === state.me.key) + 1;
  const { award } = store.recordMatch({
    mode: "race",
    difficulty: r.difficulty,
    trophy: false,
    my: state.me.name,
    opp: `Room ${state.code?.toUpperCase()}`,
    runs: mine.runs,
    wkts: mine.wkts,
    target: null,
    won: rank === 1 && (r.keys?.length ?? 0) > 1,
    sixes: mine.sixes ?? 0,
    fours: mine.fours ?? 0,
    perfects: mine.perfects ?? 0,
    bestStreak: mine.bestStreak ?? 0,
    gaps: mine.gaps ?? 0,
  });
  set({ rewarded: r.round, lastAward: { round: r.round, rank, award } });
}

function wire(n) {
  n.on("lobby", (code, info) => {
    try {
      sessionStorage.setItem("sc8_last_room", code);
    } catch {
      /* ignore */
    }
    set({
      lastRoom: code,
      status: "room",
      code,
      error: null,
      leaderId: info?.leader ?? n.currentLeader ?? null,
      players: { [n.id]: { ...state.me, ready: false } },
      me: { ...state.me, ready: false },
      scores: {},
      emotes: [],
    });
    applyRoom(info?.customData);
    sayHi();
  });
  n.on("leader", (id) => {
    set({ leaderId: id });
    // new host takes over: make sure the room has settings
    if (id === n.id && !state.room?.phase) pushRoom(freshRoom());
    checkResults();
  });
  n.on("lobbyUpdated", (code, info) => applyRoom(info?.customData));
  n.on("connected", (peer) => {
    sayHi(peer.id);
    sendMyScore(peer.id);
  });
  n.on("reconnected", (peer) => {
    sayHi(peer.id);
    sendMyScore(peer.id);
  });
  n.on("disconnected", (peer) => {
    const p = state.players[peer.id];
    const players = { ...state.players };
    delete players[peer.id];
    set({ players });
    if (p) {
      const s = state.scores[p.key];
      if (s && state.room && s.round === state.room.round && !s.done) setScore(p.key, { ...s, done: true, left: true });
    }
    checkResults();
  });
  n.on("left", () => set({ code: null, room: null }));
  n.on("message", (peer, channel, raw) => {
    let m;
    try {
      m = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw));
    } catch {
      return;
    }
    if (m.t === "hi" && m.p) {
      const p = { key: String(m.p.key).slice(0, 16), name: safeName(m.p.name), team: String(m.p.team ?? "tigers").slice(0, 12), ready: !!m.p.ready };
      set({ players: { ...state.players, [peer.id]: p } });
      checkResults();
    } else if (m.t === "score" && m.s && m.key) {
      const s = m.s;
      setScore(String(m.key).slice(0, 16), {
        round: s.round | 0,
        name: safeName(s.name),
        team: String(s.team ?? "tigers").slice(0, 12),
        runs: Math.max(0, Math.min(999, s.runs | 0)),
        wkts: Math.max(0, Math.min(10, s.wkts | 0)),
        balls: Math.max(0, Math.min(99, s.balls | 0)),
        sixes: s.sixes | 0,
        done: !!s.done,
        left: !!s.left,
      });
      checkResults();
    } else if (m.t === "emote") {
      const p = state.players[peer.id];
      if (p) addEmote(p.key, m.e);
    }
  });
  const fail = () => {
    if (state.status === "connecting") set({ status: "error", error: "Can't reach the online service. Your network may be blocking it." });
  };
  n.on("failed", fail);
  n.on("signalingerror", fail);
  n.on("signalingreconnected", () => {
    sayHi();
  });
}

// test hook: only in dev / test builds, never in the production build
if (import.meta.env.MODE !== "production" && typeof window !== "undefined" && /[?&]debug\b/.test(window.location.search)) window.__online = online;
