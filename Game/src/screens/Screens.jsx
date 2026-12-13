import { useEffect, useState } from "react";
import Icon from "../components/Icon";
import { CLUBS, COUNTRIES, teamById, badgeOf } from "../game/teams";
import { DIFFICULTY, OVER_OPTIONS, matchRules } from "../game/engine";
import { store } from "../game/storage";
import { sfx } from "../game/audio";
import { useStore } from "../useStore";
import { CoinChip, LevelChip } from "./Progress";
import { todayKey } from "../game/progression";

const click = (fn) => () => {
  sfx.click();
  fn?.();
};

export function StadiumBackdrop() {
  return (
    <div className="backdrop" aria-hidden="true">
      <svg viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice">
        <rect width="390" height="844" fill="#0B0F3A" />
        <ellipse cx="195" cy="140" rx="220" ry="120" fill="#2A2FC9" opacity="0.6" />
        <circle cx="60" cy="110" r="24" fill="#FFE066" opacity="0.45" />
        <circle cx="330" cy="110" r="24" fill="#FFE066" opacity="0.45" />
        <rect y="340" width="390" height="220" fill="#171B45" />
        <g opacity="0.85">
          {[24, 64, 108, 152, 196, 240, 284, 328, 368].map((x, i) => (
            <circle key={x} cx={x} cy={i % 2 ? 382 : 390} r={i % 2 ? 16 : 14} fill={["#FFB52E", "#3ED6B5", "#E8364F", "#FFFFFF", "#FFE066"][i % 5]} />
          ))}
          {[44, 90, 136, 182, 228, 274, 320, 362].map((x, i) => (
            <circle key={x} cx={x} cy={i % 2 ? 428 : 434} r={15} fill={["#E8364F", "#FFB52E", "#3ED6B5", "#FFFFFF"][i % 4]} />
          ))}
        </g>
        <rect y="540" width="390" height="304" fill="#3FAE4A" opacity="0.55" />
      </svg>
    </div>
  );
}

export function Loading({ onDone }) {
  const [p, setP] = useState(0);
  useEffect(() => {
    let v = 0;
    const id = setInterval(() => {
      v = Math.min(100, v + 7 + Math.random() * 12);
      setP(v);
      if (v >= 100) {
        clearInterval(id);
        setTimeout(onDone, 250);
      }
    }, 70);
    return () => clearInterval(id);
  }, [onDone]);
  return (
    <div className="screen loading">
      <StadiumBackdrop />
      <div className="loading-inner">
        <img src="./logo.png" alt="SimpCrick8" className="loading-logo" />
        <div className="batbar" role="progressbar" aria-valuenow={Math.round(p)}>
          <div className="batbar-fill" style={{ width: `${p}%` }} />
          <div className="batbar-handle" />
        </div>
        <p className="loading-tip">Tip: Tap when the ball reaches the glowing ring!</p>
      </div>
    </div>
  );
}

