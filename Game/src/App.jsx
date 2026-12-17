import { useCallback, useEffect, useState } from "react";
import { poki } from "./game/poki";
import { Loading, Menu, TeamSelect, DuelSetup, Stats } from "./screens/Screens";
import MatchScreen from "./screens/MatchScreen";
import { TourSetup, TourHub } from "./screens/Tournament";
import { Shop, Missions } from "./screens/Progress";
import { OnlineScreen } from "./screens/Online";
import { online } from "./game/online";
import { FriendsHub, ChallengeScreen, PartySetup, PartyHub } from "./screens/Friends";
import { newSeed, createParty, nextFixture, applyPartyResult, STAGE_NAME } from "./game/friends";
import { dailyChallenge } from "./game/progression";
import { createTournament, nextMatch, tournamentTarget, applyResult, STAGE_LABEL } from "./game/tournament";
import { teamById, badgeOf, CLUBS, DUEL_COLORS } from "./game/teams";
import { makeTarget, matchRules } from "./game/engine";
import { store } from "./game/storage";

// Simple in-memory screen switching (no URL routes — works inside any game portal iframe)
export default function App() {
  const [screen, setScreen] = useState("loading");
  const [match, setMatch] = useState(null);

  const go = useCallback((s) => setScreen(s), []);
  const loaded = useCallback(() => {
    poki.loadingFinished();
    setScreen("menu");
  }, []);
  const [adOn, setAdOn] = useState(false);
  useEffect(() => poki.onAd(setAdOn), []);

  // Poki: a natural break before each match (Poki decides if an ad really shows).
  // Never before a live online race (others are waiting) or the tutorial.
  const startMatch = (cfg) => {
    setMatch(cfg);
    if (cfg.mode === "race" || cfg.mode === "tutorial") setScreen("match");
    else poki.commercialBreak().then(() => setScreen("match"));
  };

  const startQuick = () => {
    const { team, opp: oppId, overs, difficulty } = store.get().settings;
    const me = teamById(team);
    let opp = teamById(oppId);
    if (opp.id === me.id) opp = CLUBS.find((t) => t.id !== me.id);
    const rules = matchRules(difficulty, overs);
    startMatch({
      key: Date.now(),
      mode: "quick",
      difficulty,
      ...rules,
      opponentName: opp.name,
      opponentId: opp.id,
      innings: [
        {
          name: me.name,
          badge: badgeOf(me),
          colors: { primary: me.primary, secondary: me.secondary },
          bowlerColors: { primary: opp.primary, secondary: opp.secondary },
          target: makeTarget(difficulty, rules.balls),
        },
      ],
    });
  };

  const startDuel = (names) => {
    const { difficulty, overs } = store.get().settings;
    startMatch({
      key: Date.now(),
      mode: "duel",
      difficulty,
      ...matchRules(difficulty, overs),
      names,
      innings: [0, 1].map((i) => ({
        name: names[i],
        badge: `P${i + 1}`,
        colors: DUEL_COLORS[i],
        bowlerColors: DUEL_COLORS[1 - i],
      })),
    });
  };

  const newTournament = () => {
    const { team, overs, difficulty } = store.get().settings;
    store.setTournament(createTournament(team, overs, difficulty));
    setScreen("tour");
  };

  const playTour = () => {
    const t = store.get().tournament;
    const next = nextMatch(t);
    if (!next) return;
    const me = teamById(t.team);
    const opp = teamById(next.opp);
    startMatch({
      key: Date.now(),
      mode: "tour",
      stage: next.stage,
      stageLabel: next.stage === "league" ? next.label : STAGE_LABEL[next.stage],
      difficulty: t.difficulty,
      ...matchRules(t.difficulty, t.overs),
      opponentName: opp.name,
      opponentId: opp.id,
      innings: [
        {
          name: me.name,
          badge: badgeOf(me),
          colors: { primary: me.primary, secondary: me.secondary },
          bowlerColors: { primary: opp.primary, secondary: opp.secondary },
          target: tournamentTarget(t, next.stage),
        },
      ],
    });
  };

  const finishTour = (won, margin) => {
    const t = store.get().tournament;
    if (t) store.setTournament(applyResult(t, won, margin));
    setScreen("tour");
  };

  const myInnings = (me, opp, target = null) => ({
    name: me.name,
    badge: badgeOf(me),
    colors: { primary: me.primary, secondary: me.secondary },
    bowlerColors: { primary: opp.primary, secondary: opp.secondary },
    target,
  });

  const startEndless = () => {
    const { team, opp: oppId, difficulty } = store.get().settings;
    const me = teamById(team);
    let opp = teamById(oppId);
    if (opp.id === me.id) opp = CLUBS.find((t) => t.id !== me.id);
    startMatch({
      key: Date.now(),
      mode: "endless",
      difficulty,
      balls: Infinity,
      wickets: 3,
      opponentName: opp.name,
      opponentId: opp.id,
      innings: [myInnings(me, opp)],
    });
  };

  const startDaily = () => {
    const dc = dailyChallenge();
    const me = teamById(store.get().settings.team);
    let opp = teamById(dc.oppId);
    if (opp.id === me.id) opp = CLUBS.find((t) => t.id !== me.id);
    startMatch({
      key: Date.now(),
      mode: "daily",
      difficulty: dc.difficulty,
      balls: dc.balls,
      wickets: dc.wickets,
      seed: dc.seed,
      opponentName: opp.name,
      opponentId: opp.id,
      innings: [myInnings(me, opp, dc.target)],
    });
  };

  // ---- challenge codes (different devices, no server) ----
  const challengeMatch = (c, mode) => {
    const me = teamById(c.team);
    let opp = teamById(c.opp);
    if (opp.id === me.id) opp = CLUBS.find((t) => t.id !== me.id);
    const rules = matchRules(c.difficulty, c.overs);
    startMatch({
      key: Date.now(),
      mode,
      difficulty: c.difficulty,
      ...rules,
      seed: `ch${c.seed}`,
      challenge: c,
      stageLabel: mode === "chAcc" ? `Beat ${c.runs}` : "Set a challenge",
      opponentName: opp.name,
      opponentId: opp.id,
      innings: [myInnings(me, opp, mode === "chAcc" ? c.runs + 1 : null)],
    });
  };
  const startChallengeSet = () => {
    const { team, opp, overs, difficulty } = store.get().settings;
    challengeMatch({ seed: newSeed(), team, opp, overs, difficulty }, "chSet");
  };
  // the chaser bats as their own team; bowling attack + balls come from the code
  const startChallengeAccept = (c) => challengeMatch({ ...c, team: store.get().settings.team }, "chAcc");

  // ---- party tournament (same device) ----
  const startParty = (players, format) => {
    const { overs, difficulty } = store.get().settings;
    store.setParty(createParty(players, format, overs, difficulty));
    setScreen("partyHub");
  };
  const playParty = () => {
    const p = store.get().party;
    const idx = p ? nextFixture(p) : -1;
    if (idx < 0) return;
    const f = p.fixtures[idx];
    const [A, B] = [p.players[f.a], p.players[f.b]];
    const [ta, tb] = [teamById(A.team), teamById(B.team)];
    startMatch({
      key: Date.now(),
      mode: "party",
      partyIdx: idx,
      difficulty: p.difficulty,
      ...matchRules(p.difficulty, p.overs),
      names: [A.name, B.name],
      stageLabel: `${STAGE_NAME[f.stage]}: ${A.name} v ${B.name}`,
      opponentName: B.name,
      opponentId: tb.id,
      innings: [
        { name: A.name, badge: badgeOf(ta), colors: { primary: ta.primary, secondary: ta.secondary }, bowlerColors: { primary: tb.primary, secondary: tb.secondary } },
        { name: B.name, badge: badgeOf(tb), colors: { primary: tb.primary, secondary: tb.secondary }, bowlerColors: { primary: ta.primary, secondary: ta.secondary } },
      ],
    });
  };
  const finishParty = (_won, _margin, res) => {
    const p = store.get().party;
    if (p && res && match?.partyIdx != null) store.setParty(applyPartyResult(p, match.partyIdx, res));
    setScreen("partyHub");
  };

  // ---- online race: everyone bats the same seeded balls ----
  const startRace = (room) => {
    online.markStarted(room.round);
    const me = teamById(online.get().me.team);
    const opp = CLUBS.find((t) => t.id !== me.id && t.id === "kings") ?? CLUBS.find((t) => t.id !== me.id);
    startMatch({
      key: Date.now(),
      mode: "race",
      difficulty: room.difficulty,
      ...matchRules(room.difficulty, room.overs),
      seed: `race-${online.get().code}-${room.round}-${room.seed}`,
      stageLabel: `Race · round ${room.round}`,
      opponentName: opp.name,
      opponentId: "kings", // same bowling attack for everyone
      innings: [myInnings(me, opp)],
    });
  };

  const startTutorial = () => {
    const me = teamById(store.get().settings.team);
    const opp = CLUBS.find((t) => t.id !== me.id);
    startMatch({
      key: Date.now(),
      mode: "tutorial",
      difficulty: "easy",
      balls: Infinity,
      wickets: Infinity,
      opponentName: opp.name,
      innings: [myInnings(me, opp)],
    });
  };

  const restart = () => {
    const again = {
      quick: startQuick,
      endless: startEndless,
      daily: startDaily,
      tutorial: startTutorial,
      chSet: startChallengeSet,
      chAcc: () => challengeMatch(match.challenge, "chAcc"),
    }[match.mode];
    if (again) again();
    else startDuel(match.names);
  };

  return (
    <div className="app">
      {adOn && <div className="ad-block" aria-hidden="true" />}
      {screen === "loading" && <Loading onDone={loaded} />}
      {screen === "menu" && <Menu go={go} onEndless={startEndless} onDaily={startDaily} onTutorial={startTutorial} />}
      {screen === "shop" && <Shop go={go} />}
      {screen === "missions" && <Missions go={go} onDaily={startDaily} />}
      {screen === "teams" && <TeamSelect go={go} onPlay={startQuick} />}
      {screen === "duel" && <DuelSetup go={go} onPlay={startDuel} />}
      {screen === "stats" && <Stats go={go} />}
      {screen === "friends" && <FriendsHub go={go} />}
      {screen === "online" && <OnlineScreen go={go} onRace={startRace} />}
      {screen === "challenge" && <ChallengeScreen go={go} onSet={startChallengeSet} onAccept={startChallengeAccept} />}
      {screen === "partySetup" && <PartySetup go={go} onStart={startParty} />}
      {screen === "partyHub" && <PartyHub go={go} onPlay={playParty} onNew={() => (store.setParty(null), setScreen("partySetup"))} />}
      {screen === "tourSetup" && <TourSetup go={go} onStart={newTournament} />}
      {screen === "tour" && <TourHub go={go} onPlay={playTour} onNew={() => setScreen("tourSetup")} />}
      {screen === "match" && match && (
        <MatchScreen
          key={match.key}
          config={match}
          onExit={() => {
            if (match.mode === "race") online.forfeit();
            setScreen({ tour: "tour", party: "partyHub", race: "online" }[match.mode] ?? "menu");
          }}
          onRestart={restart}
          onContinue={match.mode === "tutorial" ? () => setScreen("teams") : match.mode === "party" ? finishParty : match.mode === "race" ? () => setScreen("online") : finishTour}
        />
      )}
    </div>
  );
}
