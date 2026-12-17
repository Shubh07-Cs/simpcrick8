// Play-with-friends logic that needs NO server:
//  - Challenge codes: the code itself carries the seed + score, so a friend on another device faces the same balls.
//  - Party tournament: 3–4 players on one device, league or knockout, then a final.
import { ALL_TEAMS } from "./teams";

/* ---------------- challenge codes ---------------- */

const ALPHA = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford base32 (no I, L, O, U)
const DIFFS = ["easy", "medium", "hard"];
const LEN = 11; // 55 bits

const teamIdx = (id) => Math.max(0, ALL_TEAMS.findIndex((t) => t.id === id));
const check = (n) => {
  let c = 0n;
  let x = n;
  while (x > 0n) {
    c = (c * 31n + (x & 63n)) % 64n;
    x >>= 6n;
  }
  return c;
};

export const newSeed = () => Math.floor(Math.random() * 0xffffff);

/** {seed, difficulty, overs, runs, wkts, team, opp} -> "ABCD-EFGH-JKM" */
export function encodeChallenge(c) {
  let n = BigInt(c.seed & 0xffffff);
  n = (n << 2n) | BigInt(Math.max(0, DIFFS.indexOf(c.difficulty)));
  n = (n << 2n) | BigInt(Math.min(3, Math.max(1, c.overs)) - 1);
  n = (n << 8n) | BigInt(Math.min(255, Math.max(0, c.runs)));
  n = (n << 3n) | BigInt(Math.min(7, Math.max(0, c.wkts)));
  n = (n << 5n) | BigInt(teamIdx(c.team));
  n = (n << 5n) | BigInt(teamIdx(c.opp));
  n = (n << 6n) | check(n);
  let s = "";
  for (let i = 0; i < LEN; i++) {
    s = ALPHA[Number(n & 31n)] + s;
    n >>= 5n;
  }
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

/** Returns the challenge, or null if the code is mistyped. Forgiving about case, spaces, O/0 and I/L/1. */
export function decodeChallenge(code) {
  const raw = String(code)
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1")
    .replace(/^SC8/, "");
  if (raw.length !== LEN) return null;
  let n = 0n;
  for (const ch of raw) {
    const v = ALPHA.indexOf(ch);
    if (v < 0) return null;
    n = (n << 5n) | BigInt(v);
  }
  const sum = n & 63n;
  n >>= 6n;
  if (check(n) !== sum) return null;
  const take = (bits) => {
    const v = Number(n & ((1n << BigInt(bits)) - 1n));
    n >>= BigInt(bits);
    return v;
  };
  const opp = take(5);
  const team = take(5);
  const wkts = take(3);
  const runs = take(8);
  const overs = take(2) + 1;
  const diff = take(2);
  const seed = take(24);
  if (!DIFFS[diff] || overs > 3 || !ALL_TEAMS[team] || !ALL_TEAMS[opp]) return null;
  return { seed, difficulty: DIFFS[diff], overs, runs, wkts, team: ALL_TEAMS[team].id, opp: ALL_TEAMS[opp].id };
}

/* ---------------- party tournament (same device) ---------------- */

const shuffle = (a) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};

const LEAGUE_ORDER = {
  3: [
    [0, 1],
    [2, 0],
    [1, 2],
  ],
  4: [
    [0, 1],
    [2, 3],
    [3, 0],
    [1, 2],
    [0, 2],
    [3, 1],
  ],
};

/** players: [{name, team}] (3 or 4). format: "league" | "knockout" (knockout needs 4). */
export function createParty(players, format, overs, difficulty) {
  const n = players.length;
  const fmt = n === 4 ? format : "league";
  let fixtures;
  if (fmt === "league") fixtures = LEAGUE_ORDER[n].map(([a, b]) => ({ a, b, stage: "league" }));
  else {
    const o = shuffle([0, 1, 2, 3]);
    fixtures = [
      { a: o[0], b: o[1], stage: "semi" },
      { a: o[2], b: o[3], stage: "semi" },
    ];
  }
  return { players, format: fmt, overs, difficulty, fixtures, champion: null, createdAt: Date.now() };
}

export const nextFixture = (p) => p.fixtures.findIndex((f) => !f.res);

export function partyTable(p) {
  const rows = p.players.map((pl, i) => ({ i, ...pl, P: 0, W: 0, L: 0, T: 0, pts: 0, rf: 0, ra: 0 }));
  for (const f of p.fixtures) {
    if (!f.res) continue;
    const pts = f.stage === "league"; // points only from league games; W/L count everything
    const A = rows[f.a];
    const B = rows[f.b];
    A.P++;
    B.P++;
    A.rf += f.res.a;
    A.ra += f.res.b;
    B.rf += f.res.b;
    B.ra += f.res.a;
    if (f.res.winner == null) {
      A.T++;
      B.T++;
      if (pts) {
        A.pts += 1;
        B.pts += 1;
      }
    } else {
      const [w, l] = f.res.winner === f.a ? [A, B] : [B, A];
      w.W++;
      if (pts) w.pts += 2;
      l.L++;
    }
  }
  return rows.sort((x, y) => y.pts - x.pts || y.W - x.W || y.rf - y.ra - (x.rf - x.ra) || y.rf - x.rf || x.i - y.i);
}

/** res: {a, b, aW, bW} = runs and wickets of the side batting first (a) and second (b). */
export function applyPartyResult(p, idx, res) {
  const f = p.fixtures[idx];
  const knockout = f.stage !== "league";
  let winner = null;
  let how = "";
  if (res.a !== res.b) winner = res.a > res.b ? f.a : f.b;
  else if (knockout) {
    // a knockout game needs a winner: fewer wickets lost, then a coin toss
    if (res.aW !== res.bW) {
      winner = res.aW < res.bW ? f.a : f.b;
      how = "Tie, won on fewer wickets";
    } else {
      winner = Math.random() < 0.5 ? f.a : f.b;
      how = "Tie, won the coin toss";
    }
  } else how = "Tie: 1 point each";
  const fixtures = p.fixtures.map((x, i) => (i === idx ? { ...x, res: { ...res, winner, how } } : x));
  let next = { ...p, fixtures };

  if (f.stage === "final") return { ...next, champion: winner };
  const pending = fixtures.some((x) => !x.res);
  if (!pending) {
    // all league / semi games done: set up the final
    let a;
    let b;
    if (next.format === "league") [a, b] = partyTable(next).map((r) => r.i);
    else [a, b] = fixtures.filter((x) => x.stage === "semi").map((x) => x.res.winner);
    next = { ...next, fixtures: [...fixtures, { a, b, stage: "final" }] };
  }
  return next;
}

export const STAGE_NAME = { league: "League", semi: "Semi-final", final: "Final" };