export function Menu({ go, onEndless, onDaily, onTutorial }) {
  const { stats, settings, tournament, profile } = useStore();
  const tourLive = tournament && !["champion", "out"].includes(tournament.stage);
  const dailyDone = profile.daily.lastWin === todayKey();
  const missionsReady = profile.missions.filter((m) => m.progress > 0).length;
  return (
    <div className="screen menu">
      <StadiumBackdrop />
      <header className="menu-head">
        <div className="brand">
          <div className="brand-ball">
            <Icon name="bat" size={30} />
          </div>
          <h1 className="brand-name">
            Simp<span className="amber">Crick8</span>
          </h1>
        </div>
        <div className="chips">
          <CoinChip coins={profile.coins} />
          <LevelChip xp={profile.xp} />
          <span className="chip amber-border">
            <Icon name="star" size={16} className="amber" /> Best {stats.best}
          </span>
          <span className="chip mint-border">
            <Icon name="trophy" size={16} className="mint" /> {stats.trophies}
          </span>
        </div>
      </header>

      {!settings.tutorialDone && (
        <button className="tutorial-banner" onClick={click(onTutorial)}>
          <span className="tb-icon">🏏</span>
          <span>
            <b>New here? Learn to bat in 1 minute</b>
            <small>4 quick steps: timing, direction, sixes, defence</small>
          </span>
          <Icon name="forward" />
        </button>
      )}
      <section className="modes five">
        <button className="mode-card amber-card" onClick={click(() => go("teams"))}>
          <div className="mode-icon">
            <Icon name="bat" size={30} />
          </div>
          <div className="mode-text">
            <h2>Quick Match</h2>
            <p>Pick teams & overs, chase the target</p>
          </div>
          <Icon name="forward" size={26} className="mode-arrow" />
        </button>
        <button className="mode-card mint-card" onClick={click(() => go(tourLive ? "tour" : "tourSetup"))}>
          <div className="mode-icon">
            <Icon name="trophy" size={30} />
          </div>
          <div className="mode-text">
            <h2>Tournament</h2>
            <p>{tourLive ? "Continue your tournament" : "League → Semi → Final"}</p>
          </div>
          {tourLive ? <span className="soon">In progress</span> : <Icon name="forward" size={26} className="mode-arrow" />}
        </button>
        <button className="mode-card purple-card" onClick={click(onEndless)}>
          <div className="mode-icon">
            <Icon name="bolt" size={30} />
          </div>
          <div className="mode-text">
            <h2>Endless</h2>
            <p>Bat till you drop · Best {profile.endlessBest}</p>
          </div>
          <Icon name="forward" size={26} className="mode-arrow" />
        </button>
        <button className="mode-card sky-card" onClick={click(onDaily)}>
          <div className="mode-icon">
            <Icon name="flag" size={30} />
          </div>
          <div className="mode-text">
            <h2>Daily Challenge</h2>
            <p>{dailyDone ? `Done today ✓ · ${profile.daily.streak}-day streak` : "New target every day · bonus coins"}</p>
          </div>
          {dailyDone ? <span className="soon">Done</span> : <span className="soon hot">NEW</span>}
        </button>
        <button className="mode-card red-card" onClick={click(() => go("duel"))}>
          <div className="mode-icon">
            <Icon name="groups" size={30} />
          </div>
          <div className="mode-text">
            <h2>2 Player</h2>
            <p>Same device duel</p>
          </div>
          <Icon name="forward" size={26} className="mode-arrow" />
        </button>
      </section>

      <footer className="menu-foot">
        <button className="btn btn-amber" onClick={click(() => go("shop"))}>
          <Icon name="star" /> Shop
        </button>
        <button className="btn btn-dark" onClick={click(() => go("missions"))}>
          <Icon name="check" className="mint" /> Missions
          {missionsReady > 0 && <span className="dot-badge">{missionsReady}</span>}
        </button>
        <button className="btn-icon big" aria-label="How to play" onClick={click(onTutorial)}>
          <span className="qmark">?</span>
        </button>
        <button className="btn-icon big" aria-label="Stats and settings" onClick={click(() => go("stats"))}>
          <Icon name="chart" className="mint" />
        </button>
        <button
          className="btn-icon big"
          aria-label={settings.sound ? "Mute" : "Unmute"}
          onClick={() => {
            store.setSetting("sound", !settings.sound);
            sfx.click();
          }}
        >
          <Icon name={settings.sound ? "volume" : "mute"} className="amber" />
        </button>
      </footer>
    </div>
  );
}

function DifficultyPicker({ value, onChange }) {
  return (
    <div className="diff">
      {Object.entries(DIFFICULTY).map(([k, d]) => (
        <button key={k} className={`diff-pill ${value === k ? "on" : ""}`} onClick={click(() => onChange(k))}>
          <b>{d.label}</b>
          <span>{d.speedText} bowling</span>
        </button>
      ))}
    </div>
  );
}

