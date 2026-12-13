import { useState } from "react";
import Icon from "../components/Icon";
import { BATS, TRAILS, THEMES } from "../game/shop";
import { levelInfo, dailyChallenge, todayKey, dailyReward } from "../game/progression";
import { store } from "../game/storage";
import { sfx } from "../game/audio";
import { useStore } from "../useStore";
import { StadiumBackdrop } from "./Screens";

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

export function LevelChip({ xp }) {
  const { level, into, need } = levelInfo(xp);
  return (
    <span className="chip level-chip">
      <b>Lv {level}</b>
      <span className="mini-bar">
        <i style={{ width: `${(into / need) * 100}%` }} />
      </span>
    </span>
  );
}

const TABS = [
  { key: "bats", slot: "bat", label: "Bats", list: BATS },
  { key: "trails", slot: "trail", label: "Ball trails", list: TRAILS },
  { key: "themes", slot: "theme", label: "Stadiums", list: THEMES },
];

function Preview({ kind, item }) {
  if (kind === "bats")
    return (
      <svg viewBox="0 0 60 90" className="preview" aria-hidden="true">
        <rect x="26" y="4" width="8" height="24" rx="3" fill={item.grip} />
        <rect x="18" y="24" width="24" height="60" rx="7" fill={item.body} stroke={item.edge} strokeWidth="3" />
        <line x1="30" y1="30" x2="30" y2="78" stroke={item.stripe} strokeWidth="4" />
      </svg>
    );
  if (kind === "trails")
    return (
      <svg viewBox="0 0 90 60" className="preview" aria-hidden="true">
        {item.colors.map((c, i) => (
          <circle key={i} cx={10 + i * (50 / Math.max(1, item.colors.length - 1))} cy={30} r={4 + i * 2} fill={c} opacity={0.5 + i * 0.08} />
        ))}
        {[0, 1, 2, 3].map((i) => (
          <circle key={`t${i}`} cx={14 + i * 12} cy={30} r={3 + i * 1.5} fill={item.colors[i % item.colors.length]} opacity={0.25 + i * 0.15} />
        ))}
        <circle cx="72" cy="30" r="11" fill="#E8364F" stroke="#fff" strokeWidth="2" />
      </svg>
    );
  return (
    <svg viewBox="0 0 90 60" className="preview" aria-hidden="true">
      <defs>
        <linearGradient id={`sky-${item.id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={item.sky[0]} />
          <stop offset="1" stopColor={item.sky[1]} />
        </linearGradient>
      </defs>
      <rect width="90" height="34" fill={`url(#sky-${item.id})`} />
      {item.sun && <circle cx="66" cy="16" r="8" fill="#FFF4C2" />}
      {item.lights && [14, 76].map((x) => <rect key={x} x={x - 5} y="6" width="10" height="5" rx="2" fill="#FFE066" />)}
      <rect y="26" width="90" height="8" fill={item.stands[1]} />
      <rect y="34" width="90" height="26" fill={item.grass[0]} />
      <rect y="42" width="90" height="7" fill={item.grass[1]} />
      <polygon points="40,34 50,34 58,60 32,60" fill="#D8A96A" />
    </svg>
  );
}

export function Shop({ go }) {
  const { profile } = useStore();
  const [tab, setTab] = useState("bats");
  const [flash, setFlash] = useState(null);
  const t = TABS.find((x) => x.key === tab);

  const act = (item) => {
    const owned = profile.owned[tab].includes(item.id);
    if (owned) {
      sfx.click();
      store.equip(t.slot, item.id);
      return;
    }
    if (profile.coins < item.price) {
      setFlash({ id: item.id, msg: `Need ${item.price - profile.coins} more coins` });
      return;
    }
    if (store.buy(tab, item.id, item.price)) {
      sfx.power();
      store.equip(t.slot, item.id);
      setFlash({ id: item.id, msg: "Unlocked!" });
    }
  };

  return (
    <div className="screen select">
      <StadiumBackdrop />
      <header className="screen-head">
        <button className="btn-icon" aria-label="Back" onClick={click(() => go("menu"))}>
          <Icon name="back" />
        </button>
        <h1>Shop</h1>
        <span className="head-right">
          <CoinChip coins={profile.coins} />
        </span>
      </header>
      <p className="screen-sub">Earn coins from runs, wins and missions. Unlocks show up in every match.</p>
      <div className="tabs wide-tabs">
        {TABS.map((x) => (
          <button key={x.key} className={tab === x.key ? "on" : ""} onClick={click(() => setTab(x.key))}>
            {x.label}
          </button>
        ))}
      </div>
      <div className="shop-grid">
        {t.list.map((item) => {
          const owned = profile.owned[tab].includes(item.id);
          const equipped = profile.equipped[t.slot] === item.id;
          const afford = profile.coins >= item.price;
          return (
            <button key={item.id} className={`shop-card ${equipped ? "on" : ""}`} onClick={() => act(item)}>
              <Preview kind={tab} item={item} />
              <b>{item.name}</b>
              {equipped ? (
                <span className="shop-tag equipped">
                  <Icon name="check" size={14} /> Equipped
                </span>
              ) : owned ? (
                <span className="shop-tag owned">Equip</span>
              ) : (
                <span className={`shop-tag price ${afford ? "" : "poor"}`}>
                  <i className="coin" /> {item.price}
                </span>
              )}
              {flash?.id === item.id && <span className="shop-flash">{flash.msg}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Missions({ go, onDaily }) {
  const { profile } = useStore();
  const dc = dailyChallenge();
  const doneToday = profile.daily.lastWin === todayKey();
  const nextStreak = doneToday ? profile.daily.streak : profile.daily.streak + 1;
  return (
    <div className="screen select">
      <StadiumBackdrop />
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
