import { useState } from "react";
import Icon from "../components/Icon";
import { BATS, BALLS, TRAILS, FX, KITS, THEMES, byId } from "../game/shop";
import { teamById } from "../game/teams";
import LoadoutPreview from "../components/LoadoutPreview";
import { levelInfo, dailyChallenge, todayKey, dailyReward } from "../game/progression";
import { store } from "../game/storage";
import { sfx } from "../game/audio";
import { useStore } from "../useStore";

const click = (fn) => () => {
  sfx.click();
  fn?.();
};

export function CoinChip({ coins }) {
  return (
    <span className="chip gold-border">
      <i className="coin" /> {coins}
    </span>
  );
}


const TABS = [
  { key: "bats", slot: "bat", label: "Bats", list: BATS, what: "Your bat, in every swing" },
  { key: "balls", slot: "ball", label: "Balls", list: BALLS, what: "The match ball, every delivery" },
  { key: "trails", slot: "trail", label: "Trails", list: TRAILS, what: "The streak behind the ball" },
  { key: "fx", slot: "fx", label: "Six FX", list: FX, what: "What happens when you hit a six" },
  { key: "kits", slot: "kit", label: "Kits", list: KITS, what: "Helmet, pads and gloves" },
  { key: "themes", slot: "theme", label: "Stadiums", list: THEMES, what: "Where every match is played" },
];


const FX_ICON = { confetti: "🎊", fireworks: "🎆", coins: "🪙", lightning: "⚡", rainbow: "🌈" };