function OversPicker({ value, difficulty, onChange }) {
  return (
    <div className="diff">
      {OVER_OPTIONS.map((o) => {
        const r = matchRules(difficulty, o);
        return (
          <button key={o} className={`diff-pill ${value === o ? "on" : ""}`} onClick={click(() => onChange(o))}>
            <b>
              {o} Over{o > 1 ? "s" : ""}
            </b>
            <span>
              {r.balls} balls · {r.wickets} wkts
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function MatchOptions({ settings }) {
  return (
    <>
      <h2 className="section-label">Overs</h2>
      <OversPicker value={settings.overs} difficulty={settings.difficulty} onChange={(o) => store.setSetting("overs", o)} />
      <h2 className="section-label">Difficulty</h2>
      <DifficultyPicker value={settings.difficulty} onChange={(k) => store.setSetting("difficulty", k)} />
    </>
  );
}

export function TeamBadge({ team, size = 54 }) {
  const txt = !team.mascot;
  return (
    <span
      className={`mascot ${txt ? "txt" : ""}`}
      style={{ background: team.primary, borderColor: team.secondary, width: size, height: size, color: txt ? team.secondary : undefined }}
    >
      {badgeOf(team)}
    </span>
  );
}

export function TeamSelect({ go, onPlay }) {
  const { settings } = useStore();
  const me = teamById(settings.team);
  const opp = teamById(settings.opp);
  const [slot, setSlot] = useState("team"); // which side the grid is choosing for
  const [tab, setTab] = useState(me.country ? "countries" : "clubs");
  const list = tab === "clubs" ? CLUBS : COUNTRIES;
  const current = slot === "team" ? me : opp;
  const other = slot === "team" ? opp : me;

  const choose = (t) => {
    store.setSetting(slot, t.id);
    // move straight on to picking the opponent after choosing your team
    if (slot === "team") setSlot("opp");
  };

  return (
    <div className="screen select">
      <StadiumBackdrop />
      <header className="screen-head">
        <button className="btn-icon" aria-label="Back" onClick={click(() => go("menu"))}>
          <Icon name="back" />
        </button>
        <h1>Match Setup</h1>
      </header>

      <div className="versus">
        <button className={`vs-slot ${slot === "team" ? "on" : ""}`} onClick={click(() => setSlot("team"))}>
          <small>You</small>
          <TeamBadge team={me} size={48} />
          <b>{me.name}</b>
        </button>
        <span className="vs">VS</span>
        <button className={`vs-slot ${slot === "opp" ? "on" : ""}`} onClick={click(() => setSlot("opp"))}>
          <small>Opponent</small>
          <TeamBadge team={opp} size={48} />
          <b>{opp.name}</b>
        </button>
      </div>

      <div className="pick-head">
        <h2 className="section-label inline">{slot === "team" ? "Choose your team" : "Choose opponent"}</h2>
        <div className="tabs">
          <button className={tab === "clubs" ? "on" : ""} onClick={click(() => setTab("clubs"))}>
            Clubs
          </button>
          <button className={tab === "countries" ? "on" : ""} onClick={click(() => setTab("countries"))}>
            Countries
          </button>
        </div>
      </div>

      <div className="team-grid">
        {list.map((t) => {
          const taken = t.id === other.id;
          return (
            <button
              key={t.id}
              className={`team-card ${current.id === t.id ? "on" : ""}`}
              disabled={taken}
              onClick={click(() => choose(t))}
            >
              <TeamBadge team={t} />
              <span className="team-card-name">{t.name}</span>
              {taken ? (
                <span className="taken">{slot === "team" ? "Opponent" : "Your team"}</span>
              ) : (
                <span className="swatches">
                  <i style={{ background: t.primary }} />
                  <i style={{ background: t.secondary }} />
                </span>
              )}
              {current.id === t.id && (
                <span className="tick">
                  <Icon name="check" size={16} />
                </span>
              )}
            </button>
          );
        })}
      </div>

      <MatchOptions settings={settings} />
      <button className="btn btn-amber play" onClick={click(onPlay)}>
        <Icon name="play" /> PLAY
      </button>
    </div>
  );
}

export function DuelSetup({ go, onPlay }) {
  const { settings } = useStore();
  const [names, setNames] = useState(["Player 1", "Player 2"]);
  const colors = ["#2A2FC9", "#F26B1D"];
  return (
    <div className="screen select">
      <StadiumBackdrop />
      <header className="screen-head">
        <button className="btn-icon" aria-label="Back" onClick={click(() => go("menu"))}>
          <Icon name="back" />
        </button>
        <h1>2 Player Duel</h1>
      </header>
      <p className="screen-sub">Player 1 bats first and sets a target. Then pass the device!</p>
      <div className="duel-cards">
        {names.map((n, i) => (
          <label key={i} className="duel-card" style={{ borderColor: colors[i] }}>
            <span className="helmet" style={{ background: colors[i] }}>
              P{i + 1}
            </span>
            <input
              value={n}
              maxLength={12}
              onChange={(e) => setNames((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
              aria-label={`Player ${i + 1} name`}
            />
          </label>
        ))}
      </div>
      <MatchOptions settings={settings} />
      <button
        className="btn btn-amber play"
        onClick={click(() => onPlay(names.map((n, i) => n.trim() || `Player ${i + 1}`)))}
      >
        <Icon name="play" /> START DUEL
      </button>
    </div>
  );
}

export function Stats({ go }) {
  const { stats, history, settings } = useStore();
  const [confirm, setConfirm] = useState(false);
  const items = [
    ["Matches", stats.matches, "bat"],
    ["Wins", stats.wins, "trophy"],
    ["Highest score", stats.best, "star"],
    ["Total sixes", stats.sixes, "bolt"],
    ["Trophies", stats.trophies, "trophy"],
    ["Best perfect streak", stats.bestStreak, "check"],
  ];
  return (
    <div className="screen stats">
      <StadiumBackdrop />
      <header className="screen-head">
        <button className="btn-icon" aria-label="Back" onClick={click(() => go("menu"))}>
          <Icon name="back" />
        </button>
        <h1>Stats & Settings</h1>
      </header>
      <div className="stat-grid">
        {items.map(([label, v, icon]) => (
          <div key={label} className="stat">
            <Icon name={icon} size={22} className="amber" />
            <b>{v}</b>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <h2 className="section-label">Last 5 matches</h2>
      <ul className="history">
        {history.length === 0 && <li className="empty">No matches yet. Go play one!</li>}
        {history.map((h) => (
          <li key={h.at}>
            <span>
              <b>{h.my}</b> vs {h.opp}
            </span>
            <span className="mono">
              {h.runs}/{h.wkts} · T {h.target}
            </span>
            <span className={`tag ${h.won ? "win" : "loss"}`}>{h.won ? "WIN" : "LOSS"}</span>
          </li>
        ))}
      </ul>
      <h2 className="section-label">Settings</h2>
      <div className="settings">
        <div className="toggle-row">
          <span>Sound</span>
          <button className={`switch ${settings.sound ? "on" : ""}`} onClick={() => store.setSetting("sound", !settings.sound)} aria-label="Toggle sound">
            <i />
          </button>
        </div>
        <div className="toggle-row">
          <span>Music</span>
          <button className={`switch ${settings.music !== false ? "on" : ""}`} onClick={() => store.setSetting("music", settings.music === false)} aria-label="Toggle music">
            <i />
          </button>
        </div>
        <div className="toggle-row">
          <span>Timing ring (Easy & Medium)</span>
          <button
            className={`switch ${settings.timingRing !== false ? "on" : ""}`}
            onClick={() => store.setSetting("timingRing", settings.timingRing === false)}
            aria-label="Toggle timing ring"
          >
            <i />
          </button>
        </div>
        <div className="toggle-row">
          <span>Delivery hints (Easy & Medium)</span>
          <button className={`switch ${settings.hints ? "on" : ""}`} onClick={() => store.setSetting("hints", !settings.hints)} aria-label="Toggle hints">
            <i />
          </button>
        </div>
        {confirm ? (
          <div className="confirm">
            <span>Reset all stats?</span>
            <button className="btn btn-red" onClick={() => (store.reset(), setConfirm(false))}>
              Yes, reset
            </button>
            <button className="btn btn-dark" onClick={() => setConfirm(false)}>
              Cancel
            </button>
          </div>
        ) : (
          <button className="btn btn-red wide" onClick={click(() => setConfirm(true))}>
            Reset progress
          </button>
        )}
      </div>
    </div>
  );
}
