import { useEffect, useState } from "react";
import Icon from "../components/Icon";
import { CLUBS, COUNTRIES, teamById, badgeOf } from "../game/teams";
import { DIFFICULTY, OVER_OPTIONS, matchRules } from "../game/engine";
import { store } from "../game/storage";
import { sfx } from "../game/audio";
import { useStore } from "../useStore";
import { todayKey, levelInfo } from "../game/progression";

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

const TIPS = [
  "Tap when the ring turns green",
  "Swipe up (or Shift) to hit it in the air",
  "Watch the arrow: it shows where to play",
  "Fill the power meter for a Super Ball",
  "Play friends online in Friends → Online Room",
];

/** Loading screen: waits for the real things (fonts + icon), never less than ~0.9s so it doesn't flash. */
export function Loading({ onDone }) {
  const [p, setP] = useState(8);
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]);
  useEffect(() => {
    let alive = true;
    const start = performance.now();
    const bump = (v) => alive && setP((x) => Math.max(x, v));
    const icon = new Promise((res) => {
      const img = new Image();
      img.onload = img.onerror = res;
      img.src = "./icon-320.webp";
    }).then(() => bump(45));
    const fonts = (document.fonts?.load
      ? Promise.all([document.fonts.load('400 32px "Bangers"'), document.fonts.load('800 16px "Nunito"')])
      : Promise.resolve()
    )
      .catch(() => {})
      .then(() => bump(80));
    // creep forward while waiting, so it never looks frozen
    const creep = setInterval(() => setP((x) => (x < 88 ? x + 3 : x)), 120);
    const safety = new Promise((res) => setTimeout(res, 4000));
    Promise.race([Promise.all([icon, fonts]), safety]).then(() => {
      const wait = Math.max(0, 900 - (performance.now() - start));
      setTimeout(() => {
        clearInterval(creep);
        bump(100);
        setTimeout(() => alive && onDone(), 280);
      }, wait);
    });
    return () => {
      alive = false;
      clearInterval(creep);
    };
  }, [onDone]);
  return (
    <div className="screen cm boot-screen">
      <div className="boot-inner">
        <img src="./icon-320.webp" alt="" className="boot-icon" width="160" height="160" />
        <h1 className="boot-title">
          Simp<span>Crick8</span>
        </h1>
        <div className="boot-bar" role="progressbar" aria-valuenow={Math.round(p)} aria-label="Loading">
          <i style={{ width: `${p}%` }} />
          <span className="boot-ball" style={{ left: `${p}%` }} />
        </div>
        <p className="boot-tip">
          <b>Tip:</b> {tip}
        </p>
      </div>
    </div>
  );
}

