import { useEffect, useState, useSyncExternalStore } from "react";
import Icon from "../components/Icon";
import { CLUBS, teamById, badgeOf } from "../game/teams";
import { DIFFICULTY, OVER_OPTIONS, matchRules } from "../game/engine";
import { sfx } from "../game/audio";
import { online, standings, EMOTES } from "../game/online";
import { tidyName, randomName } from "../game/names";

const click = (fn) => () => {
  sfx.click();
  fn?.();
};

export const useOnline = () => useSyncExternalStore(online.subscribe, online.get);

function Badge({ team, size = 40 }) {
  const t = teamById(team);
  const txt = !t.mascot;
  return (
    <span className={`cs-badge ${txt ? "txt" : ""}`} style={{ width: size, height: size, background: t.primary, color: txt ? t.secondary : undefined }}>
      {badgeOf(t)}
    </span>
  );
}

/* ---------------- emotes ---------------- */

export function EmoteBar({ compact = false }) {
  return (
    <div className={`ol-emotes ${compact ? "compact" : ""}`}>
      {EMOTES.map((e) => (
        <button key={e} onClick={() => online.emote(e)} aria-label={`Send ${e}`}>
          {e}
        </button>
      ))}
    </div>
  );
}

function EmoteBubble({ who }) {
  const { emotes } = useOnline();
  const e = [...emotes].reverse().find((x) => x.key === who);
  return e ? (
    <span key={e.id} className="ol-bubble">
      {e.e}
    </span>
  ) : null;
}

/* ---------------- live board (also shown over the match) ---------------- */

export function RaceBoard({ inMatch = false }) {
  const st = useOnline();
  const r = st.room;
  if (!r) return null;
  const rows = standings();
  const here = new Set(Object.values(st.players).map((p) => p.key));
  const waiting = (r.keys ?? []).filter((k) => here.has(k) && !rows.some((x) => x.key === k));
  const balls = matchRules(r.difficulty, r.overs).balls;
  return (
    <div className={`ol-board ${inMatch ? "in-match" : ""}`}>
      {inMatch && <div className="ol-board-head">Room {st.code?.toUpperCase()} · live</div>}
      {rows.map((x, i) => (
        <div key={x.key} className={`ol-line ${x.me ? "me" : ""} ${x.left ? "left" : ""}`}>
          <span className="ol-rank">{i + 1}</span>
          {!inMatch && <Badge team={x.team} size={30} />}
          <span className="ol-name">
            {x.name}
            {x.me ? " (you)" : ""}
            <EmoteBubble who={x.key} />
          </span>
          <b>
            {x.runs}
            <small>/{x.wkts}</small>
          </b>
          <span className="ol-balls">{x.left ? "left" : x.done ? "done" : `${x.balls}/${balls}`}</span>
        </div>
      ))}
      {waiting.map((k) => {
        const p = Object.values(st.players).find((q) => q.key === k);
        return (
          <div key={k} className="ol-line wait">
            <span className="ol-rank">–</span>
            <span className="ol-name">
              {p?.name ?? "Player"} <EmoteBubble who={k} />
            </span>
            <span className="ol-balls">getting ready…</span>
          </div>
        );
      })}
      {inMatch && <EmoteBar compact />}
    </div>
  );
}

/* ---------------- the online screen ---------------- */

