import { useState } from "react";
import Icon from "../components/Icon";
import { CLUBS, COUNTRIES, teamById } from "../game/teams";
import { STAGES, STAGE_LABEL, nextMatch, standings } from "../game/tournament";
import { DIFFICULTY } from "../game/engine";
import { store } from "../game/storage";
import { sfx } from "../game/audio";
import { useStore } from "../useStore";
import { StadiumBackdrop, TeamBadge, MatchOptions } from "./Screens";

const click = (fn) => () => {
  sfx.click();
  fn?.();
};

export function TourSetup({ go, onStart }) {
  const { settings } = useStore();
  const me = teamById(settings.team);
  const [tab, setTab] = useState(me.country ? "countries" : "clubs");
  const list = tab === "clubs" ? CLUBS : COUNTRIES;
  return (
    <div className="screen select">
      <StadiumBackdrop />
      <header className="screen-head">
        <button className="btn-icon" aria-label="Back" onClick={click(() => go("menu"))}>
          <Icon name="back" />
        </button>
        <h1>Tournament</h1>
      </header>
      <p className="screen-sub">
        Group of 4 → top 2 reach the semi-final → win the final to lift the trophy. You will face {tab === "clubs" ? "clubs" : "countries"}.
      </p>
      <div className="pick-head">
        <h2 className="section-label inline">Choose your team</h2>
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
        {list.map((t) => (
          <button key={t.id} className={`team-card ${me.id === t.id ? "on" : ""}`} onClick={click(() => store.setSetting("team", t.id))}>
            <TeamBadge team={t} />
            <span className="team-card-name">{t.name}</span>
            <span className="swatches">
              <i style={{ background: t.primary }} />
              <i style={{ background: t.secondary }} />
            </span>
            {me.id === t.id && (
              <span className="tick">
                <Icon name="check" size={16} />
              </span>
            )}
          </button>
        ))}
      </div>
      <MatchOptions settings={settings} />
      <button
        className="btn btn-amber play"
        disabled={!list.some((t) => t.id === me.id)}
        onClick={click(onStart)}
      >
        <Icon name="trophy" /> START TOURNAMENT
      </button>
    </div>
  );
}

export function TourHub({ go, onPlay, onNew }) {
  const { tournament: t } = useStore();
  const [confirm, setConfirm] = useState(false);
  if (!t) return null;
  const me = teamById(t.team);
  const next = nextMatch(t);
  const table = standings(t);
  const stageIdx = t.stage === "champion" ? 3 : STAGES.indexOf(t.stage);
  const reached = t.stage === "out" ? Math.max(0, Math.min(2, t.played.length - 3)) : stageIdx;

  return (
    <div className="screen select">
      <StadiumBackdrop />
      <header className="screen-head">
        <button className="btn-icon" aria-label="Back" onClick={click(() => go("menu"))}>
          <Icon name="back" />
        </button>
        <h1>Tournament</h1>
      </header>

      <div className="path">
        {STAGES.map((s, i) => {
          const done = i < reached || t.stage === "champion";
          const cur = i === reached && t.stage !== "out" && t.stage !== "champion";
          const lost = t.stage === "out" && i === reached;
          return (
            <div key={s} className={`path-step ${done ? "done" : ""} ${cur ? "cur" : ""} ${lost ? "lost" : ""}`}>
              <span className="path-dot">{done ? <Icon name="check" size={16} /> : lost ? "✕" : i + 1}</span>
              <span>{STAGE_LABEL[s]}</span>
            </div>
          );
        })}
        <div className={`path-step ${t.stage === "champion" ? "done cur" : ""}`}>
          <span className="path-dot">
            <Icon name="trophy" size={16} />
          </span>
          <span>Trophy</span>
        </div>
      </div>

      {t.stage === "champion" && (
        <div className="tour-banner win">
          <Icon name="trophy" size={48} />
          <h2>CHAMPIONS!</h2>
          <p>{me.name} won the tournament.</p>
        </div>
      )}
      {t.stage === "out" && (
        <div className="tour-banner out">
          <h2>KNOCKED OUT</h2>
          <p>{t.played.length <= 3 ? "Didn't make the top 2 in the group." : `Lost in the ${t.played.length === 4 ? "semi-final" : "final"}.`}</p>
        </div>
      )}

      {next && (
        <div className="next-match">
          <small>{next.label}</small>
          <div className="next-vs">
            <div>
              <TeamBadge team={me} size={52} />
              <b>{me.name}</b>
            </div>
            <span className="vs">VS</span>
            <div>
              <TeamBadge team={teamById(next.opp)} size={52} />
              <b>{teamById(next.opp).name}</b>
            </div>
          </div>
          <span className="next-meta">
            {t.overs} over{t.overs > 1 ? "s" : ""} · {DIFFICULTY[t.difficulty].label}
          </span>
          <button className="btn btn-amber wide" onClick={click(onPlay)}>
            <Icon name="play" /> Play {next.stage === "league" ? "match" : STAGE_LABEL[next.stage]}
          </button>
        </div>
      )}

      <h2 className="section-label">Group table</h2>
      <table className="points">
        <thead>
          <tr>
            <th>#</th>
            <th className="l">Team</th>
            <th>P</th>
            <th>W</th>
            <th>L</th>
            <th>Pts</th>
          </tr>
        </thead>
        <tbody>
          {table.map((r, i) => (
            <tr key={r.id} className={`${r.id === t.team ? "me" : ""} ${i < 2 ? "q" : ""}`}>
              <td>{i + 1}</td>
              <td className="l">
                <span className="row-team">
                  <TeamBadge team={teamById(r.id)} size={26} />
                  {teamById(r.id).name}
                </span>
              </td>
              <td>{r.p}</td>
              <td>{r.w}</td>
              <td>{r.l}</td>
              <td>
                <b>{r.pts}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="table-note">Top 2 reach the semi-final.</p>

      {t.played.length > 0 && (
        <>
          <h2 className="section-label">Your results</h2>
          <ul className="history">
            {t.played.map((r, i) => (
              <li key={i}>
                <span>
                  {i < 3 ? `League ${i + 1}` : i === 3 ? "Semi-final" : "Final"} vs <b>{teamById(r.opp).name}</b>
                </span>
                <span className={`tag ${r.won ? "win" : "loss"}`}>{r.won ? "WIN" : "LOSS"}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="settings" style={{ marginTop: 16 }}>
        {next ? (
          confirm ? (
            <div className="confirm">
              <span>Quit this tournament?</span>
              <button className="btn btn-red" onClick={() => (store.setTournament(null), go("menu"))}>
                Yes, quit
              </button>
              <button className="btn btn-dark" onClick={() => setConfirm(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <button className="btn btn-dark wide" onClick={click(() => setConfirm(true))}>
              Quit tournament
            </button>
          )
        ) : (
          <button className="btn btn-amber wide" onClick={click(onNew)}>
            <Icon name="replay" /> New tournament
          </button>
        )}
      </div>
    </div>
  );
}