export function Menu({ go, onEndless, onDaily, onTutorial }) {
  const { stats, settings, tournament, profile } = useStore();
  const tourLive = tournament && !["champion", "out"].includes(tournament.stage);
  const dailyDone = profile.daily.lastWin === todayKey();
  const missionsReady = profile.missions.filter((m) => m.progress > 0).length;
  const lv = levelInfo(profile.xp);
  return (
    <div className="screen cm">
      <header className="cm-head">
        <div className="cm-brand">
          <img className="cm-logo" src="./icon-192.png" alt="" width="56" height="56" />
          <h1>
            Simp<span>Crick8</span>
          </h1>
        </div>
        <div className="cm-chips">
          <span className="cm-chip">
            <i className="cm-coins" />
            <span>
              <b>{profile.coins}</b>
              <small>Coins</small>
            </span>
          </span>
          <span className="cm-chip">
            <Icon name="ball" size={18} className="c-purple" />
            <span>
              <b>Lv {lv.level}</b>
              <span className="cm-bar">
                <i style={{ width: `${(lv.into / lv.need) * 100}%` }} />
              </span>
            </span>
          </span>
          <span className="cm-chip">
            <Icon name="star" size={18} className="c-amber" />
            <span>
              <b>{stats.best}</b>
              <small>Best</small>
            </span>
          </span>
          <span className="cm-chip">
            <Icon name="trophy" size={18} className="c-mint" />
            <span>
              <b>{stats.trophies}</b>
              <small>Trophies</small>
            </span>
          </span>
        </div>
      </header>

      {!settings.tutorialDone && (
        <button className="cm-banner" onClick={click(onTutorial)}>
          <span className="cm-round">
            <Icon name="school" size={22} />
          </span>
          <span className="cm-banner-text">
            <b>New here? Learn to bat in 1 minute</b>
            <small>4 quick steps: timing, direction, sixes, defence</small>
          </span>
          <span className="cm-arrow light">
            <Icon name="forward" size={20} />
          </span>
        </button>
      )}

      <section className="cm-grid">
        <button className="cm-card cm-quick" onClick={click(() => go("teams"))}>
          <span className="cm-pill">
            <Icon name="bolt" size={13} /> Main mode
          </span>
          <svg className="cm-bat-art" viewBox="0 0 200 200" aria-hidden="true">
            <path d="M178 8l22 22-120 120-34 6 6-34z" />
            <path d="M44 128l28 28-46 46-28-28z" />
          </svg>
          <span className="cm-quick-text">
            <h2>
              Quick
              <br />
              Match
            </h2>
            <p>Pick teams &amp; overs, chase the target</p>
          </span>
          <span className="cm-arrow dark big">
            <Icon name="forward" size={26} />
          </span>
        </button>

        <div className="cm-right">
          <button className="cm-card cm-tour" onClick={click(() => go(tourLive ? "tour" : "tourSetup"))}>
            <span className="cm-tile">
              <Icon name="trophy" size={28} />
            </span>
            <span className="cm-arrow light">
              <Icon name="forward" size={20} />
            </span>
            <h2>Tournament</h2>
            <p>{tourLive ? "Continue your tournament" : "League → Semi → Final"}</p>
          </button>

          <div className="cm-small">
            <button className="cm-card cm-endless" onClick={click(onEndless)}>
              <span className="cm-tile">
                <Icon name="bolt" size={26} className="c-purple" />
              </span>
              <h3>Endless</h3>
              <p>
                Bat till you drop ·
                <br />
                Best {profile.endlessBest}
              </p>
            </button>
            <button className="cm-card cm-daily" onClick={click(onDaily)}>
              <span className="cm-tile">
                <Icon name="flag" size={26} />
              </span>
              <span className={`cm-tag ${dailyDone ? "done" : ""}`}>{dailyDone ? "Done" : "New"}</span>
              <h3>
                Daily
                <br />
                Challenge
              </h3>
              <p>{dailyDone ? `${profile.daily.streak}-day streak · come back tomorrow` : "New target every day · bonus coins"}</p>
            </button>
            <button className="cm-card cm-duel" onClick={click(() => go("friends"))}>
              <span className="cm-tile">
                <Icon name="groups" size={26} className="c-red" />
              </span>
              <h3>Friends</h3>
              <p>Duel · Party · Codes</p>
            </button>
          </div>
        </div>
      </section>

      <nav className="cm-nav">
        <button className="cm-nav-btn on" onClick={click(() => go("shop"))}>
          <Icon name="star" size={20} /> Shop
        </button>
        <button className="cm-nav-btn" onClick={click(() => go("missions"))}>
          <Icon name="check" size={20} className="c-mint" /> Missions
          {missionsReady > 0 && <span className="dot-badge">{missionsReady}</span>}
        </button>
        <button className="cm-nav-btn" onClick={click(onTutorial)}>
          <span className="cm-q">?</span> Help
        </button>
        <button className="cm-nav-btn" onClick={click(() => go("stats"))}>
          <Icon name="chart" size={20} className="c-sky" /> Stats
        </button>
        <button
          className="cm-nav-btn"
          onClick={() => {
            store.setSetting("sound", !settings.sound);
            sfx.click();
          }}
        >
          <Icon name={settings.sound ? "volume" : "mute"} size={20} className="c-purple" /> {settings.sound ? "Sound" : "Muted"}
        </button>
      </nav>
    </div>
  );
}

function DifficultyPicker({ value, onChange }) {
  return (
    <div className="cs-list">
      {Object.entries(DIFFICULTY).map(([k, d]) => (
        <button key={k} className={`cs-row ${value === k ? "on mint" : ""}`} onClick={click(() => onChange(k))}>
          <b>{d.label}</b>
          <span>{d.speedText} bowling</span>
        </button>
      ))}
    </div>
  );
}

