import { useEffect, useRef, useState } from "react";
import {
  AttackKind,
  Building,
  stockAt,
  type IncomingAttack,
  type LogEntry,
  type MatchView,
  type SeatView,
} from "@clickerwars/core";
import { useMatch, useNow, usePending } from "./hooks.ts";
import { attackNames, buildings, gems, formatName, lengthName, perSecond, raceName, seconds } from "./names.ts";
import { RacePicker } from "./RacePicker.tsx";
import { fillWithBots, type Session } from "./session.ts";

export function MatchScreen({ session, id, onLeave }: { session: Session; id: number; onLeave: () => void }) {
  const { client, reader } = session;
  const live = useMatch(reader, id);
  const pending = usePending(client.queue);
  const clock = useNow(10);
  const [myId, setMyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const revealed = useRef(false);
  const settled = useRef(false);

  useEffect(() => {
    reader.playerIdOf(session.address).then(setMyId).catch(() => undefined);
  }, [reader, session.address, live.view?.status]);

  const view = live.view;
  const t = clock + live.offset; // estimated block time
  const me = view?.players?.find((p) => p.playerId === myId) ?? null;

  const act = (fn: () => Promise<unknown>) => {
    setError(null);
    fn()
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(live.refresh);
  };

  // Reveal the race as soon as the lobby is full, and settle at the end.
  useEffect(() => {
    if (!view || !me) return;
    if (view.status === "reveal" && !me.revealed && !revealed.current && client.chosenRace(id) !== null) {
      revealed.current = true;
      act(() => client.revealRace(id));
    }
    if (view.status === "ended" && !settled.current) {
      settled.current = true;
      act(() => client.settle(id));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.status, me?.revealed]);

  if (!view) return <p className="center">{live.error ?? "Loading the match…"}</p>;

  return (
    <div className="match">
      <div className="match-head card">
        <button className="btn" onClick={onLeave}>
          ← Lobby
        </button>
        <h2>
          Match #{view.id} · {formatName(view.format)} · {lengthName(view.length)}
          {view.ranked && <span className="chip">ranked</span>}
        </h2>
        <StatusLine view={view} t={t} />
        {pending.length > 0 && <span className="chip pending">Sending: {pending.map((p) => p.label).join(", ")}</span>}
      </div>
      {error && <p className="error banner">{error}</p>}

      {view.status === "settled" ? (
        <Results view={view} myId={myId} />
      ) : (
        <>
          {view.status === "lobby" && me && (
            <div className="card">
              <p className="center">
                Waiting for players. Share the match number: <b>#{view.id}</b>
              </p>
              <h3>Your race</h3>
              <RacePicker
                value={client.chosenRace(id) ?? 0}
                onChange={(race) => {
                  if (race !== client.chosenRace(id)) act(() => client.changeRace(id, race));
                }}
              />
              <p className="hint">Change it as often as you like until the lobby is full. It stays secret until then.</p>
              <div className="row">
                <button className="btn primary" disabled={pending.length > 0} onClick={() => act(() => fillWithBots(id))}>
                  Fill with bots
                </button>
                <button className="btn" disabled={pending.length > 0} onClick={() => act(() => client.leaveMatch(id))}>
                  Leave
                </button>
              </div>
            </div>
          )}
          <Incoming view={view} t={t} myId={myId} />
          <div className="boards">
            {view.players?.map((seat) =>
              seat.playerId === myId ? (
                <MyBoard key={seat.seat} view={view} seat={seat} t={t} busy={pending.length > 0} act={act} session={session} />
              ) : (
                <OpponentBoard key={seat.seat} view={view} seat={seat} me={me} t={t} busy={pending.length > 0} act={act} session={session} />
              ),
            )}
          </div>
          <Journal view={view} />
        </>
      )}
    </div>
  );
}

function StatusLine({ view, t }: { view: MatchView; t: number }) {
  switch (view.status) {
    case "lobby":
      return <p className="status">Lobby · closes in {seconds(view.lobbyDeadline - t)}</p>;
    case "reveal":
      return <p className="status">Revealing races · {seconds(view.revealDeadline - t)} left</p>;
    case "starting":
      return <p className="status big-status">Starts in {seconds(view.startAt - t)}</p>;
    case "running":
      return <p className="status big-status">{seconds(view.endAt - t)} left</p>;
    case "ended":
      return <p className="status">Time is up · settling…</p>;
    case "cancelled":
      return <p className="status">Cancelled</p>;
    default:
      return null;
  }
}

interface BoardProps {
  view: MatchView;
  seat: SeatView;
  t: number;
  busy: boolean;
  act: (fn: () => Promise<unknown>) => void;
  session: Session;
}

function MyBoard({ view, seat, t, busy, act, session }: BoardProps) {
  const { client } = session;
  const running = view.status === "running";
  const stock = stockAt(view, seat, t);
  const hidden = t < seat.hideUntil;
  const canSpend = running && !busy && !hidden;
  const rushIn = seat.rushReadyAt - t;
  const shelterIn = seat.hideReadyAt - t;

  return (
    <section className="card board mine">
      <header>
        <h3>
          You · {seat.race >= 0 ? raceName(seat.race) : `${raceName(client.chosenRace(view.id) ?? -1)} (secret)`}
        </h3>
        <span className="chip">Team {seat.team + 1}</span>
      </header>
      <div className="stock">
        <span className="stock-value">{gems(stock)}</span>
        <span className="stock-unit">gems</span>
        <span className="rate">{perSecond(running ? seat.rate : 0)}</span>
      </div>
      <button className="btn rush" disabled={!running || busy || rushIn > 0} onClick={() => act(() => client.rush(view.id))}>
        {rushIn > 0 ? `Rush in ${seconds(rushIn)}` : `Rush +${gems(seat.rushGain)}`}
      </button>

      <h4>Buildings</h4>
      <div className="buildings">
        {buildings.map((b) => {
          const cost = seat.nextCost[b.building] ?? 0;
          return (
            <button
              key={b.building}
              className="building"
              disabled={!canSpend || stock < cost}
              onClick={() => act(() => client.build(view.id, b.building))}
            >
              <span className="b-name">
                {b.name} <b>×{seat.buildings[b.building] ?? 0}</b>
              </span>
              <span className="b-prod">{b.produces}</span>
              <span className="b-cost">{gems(cost)} 💎</span>
            </button>
          );
        })}
      </div>

      <h4>Defenses</h4>
      <div className="row">
        <button className="btn" disabled={!canSpend || stock < seat.ferretCost} onClick={() => act(() => client.buyFerret(view.id))}>
          Ferret ({gems(seat.ferretCost)}) · {seat.ferrets} owned
        </button>
        <button className="btn" disabled={!running || busy || shelterIn > 0} onClick={() => act(() => client.hide(view.id))}>
          {hidden ? `Hidden ${seconds(seat.hideUntil - t)}` : shelterIn > 0 ? `Hide in ${seconds(shelterIn)}` : "Hide"}
        </button>
      </div>
      {t < seat.raidShieldUntil && <p className="hint">Raid shield for {seconds(seat.raidShieldUntil - t)}.</p>}
      {hidden && <p className="hint">Hidden: raids steal nothing, and you cannot spend.</p>}
      <Effects seat={seat} t={t} />

      {["reveal", "starting", "running"].includes(view.status) && !seat.surrendered && (
        <button
          className="btn ghost"
          disabled={busy}
          onClick={() => {
            if (confirm("Surrender? It counts as a loss.")) act(() => client.surrender(view.id));
          }}
        >
          Surrender
        </button>
      )}
      {seat.surrendered && <p className="hint">You surrendered; waiting for your teammate.</p>}
      <Buildings0 seat={seat} />
    </section>
  );
}

function OpponentBoard({ view, seat, me, t, busy, act, session }: BoardProps & { me: SeatView | null }) {
  const { client } = session;
  const running = view.status === "running";
  const enemy = me !== null && me.team !== seat.team;
  const myStock = me ? stockAt(view, me, t) : 0;
  const canSpend = running && !busy && me !== null && t >= me.hideUntil;
  return (
    <section className={`card board ${enemy ? "enemy" : "ally"}`}>
      <header>
        <h3>
          {seat.name || `Player #${seat.playerId}`} · {raceName(seat.race)}
        </h3>
        <span className="chip">Team {seat.team + 1}</span>
      </header>
      <div className="stock small">
        <span className="stock-value">{gems(stockAt(view, seat, t))}</span>
        <span className="stock-unit">gems</span>
        <span className="rate">{perSecond(running ? seat.rate : 0)}</span>
      </div>
      <p className="hint">
        {buildings
          .map((b) => `${b.name} ×${seat.buildings[b.building] ?? 0}`)
          .join(" · ")}
        {seat.ferrets > 0 && ` · ${seat.ferrets} Ferret`}
        {t < seat.hideUntil && " · hidden"}
        {seat.surrendered && " · surrendered"}
      </p>
      {enemy && me && (
        <div className="row">
          {[AttackKind.Rats, AttackKind.Raid].map((kind) => {
            const cost = me.attackCost[kind] ?? 0;
            const wait = (me.attackReadyAt[kind] ?? 0) - t;
            return (
              <button
                key={kind}
                className="btn attack"
                disabled={!canSpend || myStock < cost || wait > 0 || me.inFlight >= 2}
                onClick={() => act(() => client.attack(view.id, seat.seat, kind))}
              >
                {wait > 0 ? `${attackNames[kind]} in ${seconds(wait)}` : `${attackNames[kind]} (${gems(cost)})`}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

function Effects({ seat, t }: { seat: SeatView; t: number }) {
  const active = seat.effects.filter((e) => e.start <= t && t < e.end);
  if (active.length === 0) return null;
  return (
    <ul className="effects">
      {active.map((e, i) => (
        <li key={i} className={e.delta < 0 ? "bad" : "good"}>
          {e.delta < 0 ? "Rats are eating" : "Your rats bring"} {perSecond(Math.abs(e.delta))} · {seconds(e.end - t)}
        </li>
      ))}
    </ul>
  );
}

/** Keeps the Burrow visible in the counts: everyone owns one. */
function Buildings0({ seat }: { seat: SeatView }) {
  return <p className="hint">Burrow ×{seat.buildings[Building.Burrow] ?? 1} · +1 / s</p>;
}

function Incoming({ view, t, myId }: { view: MatchView; t: number; myId: number | null }) {
  const list = view.incoming ?? [];
  if (list.length === 0) return null;
  const seatName = (i: number) => {
    const s = view.players?.[i];
    if (!s) return "?";
    return s.playerId === myId ? "you" : s.name || `Player #${s.playerId}`;
  };
  return (
    <div className="incoming">
      {list.map((a: IncomingAttack) => {
        const atMe = view.players?.[a.to]?.playerId === myId;
        return (
          <div key={a.id} className={`alert ${atMe ? "danger" : ""}`}>
            <b>{attackNames[a.kind]}</b> from {seatName(a.from)} to {seatName(a.to)} · lands in {seconds(a.arriveAt - t)}
            {atMe && (a.kind === AttackKind.Rats ? " — a Ferret stops it" : " — Hide or Strongboxes protect you")}
          </div>
        );
      })}
    </div>
  );
}

function Journal({ view }: { view: MatchView }) {
  const log = view.log ?? [];
  if (log.length === 0) return null;
  const name = (i: number) => {
    const s = view.players?.[i];
    return s ? s.name || `Player #${s.playerId}` : "?";
  };
  const describe = (l: LogEntry) => {
    switch (l.what) {
      case "rats":
        return `Rats from ${name(l.from)} divert ${perSecond(l.amount)} from ${name(l.to)}.`;
      case "rats_blocked":
        return `A ferret of ${name(l.to)} stopped the rats of ${name(l.from)}.`;
      case "raid":
        return `${name(l.from)} raided ${name(l.to)} for ${gems(l.amount)} gems.`;
      case "raid_blocked":
        return `${name(l.to)} was protected from the raid of ${name(l.from)}.`;
      case "surrender":
        return `${name(l.from)} surrendered.`;
    }
  };
  return (
    <section className="card">
      <h4>Journal</h4>
      <ul className="journal">
        {[...log].reverse().slice(0, 8).map((l, i) => (
          <li key={i}>{describe(l)}</li>
        ))}
      </ul>
    </section>
  );
}

function Results({ view, myId }: { view: MatchView; myId: number | null }) {
  const mine = view.summary?.find((p) => p.playerId === myId);
  const won = mine && view.winner === mine.team;
  return (
    <section className="card results">
      <h2>{view.winner === -1 ? "Draw" : mine ? (won ? "Victory!" : "Defeat") : `Team ${(view.winner ?? 0) + 1} wins`}</h2>
      {view.forfeitTeam >= 0 && <p className="hint">Team {view.forfeitTeam + 1} surrendered.</p>}
      <table>
        <thead>
          <tr>
            <th>Player</th>
            <th>Team</th>
            <th>Race</th>
            <th>Score</th>
            <th>Rating</th>
          </tr>
        </thead>
        <tbody>
          {view.summary?.map((p) => (
            <tr key={p.playerId} className={p.playerId === myId ? "me" : ""}>
              <td>{p.playerId === myId ? "You" : p.name || `Player #${p.playerId}`}</td>
              <td>{p.team + 1}</td>
              <td>{raceName(p.race)}</td>
              <td>{gems(p.score)}</td>
              <td>{view.ranked ? (p.eloDelta > 0 ? `+${p.eloDelta}` : p.eloDelta) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