function Preview({ kind, item }) {
  if (kind === "bats")
    return (
      <svg viewBox="0 0 60 90" className="preview" aria-hidden="true">
        {item.glow && <rect x="12" y="18" width="36" height="72" rx="12" fill={typeof item.glow === "string" ? item.glow : "rgba(255,224,102,0.4)"} />}
        <rect x="26" y="4" width="8" height="24" rx="3" fill={item.grip} stroke="#15120e" strokeWidth="2" />
        <rect x="18" y="24" width="24" height="60" rx="7" fill={item.body} stroke={item.edge} strokeWidth="3" />
        <line x1="30" y1="30" x2="30" y2="78" stroke={item.stripe} strokeWidth="4" />
        {item.stars && [36, 52, 68].map((y, i) => <circle key={y} cx={i % 2 ? 24 : 36} cy={y} r="2" fill="#fff" />)}
      </svg>
    );
  if (kind === "balls")
    return (
      <svg viewBox="0 0 90 60" className="preview" aria-hidden="true">
        {item.halo && <circle cx="45" cy="30" r="26" fill={item.halo} />}
        {item.flame && [0, 1, 2, 3, 4, 5].map((i) => <circle key={i} cx={45 + Math.cos(i) * 18} cy={30 + Math.sin(i) * 18} r="7" fill={i % 2 ? "#FFE066" : "#FF6A00"} />)}
        <circle cx="45" cy="30" r="18" fill={item.fill} stroke={item.rim} strokeWidth="3.5" />
        <ellipse cx="45" cy="30" rx="6" ry="16" fill="none" stroke={item.seam} strokeWidth="2.5" />
      </svg>
    );
  if (kind === "trails")
    return (
      <svg viewBox="0 0 90 60" className="preview" aria-hidden="true">
        {[0, 1, 2, 3, 4, 5].map((i) =>
          item.spark && i % 2 === 0 ? (
            <path key={i} d={`M${12 + i * 9} ${30 - (3 + i)}L${14 + i * 9} 30L${12 + i * 9} ${33 + i}L${10 + i * 9} 30Z`} fill={item.colors[i % item.colors.length]} />
          ) : (
            <circle key={i} cx={12 + i * 9} cy={30} r={2.5 + i * 1.3} fill={item.colors[i % item.colors.length]} opacity={0.35 + i * 0.1} />
          ),
        )}
        <circle cx="74" cy="30" r="11" fill="#E8364F" stroke="#fff" strokeWidth="2" />
      </svg>
    );
  if (kind === "fx")
    return (
      <span className="preview fx-preview" aria-hidden="true">
        {FX_ICON[item.id] ?? "✨"}
      </span>
    );
  if (kind === "kits") {
    const helmet = item.helmet ?? "#2A2FC9";
    return (
      <svg viewBox="0 0 90 60" className="preview" aria-hidden="true">
        <circle cx="45" cy="28" r="20" fill={helmet} stroke="#15120e" strokeWidth="3" />
        {item.flames && <path d="M28 36 L33 22 L38 34 L43 20 L48 34 L53 22 L58 36 Z" fill="#FFB52E" />}
        <path d="M27 24 A20 20 0 0 1 63 24" fill="none" stroke={item.stripe ?? "#FFB52E"} strokeWidth="4" />
        {item.shine && <ellipse cx="38" cy="18" rx="5" ry="3" fill="rgba(255,255,255,0.75)" />}
        <rect x="35" y="46" width="20" height="5" rx="2" fill="#15120e" />
        <circle cx="16" cy="44" r="7" fill={item.gloves ?? "#FFB52E"} stroke="#15120e" strokeWidth="2" />
        <circle cx="74" cy="44" r="7" fill={item.gloves ?? "#FFB52E"} stroke="#15120e" strokeWidth="2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 90 60" className="preview" aria-hidden="true">
      <defs>
        <linearGradient id={`sky-${item.id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={item.sky[0]} />
          <stop offset="1" stopColor={item.sky[1]} />
        </linearGradient>
      </defs>
      <rect width="90" height="34" fill={`url(#sky-${item.id})`} />
      {item.stars &&
        [
          [10, 6],
          [26, 11],
          [44, 5],
          [60, 10],
          [78, 7],
        ].map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.1" fill="#FFFFFF" opacity="0.85" />)}
      {item.sun && <circle cx="68" cy="14" r="7.5" fill="#FFF4C2" />}
      {item.arch === "space" && (
        <g>
          <circle cx="23" cy="14" r="5" fill="#9BE7FF" opacity="0.8" />
          <ellipse cx="23" cy="14" rx="9" ry="2.2" transform="rotate(-18 23 14)" fill="none" stroke="#FFE066" strokeWidth="1.2" />
        </g>
      )}
      {item.arch === "peaks" && <polygon points="0,28 16,13 30,26 48,10 66,26 80,14 90,28" fill="#E6F2FF" opacity="0.7" />}
      {item.arch === "dunes" && <path d="M0 28 Q22 17 45 25 T90 22 L90 30 L0 30 Z" fill="#E5A952" opacity="0.85" />}
      {item.arch === "skyline" && (
        <g fill="#0E1330">
          <rect x="6" y="13" width="10" height="16" />
          <rect x="19" y="8" width="9" height="21" />
          <rect x="62" y="10" width="11" height="19" />
          <rect x="75" y="15" width="9" height="14" />
        </g>
      )}
      {item.arch === "pavilion" && (
        <g fill="#F6F7FB" stroke="#0B0F3A" strokeWidth="1">
          <polygon points="10,27 20,17 30,27" />
          <rect x="41" y="14" width="8" height="13" />
          <polygon points="40,14 45,8 50,14" fill="#E8364F" />
          <polygon points="60,27 70,17 80,27" />
        </g>
      )}
      {item.arch === "arches" && (
        <g fill="#A95E42">
          {[8, 22, 60, 74].map((x) => (
            <path key={x} d={`M${x} 28 L${x} 20 A4 4 0 0 1 ${x + 8} 20 L${x + 8} 28 Z`} />
          ))}
        </g>
      )}
      {(item.arch === "coastal" || item.arch === "beach") && (
        <g>
          {item.arch === "beach" && <rect y="23" width="90" height="5" fill="#18C6E8" />}
          <path d="M14 28 Q16 20 15 16 M15 16 L9 14 M15 16 L21 15 M75 28 Q73 20 74 16 M74 16 L68 15 M74 16 L80 14" stroke="#165B33" strokeWidth="1.8" strokeLinecap="round" fill="none" />
        </g>
      )}
      {item.arch === "pagoda" && (
        <g fill="#2A1238">
          <path d="M8 26 L18 19 L28 26 Z" />
          <path d="M62 26 L72 19 L82 26 Z" />
          <circle cx="24" cy="24" r="4" fill="#FFB7C5" opacity="0.8" />
          <circle cx="66" cy="24" r="4" fill="#FFB7C5" opacity="0.8" />
        </g>
      )}
      {item.arch === "palace" && (
        <g fill="#FFE066">
          <path d="M12 27 Q18 14 24 27 Z" />
          <path d="M66 27 Q72 14 78 27 Z" />
        </g>
      )}
      {(item.arch === "dome" || item.arch === "space") && <path d="M2 28 Q45 4 88 28" fill="none" stroke={item.trim ?? "#3ED6B5"} strokeWidth="1.8" opacity="0.85" />}
      {item.lights && [14, 76].map((x) => <rect key={x} x={x - 5} y="6" width="10" height="4.5" rx="2" fill="#FFE066" />)}
      {item.snow && [8, 22, 40, 57, 70, 84].map((x, i) => <circle key={x} cx={x} cy={8 + ((i * 7) % 20)} r="1.5" fill="#fff" />)}
      {item.petals && [12, 31, 51, 68, 82].map((x, i) => <ellipse key={x} cx={x} cy={9 + ((i * 8) % 18)} rx="2" ry="1.2" transform={`rotate(25 ${x} 12)`} fill="#FFD1DC" />)}
      <rect y="26" width="90" height="8" fill={item.stands[1]} />
      <rect y="33" width="90" height="2" fill={item.cushion} />
      <rect y="35" width="90" height="25" fill={item.grass[0]} />
      {item.apron && <rect y="35" width="90" height="4" fill={item.apron} />}
      {item.turfPattern === "radial" ? (
        <ellipse cx="45" cy="48" rx="30" ry="11" fill="none" stroke={item.grass[1]} strokeWidth="4" opacity="0.7" />
      ) : (
        <>
          <rect y="42" width="90" height="7" fill={item.grass[1]} />
          {item.turfPattern === "checks" && [8, 26, 44, 62, 78].map((x) => <rect key={x} x={x} y="35" width="9" height="25" fill={item.grass[1]} opacity="0.35" />)}
        </>
      )}
      <polygon points="40,35 50,35 58,60 32,60" fill="#D8A96A" />
    </svg>
  );
}

export function Shop({ go }) {
  const { profile, settings } = useStore();
  const [tab, setTab] = useState("bats");
  const [pick, setPick] = useState(null); // item being looked at (may be locked)
  const [msg, setMsg] = useState(null);
  const [unlocked, setUnlocked] = useState(null);
  const t = TABS.find((x) => x.key === tab);
  const team = teamById(settings.team);
  const item = pick && t.list.some((x) => x.id === pick) ? t.list.find((x) => x.id === pick) : byId(t.list, profile.equipped[t.slot]);
  const owned = profile.owned[tab]?.includes(item.id);
  const equipped = profile.equipped[t.slot] === item.id;
  // the preview shows what you're looking at, even before you buy it
  const look = { ...profile.equipped, [t.slot]: item.id };

  const choose = (it) => {
    sfx.click();
    setPick(it.id);
    setMsg(null);
  };
  const action = () => {
    if (equipped) return;
    if (owned) {
      sfx.click();
      store.equip(t.slot, item.id);
      return;
    }
    if (profile.coins < item.price) {
      sfx.click();
      setMsg(`You need ${item.price - profile.coins} more coins. Win matches and finish missions to earn them!`);
      return;
    }
    if (store.buy(tab, item.id, item.price)) {
      sfx.win();
      store.equip(t.slot, item.id);
      setUnlocked({ item, tab: t });
    }
  };

  return (
    <div className="screen cs shop2">
      <div className="cs-main">
        <header className="cs-head">
          <button className="cs-back" aria-label="Back" onClick={click(() => go("menu"))}>
            <Icon name="back" size={20} />
          </button>
          <div>
            <h1>Shop</h1>
            <p>Earn coins from runs, wins and missions. Tap anything to preview it.</p>
          </div>
          <span className="shop-coins">
            <i className="cm-coins" /> {profile.coins}
          </span>
        </header>
        <div className="cs-tabs shop-tabs">
          {TABS.map((x) => {
            const fresh = x.list.some((it) => it.price > 0 && it.price <= profile.coins && !profile.owned[x.key]?.includes(it.id));
            return (
              <button
                key={x.key}
                className={tab === x.key ? "on" : ""}
                onClick={click(() => {
                  setTab(x.key);
                  setPick(null);
                  setMsg(null);
                })}
              >
                {x.label}
                {fresh && <i className="tab-dot" />}
              </button>
            );
          })}
        </div>
        <div className="shop2-grid">
          {t.list.map((it) => {
            const own = profile.owned[tab]?.includes(it.id);
            const on = profile.equipped[t.slot] === it.id;
            const sel = item.id === it.id;
            return (
              <button key={it.id} className={`shop2-card ${sel ? "sel" : ""} ${on ? "on" : ""} ${own ? "" : "locked"}`} onClick={() => choose(it)}>
                {on && (
                  <span className="cs-tick">
                    <Icon name="check" size={14} />
                  </span>
                )}
                <Preview kind={tab} item={it} />
                <b>{it.name}</b>
                {own ? (
                  <span className="shop2-tag own">{on ? "Equipped" : "Owned"}</span>
                ) : (
                  <span className={`shop2-tag price ${profile.coins >= it.price ? "" : "poor"}`}>
                    <i className="cm-coins" /> {it.price}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <aside className="cs-side shop2-side">
        <div className="shop2-preview">
          <LoadoutPreview look={look} colors={{ primary: team.primary, secondary: team.secondary }} />
          {!owned && <span className="try-tag">Preview</span>}
        </div>
        <div className="shop2-info">
          <small>{t.what}</small>
          <h2>{item.name}</h2>
          {item.blurb && <p>{item.blurb}</p>}
        </div>
        {msg && <p className="shop2-msg">{msg}</p>}
        <div className="cs-action">
          <button className={`cs-go ${equipped ? "done" : ""} ${!owned && profile.coins < item.price ? "poor" : ""}`} onClick={action} disabled={equipped}>
            {equipped ? (
              <>
                <Icon name="check" size={22} /> Equipped
              </>
            ) : owned ? (
              "Equip"
            ) : (
              <>
                Buy · <i className="cm-coins big" /> {item.price}
              </>
            )}
          </button>
        </div>
      </aside>

      {unlocked && (
        <div className="unlock-overlay" onClick={() => setUnlocked(null)}>
          <div className="confetti" aria-hidden="true">
            {Array.from({ length: 24 }, (_, i) => (
              <i key={i} style={{ "--i": i }} />
            ))}
          </div>
          <div className="unlock-card" onClick={(e) => e.stopPropagation()}>
            <small>Unlocked!</small>
            <div className="unlock-art">
              <Preview kind={unlocked.tab.key} item={unlocked.item} />
            </div>
            <h2>{unlocked.item.name}</h2>
            <p>Equipped. {unlocked.tab.what}: you’ll see it in your very next match.</p>
            <button className="cs-go" onClick={click(() => go("teams"))}>
              <Icon name="play" size={22} /> Try it now
            </button>
            <button className="ch-link center" onClick={click(() => setUnlocked(null))}>
              Keep shopping
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function Missions({ go, onDaily }) {
  const { profile } = useStore();
  const dc = dailyChallenge();
  const doneToday = profile.daily.lastWin === todayKey();
  const nextStreak = doneToday ? profile.daily.streak : profile.daily.streak + 1;
  return (
    <div className="screen cm comic">
      <header className="screen-head">
        <button className="btn-icon" aria-label="Back" onClick={click(() => go("menu"))}>
          <Icon name="back" />
        </button>
        <h1>Missions</h1>
        <span className="head-right">
          <CoinChip coins={profile.coins} />
        </span>
      </header>

      <div className={`daily-card ${doneToday ? "done" : ""}`}>
        <div>
          <small>Daily Challenge · {dc.key}</small>
          <h2>Chase {dc.target} in {dc.overs} overs</h2>
          <p>
            {doneToday
              ? `Done for today! Streak: ${profile.daily.streak} day${profile.daily.streak === 1 ? "" : "s"}. New challenge tomorrow.`
              : `Same challenge for every player today. First win: +${dailyReward(Math.max(1, nextStreak))} coins.`}
          </p>
        </div>
        <button className="btn btn-amber" onClick={click(onDaily)}>
          <Icon name="play" /> {doneToday ? "Play again" : "Play"}
        </button>
      </div>

      <h2 className="section-label">Missions</h2>
      <div className="missions">
        {profile.missions.map((m) => (
          <div key={m.id} className="mission">
            <div className="mission-top">
              <span>{m.text}</span>
              <span className="shop-tag price">
                <i className="coin" /> {m.reward}
              </span>
            </div>
            <div className="bar">
              <div style={{ width: `${(m.progress / m.n) * 100}%` }} />
            </div>
            <small>
              {m.progress} / {m.n}
            </small>
          </div>
        ))}
      </div>
      <p className="table-note">Finished missions pay out at the end of a match, and a new one takes its place.</p>

      <h2 className="section-label">Records</h2>
      <div className="stat-grid">
        <div className="stat">
          <Icon name="star" className="amber" />
          <b>{profile.endlessBest}</b>
          <span>Endless high score</span>
        </div>
        <div className="stat">
          <Icon name="flag" className="amber" />
          <b>{profile.daily.streak}</b>
          <span>Daily streak</span>
        </div>
        <div className="stat">
          <Icon name="bolt" className="amber" />
          <b>Lv {levelInfo(profile.xp).level}</b>
          <span>Player level</span>
        </div>
      </div>
    </div>
  );
}
