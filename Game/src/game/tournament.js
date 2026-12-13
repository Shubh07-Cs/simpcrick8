// Tournament: group of 4 (3 league games) → top 2 go to the semi-final → final.
import { CLUBS, COUNTRIES, teamById } from "./teams";
import { makeTarget, matchRules } from "./engine";

const shuffle = (a) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};

export const STAGES = ["league", "semi", "final"];
export const STAGE_LABEL = { league: "League", semi: "Semi-final", final: "Final" };

export function createTournament(teamId, overs, difficulty) {
  const me = teamById(teamId);
  const pool = shuffle((me.country ? COUNTRIES : CLUBS).filter((t) => t.id !== me.id)).map((t) => t.id);
  const [a, b, c, semiOpp, finalOpp] = pool;
  // round i: you vs group[i], plus one simulated game between the other two
  const others = [
    [b, c],
    [a, c],
    [a, b],
  ];
  const ai = others.map(([x, y]) => {
    const xWins = Math.random() < 0.5;
    return { winner: xWins ? x : y, loser: xWins ? y : x, margin: 0.2 + Math.random() * 0.8 };
  });
  return {
    team: me.id,
    overs,
    difficulty,
    group: [me.id, a, b, c],
    league: [a, b, c],
    ai,
    played: [], // your results: { opp, won, margin }
    semiOpp,
    finalOpp,
    stage: "league", // league | semi | final | champion | out
    round: 0,
  };
}

/** The match you play next (or null when the tournament is over). */
export function nextMatch(t) {
  if (t.stage === "league") return { opp: t.league[t.round], stage: "league", label: `League match ${t.round + 1} of 3` };
  if (t.stage === "semi") return { opp: t.semiOpp, stage: "semi", label: "Semi-final" };
  if (t.stage === "final") return { opp: t.finalOpp, stage: "final", label: "Final" };
  return null;
}

/** Targets get a little tougher in the knockouts. */
export function tournamentTarget(t, stage) {
  const { balls } = matchRules(t.difficulty, t.overs);
  const bump = stage === "final" ? 1.12 : stage === "semi" ? 1.06 : 1;
  return Math.round(makeTarget(t.difficulty, balls) * bump);
}

export function standings(t) {
  const rows = Object.fromEntries(t.group.map((id) => [id, { id, p: 0, w: 0, l: 0, pts: 0, net: 0 }]));
  t.played.forEach((r, i) => {
    if (i >= 3) return;
    const me = rows[t.team];
    const opp = rows[r.opp];
    me.p++;
    opp.p++;
    const winner = r.won ? me : opp;
    const loser = r.won ? opp : me;
    winner.w++;
    winner.pts += 2;
    winner.net += r.margin;
    loser.l++;
    loser.net -= r.margin;
  });
  // simulated games are revealed as you play each round
  t.ai.slice(0, Math.min(t.played.length, 3)).forEach((g) => {
    const w = rows[g.winner];
    const l = rows[g.loser];
    w.p++;
    l.p++;
    w.w++;
    w.pts += 2;
    w.net += g.margin;
    l.l++;
    l.net -= g.margin;
  });
  return Object.values(rows).sort((x, y) => y.pts - x.pts || y.net - x.net);
}

/** Record your result. margin: positive number, bigger = more convincing. */
export function applyResult(t, won, margin) {
  const n = { ...t, played: [...t.played, { opp: nextMatch(t).opp, won, margin }] };
  if (t.stage === "league") {
    n.round = t.round + 1;
    if (n.round >= 3) {
      const top2 = standings(n)
        .slice(0, 2)
        .map((r) => r.id);
      n.stage = top2.includes(t.team) ? "semi" : "out";
    }
  } else if (t.stage === "semi") {
    n.stage = won ? "final" : "out";
  } else if (t.stage === "final") {
    n.stage = won ? "champion" : "out";
  }
  return n;
}