export function OnlineScreen({ go, onRace }) {
  const st = useOnline();
  const [code, setCode] = useState("");
  const [nameDraft, setNameDraft] = useState(st.me.name);
  const host = online.isHost();
  const r = st.room;
  const players = Object.entries(st.players);
  const racer = r?.keys?.includes(st.me.key);

  useEffect(() => {
    online.connect();
  }, []);

  // a new round started and I'm in it: jump into the match
  useEffect(() => {
    if (r?.phase === "playing" && racer && st.playedRound !== r.round) {
      const mine = st.scores[st.me.key];
      if (!(mine?.round === r.round && mine.done)) onRace(r);
    }
  }, [r?.phase, r?.round, racer]); // eslint-disable-line react-hooks/exhaustive-deps

  const nameCheck = tidyName(nameDraft);
  const saveName = () => {
    if (nameCheck.ok) online.setProfile({ name: nameCheck.name });
  };
  const back = () => {
    if (st.status === "room") online.leave();
    else go("friends");
  };

  const shell = (title, sub, body, side) => (
    <div className="screen cs ol">
      <div className="cs-main">
        <header className="cs-head">
          <button className="cs-back" aria-label="Back" onClick={click(back)}>
            <Icon name="back" size={20} />
          </button>
          <div>
            <h1>{title}</h1>
            {sub && <p>{sub}</p>}
          </div>
          {online.local() && <span className="ol-local">LOCAL TEST MODE</span>}
        </header>
        {body}
      </div>
      {side && <aside className="cs-side">{side}</aside>}
    </div>
  );

  /* ----- connecting / error ----- */
  if (st.status === "idle" || st.status === "connecting")
    return shell(
      "Online Room",
      "Connecting…",
      <div className="ol-center">
        <div className="ol-spinner" />
        <p>Finding the online service…</p>
      </div>,
    );
  if (st.status === "error")
    return shell(
      "Online Room",
      null,
      <div className="ol-center">
        <p className="ol-err">{st.error}</p>
        <button className="cs-go small" onClick={click(() => online.connect())}>
          <Icon name="replay" size={20} /> Try again
        </button>
        <p className="ol-hint">You can still play Pass &amp; Play, Party Tournament or Challenge Codes without internet.</p>
      </div>,
    );

  /* ----- not in a room yet ----- */
  if (st.status !== "room" || !r) {
    const busy = st.status === "busy";
    return shell(
      "Online Room",
      "Race your friends live: everyone bats the same balls at the same time.",
      <>
        <div className="ol-profile">
          <button className="pt-team" onClick={click(() => online.setProfile({ team: CLUBS[(CLUBS.findIndex((t) => t.id === st.me.team) + 1) % CLUBS.length].id }))} aria-label="Change team">
            <Badge team={st.me.team} size={52} />
            <small>Tap to change</small>
          </button>
          <div className="pt-fields">
            <label className="ol-label">Your name</label>
            <div className="ol-name-row">
              <input
                value={nameDraft}
                maxLength={14}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={saveName}
                aria-label="Your name"
                className={nameDraft && !nameCheck.ok ? "bad" : ""}
              />
              <button
                className="ol-dice"
                aria-label="Random name"
                onClick={click(() => {
                  const n = randomName();
                  setNameDraft(n);
                  online.setProfile({ name: n });
                })}
              >
                🎲
              </button>
            </div>
            {nameDraft && !nameCheck.ok && <small className="ch-err">Pick a different name (2–14 letters, nothing rude).</small>}
          </div>
        </div>

        {st.error && <p className="ol-err small">{st.error}</p>}

        <div className="ol-actions">
          <button className="cm-card ol-act amber" disabled={busy || !nameCheck.ok} onClick={click(() => (saveName(), online.createRoom()))}>
            <span className="cm-tile">
              <Icon name="home" size={26} />
            </span>
            <h2>Create room</h2>
            <p>Get a code and share it with friends.</p>
          </button>
          <div className="cm-card ol-act sky">
            <span className="cm-tile">
              <Icon name="groups" size={26} />
            </span>
            <h2>Join with code</h2>
            <div className="ol-join">
              <input
                value={code}
                maxLength={8}
                placeholder="ABCD"
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                onKeyDown={(e) => e.key === "Enter" && code.length >= 3 && (saveName(), online.joinRoom(code))}
                aria-label="Room code"
              />
              <button className="cs-go small" disabled={busy || code.length < 3 || !nameCheck.ok} onClick={click(() => (saveName(), online.joinRoom(code)))}>
                Join
              </button>
            </div>
          </div>
          <button className="cm-card ol-act purple" disabled={busy || !nameCheck.ok} onClick={click(() => (saveName(), online.quickMatch()))}>
            <span className="cm-tile">
              <Icon name="bolt" size={26} className="c-purple" />
            </span>
            <h2>Quick match</h2>
            <p>Jump into any open room.</p>
          </button>
        </div>
        {st.lastRoom && (
          <button className="ch-link" disabled={busy} onClick={click(() => online.joinRoom(st.lastRoom))}>
            ↺ Rejoin your last room ({st.lastRoom.toUpperCase()})
          </button>
        )}
        {busy && <p className="ol-hint">Connecting to the room…</p>}
      </>,
    );
  }

  /* ----- in a room ----- */
  const everyoneReady = players.filter(([id]) => id !== st.leaderId).every(([, p]) => p.ready);
  const canStart = host && players.length >= 2 && everyoneReady;
  const rules = matchRules(r.difficulty, r.overs);
  const award = st.lastAward?.round === r.round ? st.lastAward : null;

  const settingsSide = (
    <>
      <h2 className="cs-label">Overs</h2>
      <div className="cs-list">
        {OVER_OPTIONS.map((o) => (
          <button key={o} className={`cs-row ${r.overs === o ? "on purple" : ""}`} disabled={!host} onClick={click(() => online.hostSettings({ overs: o }))}>
            <b>
              {o} Over{o > 1 ? "s" : ""}
            </b>
            <span>{matchRules(r.difficulty, o).balls} balls</span>
          </button>
        ))}
      </div>
      <h2 className="cs-label">Difficulty</h2>
      <div className="cs-list">
        {Object.entries(DIFFICULTY).map(([k, d]) => (
          <button key={k} className={`cs-row ${r.difficulty === k ? "on mint" : ""}`} disabled={!host} onClick={click(() => online.hostSettings({ difficulty: k }))}>
            <b>{d.label}</b>
            <span>{d.speedText} bowling</span>
          </button>
        ))}
      </div>
      {!host && <p className="ol-hint">The host picks the settings.</p>}
    </>
  );

  if (r.phase === "lobby")
    return shell(
      "Online Room",
      `Same balls for everyone · ${rules.balls} balls · ${rules.wickets} wickets`,
      <>
        <div className="ol-code">
          <div>
            <small>Room code</small>
            <b>{st.code?.toUpperCase()}</b>
          </div>
          <p>
            Friends open SimpCrick8 → <b>Friends</b> → <b>Online Room</b> → <b>Join with code</b>.
          </p>
        </div>
        <h2 className="cs-label">
          Players ({players.length}/8)
        </h2>
        <div className="ol-players">
          {players.map(([id, p]) => (
            <div key={id} className={`ol-player ${p.ready || id === st.leaderId ? "ready" : ""}`}>
              <Badge team={p.team} size={44} />
              <span className="ol-pname">
                {p.name}
                {id === st.myId && <em> (you)</em>}
                <EmoteBubble who={p.key} />
              </span>
              {id === st.leaderId ? <span className="ol-tag host">👑 Host</span> : <span className={`ol-tag ${p.ready ? "ok" : ""}`}>{p.ready ? "Ready" : "Not ready"}</span>}
            </div>
          ))}
          {players.length < 2 && <div className="ol-player ghost">Waiting for friends to join…</div>}
        </div>
        <EmoteBar />
      </>,
      <>
        {settingsSide}
        <div className="cs-action">
          {host ? (
            <button className="cs-go" disabled={!canStart} onClick={click(() => online.start())}>
              <Icon name="play" size={22} /> Start race
            </button>
          ) : (
            <button className={`cs-go ${st.me.ready ? "on" : ""}`} onClick={click(() => online.setReady(!st.me.ready))}>
              <Icon name={st.me.ready ? "check" : "play"} size={22} /> {st.me.ready ? "Ready!" : "I'm ready"}
            </button>
          )}
          {host && !canStart && <p className="ol-hint center">{players.length < 2 ? "Need at least 2 players." : "Waiting for everyone to be ready."}</p>}
          <button className="ch-link center" onClick={click(() => online.leave())}>
            Leave room
          </button>
        </div>
      </>,
    );

  const finished = r.phase === "results";
  const top = standings()[0];
  return shell(
    finished ? "Results" : "Race in progress",
    `Room ${st.code?.toUpperCase()} · round ${r.round} · ${rules.balls} balls`,
    <>
      {finished ? (
        <div className="pt-next champ">
          {top && <Badge team={top.team} size={60} />}
          <div>
            <small>Winner</small>
            <h2>{top ? `${top.name} · ${top.runs}/${top.wkts}` : "No scores"}</h2>
          </div>
          <Icon name="trophy" size={44} />
        </div>
      ) : (
        <div className="ol-wait">{racer ? "Nice batting! Waiting for the others to finish…" : "A race is on. Watch live: you'll play in the next round."}</div>
      )}
      <RaceBoard />
      <EmoteBar />
    </>,
    <>
      {award && (
        <div className="ol-award">
          <b>#{award.rank}</b>
          <span>
            +{award.award.coins} coins · +{award.award.xp} XP
          </span>
        </div>
      )}
      <div className="cs-action">
        {finished && host && (
          <>
            <button className="cs-go" onClick={click(() => online.rematch())}>
              <Icon name="replay" size={22} /> Rematch
            </button>
            <button className="ch-link center" onClick={click(() => online.backToLobby())}>
              Change settings
            </button>
          </>
        )}
        {finished && !host && <p className="ol-hint center">Waiting for the host to start a rematch…</p>}
        <button className="ch-link center" onClick={click(() => online.leave())}>
          Leave room
        </button>
      </div>
    </>,
  );
}
