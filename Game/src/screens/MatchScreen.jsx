import { useCallback, useEffect, useRef, useState } from "react";
import PitchView from "../components/PitchView";
import Icon from "../components/Icon";
import { encodeChallenge } from "../game/friends";
import { online } from "../game/online";
import { poki } from "../game/poki";
import { RaceBoard } from "./Online";
import { DIFFICULTY, createDelivery, calloutFor, commentary, seededRng, ZONES, randomField, captainField, attackFor, bowlerForOver } from "../game/engine";
import { levelInfo } from "../game/progression";
import { sfx, music } from "../game/audio";
import { store } from "../game/storage";
import { useStore } from "../useStore";

/**
 * Plays one or two innings.
 * config = {
 *   mode: "quick" | "duel",
 *   difficulty,
 *   innings: [{ name, short, badge, colors, bowlerColors, target? }],
 *   opponentName?
 * }
 */
export default function MatchScreen({ config, onExit, onRestart, onContinue }) {
  const { settings, profile } = useStore();
  const rng = useRef(config.seed != null ? seededRng(config.seed) : Math.random);
  const endless = config.mode === "endless";
  const twoPlayer = config.innings.length > 1; // duel or party game: two people bat in turn
  const pitch = useRef(null);
  const timers = useRef([]);

  const fresh = () => ({ runs: 0, wkts: 0, balls: 0, log: [], fours: 0, sixes: 0, perfects: 0, streak: 0, bestStreak: 0, gaps: 0, combo: 0 });
  const [field, setField] = useState({});
  const [bowlerType, setBowlerType] = useState(null);
  const [bowlerStyle, setBowlerStyle] = useState(null);
  const fieldRef = useRef({});
  const history = useRef([]);
  const bowlerStart = useRef(rng.current() < 0.5 ? 0 : 1);
  const attack = useRef(attackFor(config.opponentId)); // this opponent's bowling styles
  const [timing, setTiming] = useState(null);
  const [inn, setInn] = useState(0);
  const [sides, setSides] = useState([fresh(), fresh()]);
  const [target, setTarget] = useState(config.innings[0].target ?? null);
  const [power, setPower] = useState(0);
  const [superNext, setSuperNext] = useState(false);
  const [callout, setCallout] = useState(
    config.stageLabel
      ? { id: 0, title: config.stageLabel.toUpperCase(), tone: "gold", big: false, sub: `vs ${config.opponentName} · ${attack.current.pace.name} & ${attack.current.spin.name}` }
      : config.mode === "daily"
        ? { id: 0, title: "DAILY CHALLENGE", tone: "gold", big: false, sub: `Chase ${config.innings[0].target} · same for everyone today` }
        : endless
          ? { id: 0, title: "ENDLESS", tone: "gold", big: false, sub: "Bat until you're out · balls get faster" }
          : { id: 0, title: "GET READY!", tone: "white", big: false, sub: "Read the ball · pick your shot" },
  );
  const [line, setLine] = useState("Watch the bowler run in…");
  const [status, setStatus] = useState("playing"); // playing | break | over
  const tutorial = config.mode === "tutorial";
  const [step, setStep] = useState(0);
  const [tutorNote, setTutorNote] = useState(null);
  const [loftMode, setLoftMode] = useState(false);
  const [paused, setPaused] = useState(false);
  const [result, setResult] = useState(null);

  const live = useRef({});
  live.current = { inn, sides, target, power, superNext, status, paused, step };

  const side = sides[inn];
  const ballsLeft = config.balls - side.balls;
  const chasing = target != null && (!twoPlayer || inn === 1);
  const need = chasing ? Math.max(0, target - side.runs) : null;
  const pressure = chasing && status === "playing" && need > 0 && ballsLeft > 0 && ballsLeft <= 3 && need / ballsLeft >= 2.5;

  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms));
  const race = config.mode === "race";
  // extra wicket from a rewarded ad (single-player modes, once per match)
  const [extraW, setExtraW] = useState(0);
  const extraRef = useRef(0);
  const maxW = config.wickets + extraW;
  const canRevive = ["quick", "tour", "endless"].includes(config.mode) && poki.hasAds();
  // Poki: tell the SDK when real gameplay is happening
  useEffect(() => {
    if (status === "playing" && !paused) poki.gameplayStart();
    else poki.gameplayStop();
  }, [status, paused]);
  useEffect(() => () => poki.gameplayStop(), []);
  // online race: tell the room my score after every ball
  useEffect(() => {
    if (race && status === "playing") online.sendScore(sides[0], false);
  }, [race, sides, status]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const bowlNext = useCallback(() => {
    const L = live.current;
    if (L.status !== "playing") return;
    if (tutorial) {
      const d = createDelivery("easy", { bowler: "pace", type: "good", rng: rng.current });
      d.field = {};
      setField({});
      pitch.current?.bowl(d);
      return;
    }
    const bowled = L.sides[L.inn].balls;
    const over = Math.floor(bowled / 6);
    const speed = endless ? Math.max(0.55, Math.pow(0.95, over)) : 1;
    const bowler = (over + bowlerStart.current) % 2 === 0 ? "pace" : "spin";
    const style = bowlerForOver(attack.current, bowler, over, config.balls / 6);
    // new over: new bowler, captain sets the field
    if (bowled % 6 === 0) {
      let msg = null;
      if (bowled === 0) fieldRef.current = randomField(config.difficulty, rng.current, style.fieldBias);
      else {
        const cap = captainField(config.difficulty, history.current.slice(-12), rng.current, style.fieldBias);
        fieldRef.current = cap.field;
        msg = cap.msg;
      }
      setField(fieldRef.current);
      setBowlerType(bowler);
      setBowlerStyle(style);
      if (bowled > 0) {
        setLine(`Over ${over + 1}: ${style.name} on.${msg ? ` ${msg}!` : ""}`);
        // bowling change: say who's coming on before the first ball
        setCallout((p) => ({ id: p.id + 1, title: `${style.icon} ${style.name.toUpperCase()}`, tone: "white", big: false, sub: style.blurb }));
      } else setLine(`${style.icon} ${style.name} opens the bowling.`);
    }
    // seeded games (daily, challenge codes): ball N is always the same ball, whatever the player did before
    const ballRng = config.seed != null ? seededRng(`${config.seed}:${L.inn}:${bowled}`) : rng.current;
    const d = createDelivery(config.difficulty, { bowler, mix: style.mix, superBall: L.superNext, rng: ballRng, speed: speed * style.speedMult });
    d.field = fieldRef.current;
    pitch.current?.bowl(d);
  }, [config.difficulty, config.balls, config.seed, endless, tutorial]);

  // first ball
  useEffect(() => {
    later(bowlNext, 1100);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // background music while playing
  const musicOn = settings.sound && settings.music !== false;
  useEffect(() => {
    if (musicOn && status === "playing" && !paused) music.start();
    else music.stop();
    return () => music.stop();
  }, [musicOn, status, paused]);

  // Space, P or Esc pause / resume (only while batting, not on result or break screens)
  useEffect(() => {
    const onKey = (e) => {
      if (!["Space", "KeyP", "Escape"].includes(e.code) || e.repeat) return;
      if (e.target instanceof HTMLInputElement) return;
      const st = live.current.status;
      if (st !== "playing") return;
      e.preventDefault();
      sfx.click();
      setPaused((p) => !p);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // auto-pause when tab hidden
  useEffect(() => {
    const onVis = () => document.hidden && setPaused(true);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const onRelease = () => {
    if (pressure) sfx.heartbeat();
  };

  const onResolve = (res, judged, d) => {
    const L = live.current;
    if (tutorial) {
      const cur = TUTORIAL[L.step];
      if (cur.pass(res, d)) {
        sfx.power();
        setTutorNote({ ok: true, text: "Nice! ✓" });
        if (L.step === TUTORIAL.length - 1) {
          store.setSetting("tutorialDone", true);
          setStatus("over");
          setResult({ tutorial: true });
        } else {
          setStep(L.step + 1);
          later(() => setTutorNote(null), 900);
        }
      } else setTutorNote({ ok: false, text: cur.fail(res, d, judged) });
    }
    history.current.push({ aim: res.aim, shot: res.shot, runs: res.runs });
    const usedSuper = L.superNext;
    const c = calloutFor(res, judged, usedSuper);
    const boundary = res.kind === "six" || res.kind === "four";
    const combo = boundary ? L.sides[L.inn].combo + 1 : 0;
    if (combo >= 2) {
      c.sub = combo >= 3 ? `🔥 ON FIRE x${combo}` : `COMBO x${combo}`;
      if (combo >= 3) sfx.power();
    }
    // spread the screen updates over a few frames so the hit itself stays smooth
    setCallout((p) => ({ ...c, id: p.id + 1 }));
    later(() => {
      if (judged) setTiming({ id: Date.now(), diff: judged.diff / (judged.mult ?? 1), grade: judged.grade, why: timingWhy(res, judged) });
      setLine(commentary(res, d));
    }, 140);

    requestAnimationFrame(() => setSides((prev) => {
      const next = [...prev];
      const s = { ...next[L.inn] };
      s.runs += res.runs;
      s.balls += 1;
      if (res.out) s.wkts += 1;
      s.log = [...s.log, res.out ? "W" : res.runs === 0 ? "•" : String(res.runs)];
      if (res.kind === "six") s.sixes += 1;
      if (res.kind === "four") s.fours += 1;
      if (boundary && res.gap) s.gaps += 1;
      s.combo = combo;
      if (judged?.grade === "perfect") {
        s.perfects += 1;
        s.streak += 1;
        s.bestStreak = Math.max(s.bestStreak, s.streak);
      } else s.streak = 0;
      next[L.inn] = s;
      return next;
    }));

    // power meter
    let p = L.power;
    if (usedSuper) p = 0;
    if (res.kind === "six") p += 30;
    else if (res.kind === "four") p += 22;
    if (judged?.grade === "perfect") p += 5;
    if (res.out) p = Math.max(0, p - 30);
    if (!usedSuper && p >= 100) {
      p = 100;
      setSuperNext(true);
      sfx.power();
    } else if (usedSuper) {
      setSuperNext(false);
    }
    setPower(Math.min(100, p));
  };

  const onDone = () => {
    const L = live.current;
    const s = L.sides[L.inn];
    const chased = L.target != null && (!twoPlayer || L.inn === 1) && s.runs >= L.target;
    const allOut = s.wkts >= config.wickets + extraRef.current;
    const closed = allOut || (!endless && s.balls >= config.balls);
    if (!chased && allOut && canRevive && extraRef.current === 0 && (endless || s.balls < config.balls)) {
      setStatus("revive"); // offer one more wicket for a short ad
      return;
    }
    if (!chased && !closed) {
      later(bowlNext, 650);
      return;
    }
    // innings over
    if (config.innings.length > 1 && L.inn === 0) {
      setTarget(s.runs + 1);
      setStatus("break");
      return;
    }
    finish(L.sides, L.target);
  };

  const finish = (allSides, tgt) => {
    setStatus("over");
    const s = allSides[live.current.inn];
    if (race) {
      online.sendScore(s, true);
      s.runs > 0 ? sfx.win() : sfx.lose();
      later(() => onContinue?.(), 1400);
      return;
    }
    if (config.mode === "chSet") {
      sfx.win();
      setResult({
        won: true,
        title: `YOU SCORED ${s.runs}`,
        sub: `${s.runs}/${s.wkts} off ${plural(s.balls, "ball")}. Send this code to a friend: they get the exact same balls and must beat ${s.runs}.`,
        stats: s,
        code: encodeChallenge({ ...config.challenge, runs: s.runs, wkts: s.wkts }),
      });
      return;
    }
    if (!twoPlayer) {
      const won = !endless && s.runs >= tgt;
      const hadPlayed = store.get().stats.matches > 0;
      const prevEndless = store.get().profile.endlessBest;
      const trophy = config.mode === "tour" && config.stage === "final" && won;
      const { isNewBest, award } = store.recordMatch({
        mode: config.mode,
        difficulty: config.difficulty,
        trophy,
        my: config.innings[0].name,
        opp: config.opponentName ?? (endless ? "Endless" : ""),
        runs: s.runs,
        wkts: s.wkts,
        target: tgt,
        won,
        sixes: s.sixes,
        fours: s.fours,
        perfects: s.perfects,
        bestStreak: s.bestStreak,
        gaps: s.gaps,
      });
      if (endless) {
        const best = s.runs > prevEndless;
        best && prevEndless > 0 ? sfx.win() : sfx.lose();
        setResult({
          won: best && prevEndless > 0,
          title: `SCORE ${s.runs}`,
          sub: best && prevEndless > 0 ? `New high score! (old best ${prevEndless})` : `High score: ${Math.max(prevEndless, s.runs)} · ${plural(s.balls, "ball")} faced`,
          stats: s,
          newBest: best && prevEndless > 0,
          award,
        });
        return;
      }
      won ? sfx.win() : sfx.lose();
      const margin = won ? 1 + (config.balls - s.balls) / config.balls : (tgt - s.runs) / tgt;
      setResult({
        won,
        margin,
        trophy,
        title: trophy
          ? "CHAMPIONS!"
          : config.mode === "chAcc"
            ? won
              ? "CHALLENGE BEATEN!"
              : "CHALLENGE LOST"
            : won
              ? config.mode === "daily"
                ? "DAILY DONE!"
                : "YOU WON!"
              : "SO CLOSE!",
        code: config.mode === "chAcc" ? encodeChallenge({ ...config.challenge, runs: s.runs, wkts: s.wkts }) : null,
        sub: won
          ? `Chased ${tgt} with ${config.balls - s.balls} ball${config.balls - s.balls === 1 ? "" : "s"} to spare`
          : `Fell short by ${tgt - s.runs} run${tgt - s.runs === 1 ? "" : "s"}`,
        stats: s,
        newBest: hadPlayed && isNewBest && s.runs > 0,
        award,
      });
    } else {
      const a = allSides[0].runs;
      const b = allSides[1].runs;
      const p1 = config.innings[0].name;
      const p2 = config.innings[1].name;
      const tie = a === b;
      const winner = a > b ? p1 : p2;
      sfx.win();
      setResult({
        won: true,
        title: tie ? "IT'S A TIE!" : `${winner.toUpperCase()} WINS!`,
        sub: tie
          ? `Both scored ${a}`
          : a > b
            ? `${p1} defended ${a} by ${a - b} run${a - b === 1 ? "" : "s"}`
            : `${p2} chased ${a + 1} with ${plural(config.balls - allSides[1].balls, "ball")} left`,
        stats: allSides[1].runs > allSides[0].runs ? allSides[1] : allSides[0],
        duel: [a, b],
        party: { a, b, aW: allSides[0].wkts, bW: allSides[1].wkts },
      });
    }
  };

  const startSecondInnings = () => {
    sfx.click();
    setInn(1);
    setPower(0);
    setSuperNext(false);
    setStatus("playing");
    setCallout((p) => ({ id: p.id + 1, title: `${config.innings[1].name.toUpperCase()}`, sub: `NEED ${target} TO WIN`, tone: "gold", big: false }));
    setLine("Second innings. Chase is on!");
    history.current = [];
    live.current.status = "playing";
    later(bowlNext, 1100);
  };

  const cur = config.innings[inn];
  const overStart = Math.floor(Math.max(0, side.balls - 1) / 6) * 6;
  const overBalls = side.log.slice(overStart, overStart + 6);
  const sound = settings.sound;

  return (
    <div className={`match ${pressure ? "pressure" : ""}`}>
      {race && <RaceBoard inMatch />}
      <PitchView
        ref={pitch}
        difficulty={config.difficulty}
        batter={cur.colors}
        bowler={cur.bowlerColors}
        paused={paused || status === "over"}
        hints={settings.hints && config.difficulty !== "hard"}
        look={profile.equipped}
        timingRing={tutorial || (settings.timingRing !== false && config.difficulty !== "hard")}
        auto={tutorial ? step === 0 : config.difficulty === "easy"}
        loftMode={loftMode}
        onToggleLoft={() => setLoftMode((v) => !v)}
        onRelease={onRelease}
        onResolve={onResolve}
        onDone={onDone}
      />

      <header className="hud">
        <div className="hud-row">
          <div className="hud-left">
            <div className="card scorepill">
              <div
                className={`badge ${/^[A-Z0-9]+$/.test(cur.badge) ? "txt" : ""}`}
                style={{ background: cur.colors.primary, borderColor: cur.colors.secondary }}
              >
                {cur.badge}
              </div>
              <div className="scorepill-text">
                <div>
                  <span className="score-big">
                    {side.runs}/{side.wkts}
                  </span>
                  <span className="overs">
                    Overs {Math.floor(side.balls / 6)}.{side.balls % 6}
                  </span>
                </div>
                <span className="team-name">
                  {cur.name}
                  {config.opponentName ? ` vs ${config.opponentName}` : ""}
                </span>
                <div className={`mini-power ${superNext ? "full" : ""}`} title="Power meter: boundaries charge a Super Ball">
                  <i style={{ width: `${superNext ? 100 : power}%` }} />
                </div>
              </div>
            </div>
            {superNext && <div className="super-chip">⚡ SUPER BALL READY</div>}

            {bowlerStyle && (
              <div className="bowler-label" key={bowlerStyle.id}>
                {bowlerStyle.icon} {bowlerStyle.name}
                <small>{bowlerStyle.blurb}</small>
              </div>
            )}
            <div className="over-dots" aria-label="This over">
              {bowlerType && (
                <span className={`bowler-mini ${bowlerType}`} title={bowlerStyle ? `${bowlerStyle.name}: ${bowlerStyle.blurb}` : bowlerType === "spin" ? "Spin bowler" : "Pace bowler"}>
                  {bowlerStyle?.icon ?? (bowlerType === "spin" ? "🌀" : "⚡")}
                </span>
              )}
              {Array.from({ length: 6 }, (_, i) => {
                const v = overBalls[i];
                const cls = v == null ? "next" : v === "W" ? "w" : v === "6" ? "six" : v === "4" ? "four" : v === "•" ? "dot" : "run";
                return (
                  <span key={i} className={`dot-ball ${cls}`}>
                    {v ?? ""}
                  </span>
                );
              })}
              {side.combo >= 2 && <span className={`combo-mini ${side.combo >= 3 ? "fire" : ""}`}>{side.combo >= 3 ? "🔥" : "x"}{side.combo}</span>}
            </div>
          </div>

          {chasing && (
            <div className="card target target-desktop">
              <Icon name="flag" size={20} className="amber" />
              <span>{targetText(need, ballsLeft, status)}</span>
            </div>
          )}

          <div className="hud-buttons">
            <button
              className="btn-icon"
              aria-label={sound ? "Mute" : "Unmute"}
              onClick={() => store.setSetting("sound", !sound)}
            >
              <Icon name={sound ? "volume" : "mute"} />
            </button>
            <button className="btn-icon" aria-label="Pause" onClick={() => setPaused(true)}>
              <Icon name="pause" />
            </button>
          </div>
        </div>

        {tutorial ? (
          <div className="tutor-card">
            <small>
              Step {step + 1} of {TUTORIAL.length} · {TUTORIAL[step].title}
            </small>
            <b>{IS_TOUCH ? TUTORIAL[step].touch : TUTORIAL[step].keys}</b>
            {tutorNote && (
              <span key={tutorNote.text + step} className={tutorNote.ok ? "ok" : "bad"}>
                {tutorNote.text}
              </span>
            )}
          </div>
        ) : endless ? (
          <div className="target-mobile always">
            <div className="card target">
              <Icon name="star" size={18} className="amber" />
              <span>
                Best {Math.max(profile.endlessBest, 0)} · Speed Lv {Math.floor(side.balls / 6) + 1} · {maxW - side.wkts} wkts left
              </span>
            </div>
          </div>
        ) : chasing ? (
          <div className="target-mobile">
            <div className="card target">
              <Icon name="flag" size={18} className="amber" />
              <span>{targetText(need, ballsLeft, status)}</span>
            </div>
          </div>
        ) : (
          <div className="target-mobile always">
            <div className="card target">
              <Icon name="flag" size={18} className="amber" />
              <span>
                {race ? "Race" : config.mode === "chSet" ? "Set your score" : "Setting a target"} · {plural(ballsLeft, "ball")} left · {plural(maxW - side.wkts, "wkt")}
              </span>
            </div>
          </div>
        )}
      </header>

      <section className={`callout-wrap ${status !== "playing" || paused ? "hidden" : ""}`} key={callout.id}>
        <div className="callout">
          {callout.big && (
            <svg className="sparkles" viewBox="0 0 220 48" aria-hidden="true">
              <path d="M28 24 L32 14 L36 24 L46 28 L36 32 L32 42 L28 32 L18 28 Z" fill="#FFE066" />
              <path d="M188 18 L191 10 L194 18 L202 21 L194 24 L191 32 L188 24 L180 21 Z" fill="#3ED6B5" />
              <path d="M110 8 L113 1 L116 8 L123 11 L116 14 L113 21 L110 14 L103 11 Z" fill="#FFB52E" />
            </svg>
          )}
          <div className={`callout-box ${callout.big ? "big" : ""}`}>
            <h1 className={`callout-title tone-${callout.tone}`}>{callout.title}</h1>
          </div>
          {callout.sub && <span className="callout-sub">{callout.sub}</span>}
        </div>
      </section>

      <footer className="hud-bottom">
        {timing && <TimingMeter key={timing.id} diff={timing.diff} grade={timing.grade} why={timing.why} difficulty={config.difficulty} />}
        <p className="commentary">{line}</p>
        {!tutorial && !(tutorial ? step === 0 : config.difficulty === "easy") && side.balls < 1 && inn === 0 && <p className="controls-hint">{CONTROLS_HINT}</p>}
        {!(tutorial ? step === 0 : config.difficulty === "easy") && (
          <button
            type="button"
            className={`loft-btn ${loftMode ? "on" : ""}`}
            onClick={(e) => {
              e.currentTarget.blur();
              sfx.click();
              setLoftMode((v) => !v);
            }}
          >
            ⬆ LOFT {loftMode ? "ON" : "OFF"}
          </button>
        )}
        {(tutorial ? step === 0 : config.difficulty === "easy") ? (
          <div className="easy-bar">⚡ EASY: {IS_TOUCH ? "just tap" : "press ↑ (or tap)"} when the ring turns green — we pick the shot</div>
        ) : (
        <div className="aim-bar" aria-label="Aim zones">
          {ZONES.map((z) => {
            const f = superNext ? null : field[z];
            return (
              <button
                key={z}
                type="button"
                className={`aim-zone ${f ? `guarded ${f}` : "gap"}`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  pitch.current?.press(z, e.clientY);
                }}
                onPointerMove={(e) => pitch.current?.move(e.clientY)}
                onPointerUp={(e) => {
                  e.currentTarget.blur();
                  pitch.current?.release();
                }}
                onPointerCancel={() => pitch.current?.release()}
              >
                <b>{z === "left" ? "◀ Left" : z === "right" ? "Right ▶" : "▲ Straight"}</b>
                <span>{f === "ring" ? "Ring · loft it" : f === "deep" ? "Deep · keep low" : "Gap"}</span>
              </button>
            );
          })}
        </div>
        )}
      </footer>

      {status === "revive" && (
        <div className="overlay">
          <div className="modal">
            <h2 className="modal-title">All out?</h2>
            <p className="modal-sub">Watch a short ad to get <b>one more wicket</b> and keep batting.</p>
            <button
              className="btn btn-amber wide"
              onClick={async () => {
                sfx.click();
                const ok = await poki.rewardedBreak();
                const L = live.current;
                if (ok) {
                  extraRef.current = 1;
                  setExtraW(1);
                  setCallout((p) => ({ id: p.id + 1, title: "EXTRA WICKET!", tone: "gold", big: false, sub: "Back in, keep going" }));
                  setStatus("playing");
                  later(bowlNext, 900);
                } else finish(L.sides, L.target);
              }}
            >
              <Icon name="tv" /> Watch ad · +1 wicket
            </button>
            <button className="btn btn-dark wide" onClick={() => (sfx.click(), finish(live.current.sides, live.current.target))}>
              No thanks
            </button>
          </div>
        </div>
      )}

      {status === "break" && (
        <div className="overlay">
          <div className="modal">
            <h2 className="modal-title">Innings break</h2>
            <p className="modal-sub">
              {config.innings[0].name} scored <b>{sides[0].runs}</b>.
            </p>
            <p className="modal-big">
              {config.innings[1].name} needs <span className="amber">{target}</span> from {config.balls} balls
            </p>
            <p className="modal-note">Pass the device!</p>
            <button className="btn btn-amber wide" onClick={startSecondInnings}>
              <Icon name="play" /> Start 2nd innings
            </button>
          </div>
        </div>
      )}

      {paused && status !== "over" && (
        <div className="overlay">
          <div className="modal">
            <h2 className="modal-title big">PAUSED</h2>
            <button className="btn btn-amber wide" onClick={() => (sfx.click(), setPaused(false))}>
              <Icon name="play" /> Resume
            </button>
            {!["tour", "party", "race"].includes(config.mode) && (
              <button className="btn btn-dark wide" onClick={onRestart}>
                <Icon name="replay" /> Restart
              </button>
            )}
            <div className="toggle-row">
              <span>Music</span>
              <button className={`switch ${settings.music !== false ? "on" : ""}`} onClick={() => store.setSetting("music", settings.music === false)} aria-label="Toggle music">
                <i />
              </button>
            </div>
            <div className="toggle-row">
              <span>Sound</span>
              <button className={`switch ${sound ? "on" : ""}`} onClick={() => store.setSetting("sound", !sound)} aria-label="Toggle sound">
                <i />
              </button>
            </div>
            <button className="btn btn-dark wide" onClick={onExit}>
              <Icon name="home" /> Quit to menu
            </button>
          </div>
        </div>
      )}

      {status === "over" && result && (
        <ResultCard
          result={result}
          mode={config.mode}
          onAgain={onRestart}
          onMenu={config.mode === "tour" || config.mode === "party" ? () => onContinue?.(result.won, result.margin, result.party) : onExit}
          onContinue={() => onContinue?.(result.won, result.margin, result.party)}
        />
      )}
    </div>
  );
}

const IS_TOUCH = typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;

const contact = (r) => ["six", "four", "runs", "stopped"].includes(r.kind);
const TUTORIAL = [
  {
    title: "TIMING",
    touch: "Tap anywhere when the ring turns green.",
    keys: "Press ↑ (or W) when the ring turns green.",
    pass: contact,
    fail: (r, d, j) => (j ? (j.early ? "A bit early — wait for green." : "A bit late — tap as it turns green.") : "Tap when the ring is green!"),
  },
  {
    title: "DIRECTION",
    touch: "Follow the arrow on the ring: tap on that side (left / middle / right).",
    keys: "Follow the arrow on the ring: press ← ↑ or → to match it.",
    pass: (r, d) => contact(r) && r.aim === d.zone,
    fail: (r, d) => (r.aim && r.aim !== d.zone ? `The arrow said ${d.zone.toUpperCase()} — play that way.` : "Hit it with good timing, following the arrow."),
  },
  {
    title: "GO BIG",
    touch: "Swipe UP (or switch LOFT on) to hit it in the air for a SIX!",
    keys: "Hold Shift (or press L for LOFT) and hit it in the air for a SIX!",
    pass: (r) => r.shot === "loft" && (r.kind === "six" || r.kind === "four"),
    fail: (r) => (r.shot !== "loft" ? "That was along the ground — loft it!" : "Good loft, now time it on the green ring."),
  },
  {
    title: "DEFEND",
    touch: "Swipe DOWN to block the ball safely.",
    keys: "Press ↓ to block the ball safely.",
    pass: (r) => r.shot === "defend" && !r.out,
    fail: (r) => (r.shot !== "defend" ? "Swipe down / press ↓ to defend." : "Block it as the ring turns green."),
  },
];

const CONTROLS_HINT =
  IS_TOUCH
    ? "Tap side = direction · Swipe ↑ or LOFT = six shot · Swipe ↓ = defend"
    : "← ↑ → (or A W D) = direction · Shift or L = loft · ↓ = defend · Space = pause";

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function targetText(need, ballsLeft, status) {
  if (need === 0) return "Target reached!";
  if (status === "over") return `Needed ${need}`;
  return `Need ${need} from ${ballsLeft} ball${ballsLeft === 1 ? "" : "s"}`;
}

function ResultCard({ result, mode, onAgain, onMenu, onContinue }) {
  if (result.tutorial)
    return (
      <div className="overlay result-overlay">
        <div className="confetti" aria-hidden="true">
          {Array.from({ length: 24 }, (_, i) => (
            <i key={i} style={{ "--i": i }} />
          ))}
        </div>
        <div className="modal result win">
          <div className="result-icon">
            <Icon name="check" size={56} />
          </div>
          <h2 className="result-title">YOU’RE READY!</h2>
          <p className="result-sub">Timing, direction, loft and defence — you know it all. Easy mode picks shots for you; Medium and Hard are all you.</p>
          <button className="btn btn-amber wide" onClick={onContinue}>
            <Icon name="play" /> Play a match
          </button>
          <button className="btn btn-dark wide" onClick={onMenu}>
            <Icon name="home" /> Menu
          </button>
        </div>
      </div>
    );
  return (
    <div className="overlay result-overlay">
      {result.won && <div className="confetti" aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <i key={i} style={{ "--i": i }} />)}</div>}
      <div className={`modal result ${result.won ? "win" : "loss"}`}>
        {result.newBest && <div className="ribbon">NEW BEST!</div>}
        <div className="result-icon">{result.won ? <Icon name="trophy" size={56} /> : <BrokenStumps />}</div>
        <h2 className="result-title">{result.title}</h2>
        <p className="result-sub">{result.sub}</p>
        {result.code && <ChallengeCode code={result.code} again={mode === "chAcc"} />}
        {result.duel && (
          <p className="result-duel">
            {result.duel[0]} <span>vs</span> {result.duel[1]}
          </p>
        )}
        {!result.duel && (
          <div className="result-stats">
            <div>
              <b>{result.stats.sixes}</b>
              <span>Sixes</span>
            </div>
            <div>
              <b>{result.stats.fours}</b>
              <span>Fours</span>
            </div>
            <div>
              <b>{result.stats.perfects}</b>
              <span>Perfect hits</span>
            </div>
          </div>
        )}
        {result.award && <Rewards award={result.award} />}
        {mode === "tour" || mode === "party" ? (
          <button className="btn btn-amber wide" onClick={onContinue}>
            <Icon name="trophy" /> {mode === "party" ? "Back to the party" : "Continue tournament"}
          </button>
        ) : (
          <button className="btn btn-amber wide" onClick={onAgain}>
            <Icon name="replay" /> Play again
          </button>
        )}
        <button className="btn btn-dark wide" onClick={onMenu}>
          <Icon name="home" /> Menu
        </button>
      </div>
    </div>
  );
}

function ChallengeCode({ code, again }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    const text = `Beat my SimpCrick8 score! Open SimpCrick8 → Friends → Enter code: ${code}`;
    const done = () => {
      setCopied(true);
      sfx.click();
    };
    try {
      navigator.clipboard.writeText(text).then(done, done);
    } catch {
      done();
    }
  };
  return (
    <div className="challenge-code">
      <small>{again ? "Challenge them back with your score" : "Your challenge code"}</small>
      <b>{code}</b>
      <button className="btn btn-dark" onClick={copy}>
        <Icon name="check" /> {copied ? "Copied!" : "Copy code"}
      </button>
    </div>
  );
}

function BrokenStumps() {
  return (
    <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true">
      <rect x="12" y="18" width="7" height="32" rx="3" fill="#FFE066" transform="rotate(-14 15 50)" />
      <rect x="25" y="18" width="7" height="32" rx="3" fill="#FFE066" />
      <rect x="38" y="18" width="7" height="32" rx="3" fill="#FFE066" transform="rotate(18 41 50)" />
      <rect x="8" y="6" width="14" height="5" rx="2" fill="#FFB52E" transform="rotate(-30 15 8)" />
      <rect x="34" y="4" width="14" height="5" rx="2" fill="#FFB52E" transform="rotate(40 41 6)" />
    </svg>
  );
}

// what the player reads after each shot: words, not milliseconds
const TIMING_WORDS = {
  perfect: () => "PERFECT",
  great: (early) => (early ? "GREAT · EARLY" : "GREAT · LATE"),
  good: (early) => (early ? "EARLY" : "LATE"),
  edge: (early) => (early ? "TOO EARLY" : "TOO LATE"),
  miss: (early) => (early ? "WAY TOO EARLY" : "WAY TOO LATE"),
};

/**
 * Horizontal timing bar just above the batter: left = early, right = late.
 * Coloured blocks are this difficulty's real timing windows; a pointer drops on where you hit.
 */
/** A 2–3 word reason when the result doesn't match the timing (null when it does). */
function timingWhy(res, judged) {
  const good = judged.grade === "perfect" || judged.grade === "great";
  const k = res.kind;
  // the real cause first (fielders), so it always agrees with the big pop-up
  if (good && res.cutOff) return "Fielder there";
  if (good && k === "stopped") return "Close fielder";
  if (res.wrongLine || (good && res.match === false && !["six", "four"].includes(k))) return "Wrong direction";
  if (good && k === "deepCaught") return "Caught in the deep";
  if (good && k === "topEdge") return "Top edge";
  if (good && k === "bowled" && res.dugOut) return "Yorker!";
  if (judged.grade === "great" && k === "six") return "Lucky!";
  if (judged.grade === "good" && (k === "four" || k === "six")) return "Lucky!";
  return null;
}

function TimingMeter({ diff, grade, why, difficulty }) {
  const w = DIFFICULTY[difficulty]?.windows ?? DIFFICULTY.medium.windows;
  const span = w.edge * 1.3; // half the bar
  const pct = (ms) => 50 + (Math.max(-span, Math.min(span, ms)) / span) * 50;
  // [from, to, colour] blocks, from the far-early end to the far-late end
  const edges = [-span, -w.edge, -w.good, -w.great, -w.perfect, w.perfect, w.great, w.good, w.edge, span];
  const cols = ["#d8202f", "#ff4d5d", "#ff9a2e", "#ffd23c", "#2fbf71", "#ffd23c", "#ff9a2e", "#ff4d5d", "#d8202f"];
  const at = pct(diff);
  return (
    <div className={`htiming ${grade}`} aria-live="polite">
      <div className="htiming-bar">
        {cols.map((c, i) => (
          <i key={i} style={{ left: `${pct(edges[i])}%`, width: `${pct(edges[i + 1]) - pct(edges[i])}%`, background: c }} />
        ))}
        <span className="htiming-pointer" style={{ left: `${at}%` }} />
      </div>
      <b className="htiming-word">{TIMING_WORDS[grade]?.(diff < 0) ?? ""}</b>
      {why && <small className="htiming-why">{why}</small>}
    </div>
  );
}

function Rewards({ award }) {
  const { profile } = useStore();
  const info = levelInfo(profile.xp);
  return (
    <div className="rewards">
      <div className="rewards-top">
        <span className="coin-pill">
          <i className="coin" /> +{award.coins}
        </span>
        <span className="xp-pill">+{award.xp} XP</span>
        {award.levelUp && <span className="lvl-pill">LEVEL {award.levelUp}!</span>}
      </div>
      <div className="xp-line">
        <span>Lv {info.level}</span>
        <div className="bar">
          <div style={{ width: `${(info.into / info.need) * 100}%` }} />
        </div>
      </div>
      {award.missionsDone.map((m) => (
        <div key={m.id} className="mission-done">
          <Icon name="check" size={16} /> {m.text} <b>+{m.reward}</b>
        </div>
      ))}
    </div>
  );
}