function OversPicker({ value, difficulty, onChange }) {
  return (
    <div className="cs-list">
      {OVER_OPTIONS.map((o) => {
        const r = matchRules(difficulty, o);
        return (
          <button key={o} className={`cs-row ${value === o ? "on purple" : ""}`} onClick={click(() => onChange(o))}>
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
      <h2 className="cs-label">Overs</h2>
      <OversPicker value={settings.overs} difficulty={settings.difficulty} onChange={(o) => store.setSetting("overs", o)} />
      <h2 className="cs-label">Difficulty</h2>
      <DifficultyPicker value={settings.difficulty} onChange={(k) => store.setSetting("difficulty", k)} />
    </>
  );
}

/** Shared comic layout for the three setup screens: content on the left, options + big button on the right. */
export function SetupShell({ title, sub, onBack, side, action, children }) {
  return (
    <div className="screen cs">
      <div className="cs-main">
        <header className="cs-head">
          <button className="cs-back" aria-label="Back" onClick={click(onBack)}>
            <Icon name="back" size={20} />
          </button>
          <div>
            <h1>{title}</h1>
            {sub && <p>{sub}</p>}
          </div>
        </header>
        {children}
      </div>
      <aside className="cs-side">
        {side}
        <div className="cs-action">{action}</div>
      </aside>
    </div>
  );
}

export function TeamTabs({ tab, setTab }) {
  return (
    <div className="cs-tabs">
      <button className={tab === "clubs" ? "on" : ""} onClick={click(() => setTab("clubs"))}>
        Clubs
      </button>
      <button className={tab === "countries" ? "on" : ""} onClick={click(() => setTab("countries"))}>
        Countries
      </button>
    </div>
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

export function TeamCard({ team, on, tag, disabled, onClick }) {
  const txt = !team.mascot;
  return (
    <button className={`cs-team ${on ? "on" : ""} ${disabled ? "off" : ""}`} disabled={disabled} onClick={click(onClick)}>
      {tag && <span className="cs-team-tag">{tag}</span>}
      {on && (
        <span className="cs-tick">
          <Icon name="check" size={14} />
        </span>
      )}
      <span className={`cs-badge ${txt ? "txt" : ""}`} style={{ background: team.primary, color: txt ? team.secondary : undefined }}>
        {badgeOf(team)}
      </span>
      <b>{team.name}</b>
      <span className="cs-sw">
        <i style={{ background: team.primary }} />
        <i style={{ background: team.secondary }} />
      </span>
    </button>
  );
}

function SmallBadge({ team }) {
  const txt = !team.mascot;
  return (
    <span className={`cs-badge sm ${txt ? "txt" : ""}`} style={{ background: team.primary, color: txt ? team.secondary : undefined }}>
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
    <SetupShell
      title="Match Setup"
      onBack={() => go("menu")}
      side={<MatchOptions settings={settings} />}
      action={
        <button className="cs-go" onClick={click(onPlay)}>
          <Icon name="play" size={22} /> Play
        </button>
      }
    >
      <div className="cs-versus">
        <button className={`cs-slot ${slot === "team" ? "on" : ""}`} onClick={click(() => setSlot("team"))}>
          <SmallBadge team={me} />
          <span>
            <small>You</small>
            <b>{me.name}</b>
          </span>
        </button>
        <span className="cs-vs">VS</span>
        <button className={`cs-slot ${slot === "opp" ? "on" : ""}`} onClick={click(() => setSlot("opp"))}>
          <SmallBadge team={opp} />
          <span>
            <small>Opponent</small>
            <b>{opp.name}</b>
          </span>
        </button>
      </div>

      <div className="cs-pick-head">
        <h2 className="cs-label">{slot === "team" ? "Choose your team" : "Choose opponent"}</h2>
        <TeamTabs tab={tab} setTab={setTab} />
      </div>

      <div className="cs-grid">
        {list.map((t) => (
          <TeamCard
            key={t.id}
            team={t}
            on={current.id === t.id}
            disabled={t.id === other.id}
            tag={t.id === other.id ? (slot === "team" ? "Opponent" : "Your team") : null}
            onClick={() => choose(t)}
          />
        ))}
      </div>
    </SetupShell>
  );
}

export function DuelSetup({ go, onPlay }) {
  const { settings } = useStore();
  const [names, setNames] = useState(["Player 1", "Player 2"]);
  const roles = ["Bats first", "Chases target"];
  return (
    <SetupShell
      title="2 Player Duel"
      sub="Player 1 bats first and sets a target. Then pass the device!"
      onBack={() => go("friends")}
      side={<MatchOptions settings={settings} />}
      action={
        <button className="cs-go" onClick={click(() => onPlay(names.map((n, i) => n.trim() || `Player ${i + 1}`)))}>
          <Icon name="play" size={22} /> Start Duel
        </button>
      }
    >
      <div className="cs-duel">
        {names.map((n, i) => (
          <label key={i} className={`cs-player p${i + 1}`}>
            <span className="cs-pbadge">P{i + 1}</span>
            <span className="cs-role">{roles[i]}</span>
            <input
              value={n}
              maxLength={12}
              onChange={(e) => setNames((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
              aria-label={`Player ${i + 1} name`}
            />
          </label>
        ))}
        <span className="cs-vs mid">VS</span>
      </div>
    </SetupShell>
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
