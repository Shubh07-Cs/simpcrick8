import { useState } from "react";
import Icon from "../components/Icon";
import { CLUBS, teamById, badgeOf } from "../game/teams";
import { DIFFICULTY } from "../game/engine";
import { store } from "../game/storage";
import { sfx } from "../game/audio";
import { useStore } from "../useStore";
import { decodeChallenge, nextFixture, partyTable, STAGE_NAME } from "../game/friends";
import { SetupShell, MatchOptions } from "./Screens";

const click = (fn) => () => {
  sfx.click();
  fn?.();
};

function Badge({ team, size = 44 }) {
  const txt = !team.mascot;
  return (
    <span
      className={`cs-badge ${txt ? "txt" : ""}`}
      style={{ width: size, height: size, background: team.primary, color: txt ? team.secondary : undefined }}
    >
      {badgeOf(team)}
    </span>
  );
}

/* ---------------- hub ---------------- */

export function FriendsHub({ go }) {
  const { party } = useStore();
  const partyLive = party && party.champion == null;
  return (
    <div className="screen cs fr">
      <div className="cs-main">
        <header className="cs-head">
          <button className="cs-back" aria-label="Back" onClick={click(() => go("menu"))}>
            <Icon name="back" size={20} />
          </button>
          <div>
            <h1>Play with friends</h1>
            <p>No account, no internet needed. Pick how you want to play.</p>
          </div>
        </header>
        <button className="cm-card fr-online" onClick={click(() => go("online"))}>
          <span className="cm-tile">
            <Icon name="tv" size={28} />
          </span>
          <span className="fr-live">● LIVE</span>
          <span className="fr-online-text">
            <h2>Online Room</h2>
            <p>Race friends on their own laptops or phones. Same balls, live scoreboard, emotes. Up to 8 players.</p>
          </span>
          <span className="cm-arrow dark big">
            <Icon name="forward" size={26} />
          </span>
        </button>
        <div className="fr-cards">
          <button className="cm-card fr-card fr-duel" onClick={click(() => go("duel"))}>
            <span className="cm-tile">
              <Icon name="groups" size={28} className="c-red" />
            </span>
            <span className="fr-tag">2 players · 1 device</span>
            <h2>Pass &amp; Play Duel</h2>
            <p>Player 1 bats and sets a target. Hand over the device, Player 2 chases it.</p>
          </button>
          <button className="cm-card fr-card fr-party" onClick={click(() => go(partyLive ? "partyHub" : "partySetup"))}>
            <span className="cm-tile">
              <Icon name="trophy" size={28} />
            </span>
            <span className="fr-tag">3–4 players · 1 device</span>
            <h2>Party Tournament</h2>
            <p>{partyLive ? "Continue your party: see the table and play the next game." : "League or knockout, points table, then a final. Pass the device around."}</p>
          </button>
          <button className="cm-card fr-card fr-code" onClick={click(() => go("challenge"))}>
            <span className="cm-tile">
              <Icon name="bolt" size={28} className="c-purple" />
            </span>
            <span className="fr-tag">Different devices</span>
            <h2>Challenge Code</h2>
            <p>Play, get a code, send it on WhatsApp. Your friend faces the exact same balls and tries to beat you.</p>
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- challenge codes ---------------- */

export function ChallengeScreen({ go, onSet, onAccept }) {
  const { settings } = useStore();
  const me = teamById(settings.team);
  const opp = teamById(settings.opp);
  const [code, setCode] = useState("");
  const c = code.replace(/[^0-9a-z]/gi, "").length >= 11 ? decodeChallenge(code) : null;
  const bad = code.replace(/[^0-9a-z]/gi, "").length >= 11 && !c;
  return (
    <SetupShell
      title="Challenge Code"
      sub="Same balls for both of you. Highest score wins."
      onBack={() => go("friends")}
      side={<MatchOptions settings={settings} />}
      action={
        <button className="cs-go" onClick={click(onSet)}>
          <Icon name="play" size={22} /> Play &amp; get code
        </button>
      }
    >
      <div className="ch-panels">
        <div className="ch-panel">
          <h2 className="cs-label">1 · Set a challenge</h2>
          <p>Bat one innings. At the end you get a code to send to your friend.</p>
          <div className="ch-match">
            <Badge team={me} />
            <b>{me.name}</b>
            <span className="cs-vs sm">VS</span>
            <Badge team={opp} />
            <b>{opp.name}</b>
          </div>
          <button className="ch-link" onClick={click(() => go("teams"))}>
            Change teams in Match Setup
          </button>
          <small>Overs and difficulty: pick them on the right.</small>
        </div>

        <div className="ch-panel">
          <h2 className="cs-label">2 · Got a code?</h2>
          <p>Type the code your friend sent you.</p>
          <input
            className={`ch-input ${bad ? "bad" : ""} ${c ? "ok" : ""}`}
            value={code}
            maxLength={16}
            placeholder="ABCD-EFGH-JKM"
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            aria-label="Challenge code"
          />
          {bad && <small className="ch-err">That code doesn’t look right. Check for typos.</small>}
          {c && (
            <div className="ch-preview">
              <span>
                Beat <b>{c.runs}</b>
                <small>
                  {" "}
                  ({c.runs}/{c.wkts}) · {c.overs} over{c.overs > 1 ? "s" : ""} · {DIFFICULTY[c.difficulty].label}
                </small>
              </span>
              <span className="ch-vs">
                vs {teamById(c.opp).name} bowling
              </span>
              <button className="cs-go small" onClick={click(() => onAccept(c))}>
                <Icon name="play" size={20} /> Accept challenge
              </button>
            </div>
          )}
        </div>
      </div>
    </SetupShell>
  );
}

/* ---------------- party tournament ---------------- */

const DEFAULT_TEAMS = ["tigers", "kings", "falcons", "panthers"];

export function PartySetup({ go, onStart }) {
  const { settings } = useStore();
  const [count, setCount] = useState(4);
  const [format, setFormat] = useState("league");
  const [players, setPlayers] = useState(DEFAULT_TEAMS.map((team, i) => ({ name: `Player ${i + 1}`, team })));
  const list = players.slice(0, count);
  const taken = (id, i) => list.some((p, j) => j !== i && p.team === id);
  const nextTeam = (i) => {
    const start = CLUBS.findIndex((t) => t.id === list[i].team);
    for (let k = 1; k <= CLUBS.length; k++) {
      const t = CLUBS[(start + k) % CLUBS.length];
      if (!taken(t.id, i)) return t.id;
    }
    return list[i].team;
  };
  const set = (i, patch) => setPlayers((prev) => prev.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const games = count === 4 ? (format === "league" ? 7 : 3) : 4;
  return (
    <SetupShell
      title="Party Tournament"
      sub={`${count} players on this device · ${games} games including the final`}
      onBack={() => go("friends")}
      side={<MatchOptions settings={settings} />}
      action={
        <button
          className="cs-go"
          onClick={click(() =>
            onStart(
              list.map((p, i) => ({ ...p, name: p.name.trim() || `Player ${i + 1}` })),
              format,
            ),
          )}
        >
          <Icon name="trophy" size={22} /> Start party
        </button>
      }
    >
      <div className="cs-pick-head">
        <h2 className="cs-label">Players</h2>
        <div className="cs-tabs">
          {[3, 4].map((n) => (
            <button key={n} className={count === n ? "on" : ""} onClick={click(() => setCount(n))}>
              {n} players
            </button>
          ))}
        </div>
      </div>
      <div className="pt-players">
        {list.map((p, i) => {
          const t = teamById(p.team);
          return (
            <div className="pt-player" key={i}>
              <button className="pt-team" onClick={click(() => set(i, { team: nextTeam(i) }))} aria-label="Change team">
                <Badge team={t} size={48} />
                <small>Tap to change</small>
              </button>
              <div className="pt-fields">
                <input
                  value={p.name}
                  maxLength={12}
                  onChange={(e) => set(i, { name: e.target.value })}
                  aria-label={`Player ${i + 1} name`}
                />
                <span>{t.name}</span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="cs-pick-head">
        <h2 className="cs-label">Format</h2>
      </div>
      <div className="pt-formats">
        <button className={`cs-row ${format === "league" || count === 3 ? "on purple" : ""}`} onClick={click(() => setFormat("league"))}>
          <b>League</b>
          <span>Everyone plays everyone · top 2 play the final</span>
        </button>
        <button
          className={`cs-row ${format === "knockout" && count === 4 ? "on purple" : ""}`}
          disabled={count === 3}
          onClick={click(() => setFormat("knockout"))}
        >
          <b>Knockout</b>
          <span>{count === 3 ? "Needs 4 players" : "Two semi-finals, then the final · quick"}</span>
        </button>
      </div>
    </SetupShell>
  );
}

export function PartyHub({ go, onPlay, onNew }) {
  const { party } = useStore();
  const [sureEnd, setSureEnd] = useState(false);
  if (!party) return null;
  const idx = nextFixture(party);
  const next = idx >= 0 ? party.fixtures[idx] : null;
  const P = party.players;
  const champ = party.champion != null ? P[party.champion] : null;
  const table = partyTable(party);
  const leagueLeft = party.fixtures.some((f) => f.stage === "league");

  return (
    <div className="screen cs">
      <div className="cs-main">
        <header className="cs-head">
          <button className="cs-back" aria-label="Back" onClick={click(() => go("friends"))}>
            <Icon name="back" size={20} />
          </button>
          <div>
            <h1>Party Tournament</h1>
            <p>
              {party.format === "league" ? "League + final" : "Knockout"} · {party.overs} over{party.overs > 1 ? "s" : ""} ·{" "}
              {DIFFICULTY[party.difficulty].label}
            </p>
          </div>
        </header>

        {champ ? (
          <div className="pt-next champ">
            <Badge team={teamById(champ.team)} size={64} />
            <div>
              <small>Champion</small>
              <h2>{champ.name} wins the party!</h2>
            </div>
            <Icon name="trophy" size={44} />
          </div>
        ) : (
          next && (
            <div className="pt-next">
              <small>
                Next up · {STAGE_NAME[next.stage]} · game {idx + 1} of {party.fixtures.length}
                {next.stage !== "final" && party.format === "league" ? " + final" : ""}
              </small>
              <div className="pt-vs">
                <span>
                  <Badge team={teamById(P[next.a].team)} size={52} />
                  <b>{P[next.a].name}</b>
                  <em>Bats first</em>
                </span>
                <span className="cs-vs">VS</span>
                <span>
                  <Badge team={teamById(P[next.b].team)} size={52} />
                  <b>{P[next.b].name}</b>
                  <em>Chases</em>
                </span>
              </div>
            </div>
          )
        )}

        <h2 className="cs-label">Games</h2>
        <div className="pt-fixtures">
          {party.fixtures.map((f, i) => (
            <div key={i} className={`pt-fix ${i === idx ? "now" : ""} ${f.res ? "done" : ""} ${f.stage}`}>
              <span className="pt-stage">{STAGE_NAME[f.stage]}</span>
              <span className={f.res?.winner === f.a ? "w" : ""}>
                {P[f.a].name} {f.res && <b>{f.res.a}</b>}
              </span>
              <i>v</i>
              <span className={f.res?.winner === f.b ? "w" : ""}>
                {f.res && <b>{f.res.b}</b>} {P[f.b].name}
              </span>
              {f.res?.how && <small>{f.res.how}</small>}
            </div>
          ))}
          {party.format === "league" && leagueLeft && !party.fixtures.some((f) => f.stage === "final") && (
            <div className="pt-fix final ghost">
              <span className="pt-stage">Final</span>
              <span>1st</span>
              <i>v</i>
              <span>2nd</span>
            </div>
          )}
        </div>
      </div>

      <aside className="cs-side">
        <h2 className="cs-label">{party.format === "league" ? "Table" : "Players"}</h2>
        <div className="pt-table">
          <div className="pt-row head">
            <span>#</span>
            <span>Player</span>
            <span>P</span>
            <span>W</span>
            <span>Pts</span>
          </div>
          {table.map((r, k) => (
            <div key={r.i} className={`pt-row ${champ && party.champion === r.i ? "gold" : ""}`}>
              <span>{k + 1}</span>
              <span className="pt-name">
                <Badge team={teamById(r.team)} size={26} />
                {r.name}
              </span>
              <span>{r.P}</span>
              <span>{r.W}</span>
              <b>{r.pts}</b>
            </div>
          ))}
        </div>
        <div className="cs-action">
          {champ ? (
            <>
              <button className="cs-go" onClick={click(onNew)}>
                <Icon name="replay" size={22} /> New party
              </button>
              <button className="ch-link center" onClick={click(() => go("menu"))}>
                Back to menu
              </button>
            </>
          ) : (
            <>
              <button className="cs-go" onClick={click(onPlay)}>
                <Icon name="play" size={22} /> Play game {idx + 1}
              </button>
              <button
                className="ch-link center"
                onClick={click(() => {
                  if (!sureEnd) return setSureEnd(true); // ask once: this throws away the results
                  store.setParty(null);
                  go("partySetup");
                })}
              >
                {sureEnd ? "Tap again to end the party (results are lost)" : "End this party & start over"}
              </button>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}


