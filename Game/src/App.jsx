import { useCallback, useState } from "react";
import { Loading, Menu, TeamSelect, DuelSetup, Stats } from "./screens/Screens";
import MatchScreen from "./screens/MatchScreen";
import { TourSetup, TourHub } from "./screens/Tournament";
import { Shop, Missions } from "./screens/Progress";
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
  const loaded = useCallback(() => setScreen("menu"), []);

  const startQuick = () => {
    const { team, opp: oppId, overs, difficulty } = store.get().settings;
    const me = teamById(team);
    let opp = teamById(oppId);
    if (opp.id === me.id) opp = CLUBS.find((t) => t.id !== me.id);
    const rules = matchRules(difficulty, overs);
    setMatch({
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
    setScreen("match");
  };

  const startDuel = (names) => {
    const { difficulty, overs } = store.get().settings;
    setMatch({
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
    setScreen("match");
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
    setMatch({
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
    setScreen("match");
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
    setMatch({
      key: Date.now(),
      mode: "endless",
      difficulty,
      balls: Infinity,
      wickets: 3,
      opponentName: opp.name,
      opponentId: opp.id,
      innings: [myInnings(me, opp)],
    });
    setScreen("match");
  };

  const startDaily = () => {
    const dc = dailyChallenge();
    const me = teamById(store.get().settings.team);
    let opp = teamById(dc.oppId);
    if (opp.id === me.id) opp = CLUBS.find((t) => t.id !== me.id);
    setMatch({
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
    setScreen("match");
  };

  const startTutorial = () => {
    const me = teamById(store.get().settings.team);
    const opp = CLUBS.find((t) => t.id !== me.id);
    setMatch({
      key: Date.now(),
      mode: "tutorial",
      difficulty: "easy",
      balls: Infinity,
      wickets: Infinity,
      opponentName: opp.name,
      innings: [myInnings(me, opp)],
    });
    setScreen("match");
  };

  const restart = () => {
    const again = { quick: startQuick, endless: startEndless, daily: startDaily, tutorial: startTutorial }[match.mode];
    if (again) again();
    else startDuel(match.names);
  };

  return (
    <div className="app">
      {screen === "loading" && <Loading onDone={loaded} />}
      {screen === "menu" && <Menu go={go} onEndless={startEndless} onDaily={startDaily} onTutorial={startTutorial} />}
      {screen === "shop" && <Shop go={go} />}
      {screen === "missions" && <Missions go={go} onDaily={startDaily} />}
      {screen === "teams" && <TeamSelect go={go} onPlay={startQuick} />}
      {screen === "duel" && <DuelSetup go={go} onPlay={startDuel} />}
      {screen === "stats" && <Stats go={go} />}
      {screen === "tourSetup" && <TourSetup go={go} onStart={newTournament} />}
      {screen === "tour" && <TourHub go={go} onPlay={playTour} onNew={() => setScreen("tourSetup")} />}
      {screen === "match" && match && (
        <MatchScreen
          key={match.key}
          config={match}
          onExit={() => setScreen(match.mode === "tour" ? "tour" : "menu")}
          onRestart={restart}
          onContinue={match.mode === "tutorial" ? () => setScreen("teams") : finishTour}
        />
      )}
    </div>
  );
}
