import { useEffect, useRef, useState } from "react";
import { raceArt, stockAt, type ClickBatcher, type LogEntry, type MatchView } from "@clickerwars/core";
import { ActionDock, ActionPanel, Threats, type Act, type ActionProps } from "./ActionTiles.tsx";
import { Art } from "./Art.tsx";
import { Battlefield } from "./Battlefield.tsx";
import { CaveScene } from "./CaveScene.tsx";
import { Crystal } from "./Crystal.tsx";
import { DuelBar } from "./DuelBar.tsx";
import { HeroQuick } from "./HeroTiles.tsx";
import { useMatch, useNow, usePending } from "./hooks.ts";
import { formatName, gems, lengthName, perSecond, raceName, seconds } from "./names.ts";
import { RacePicker } from "./RacePicker.tsx";
import { fillWithBots, browserStorage, reportClicks, type Session } from "./session.ts";

export function MatchScreen({ session, id, onLeave }: { session: Session; id: number; onLeave: () => void }) {
  const { client, reader } = session;
  const live = useMatch(reader, id);
  const pending = usePending(client.queue);
  const clock = useNow(10);
  const batcher = client.clicker(id);
  const unseen = useUnseen(batcher);
  const [myId, setMyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [targetSeat, setTargetSeat] = useState<number | null>(null);
  // On a laptop the actions sit in a column on the right and both mines show
  // by default; on a phone the actions open from the dock.
  const [wide] = useState(() => typeof matchMedia !== "undefined" && matchMedia(wideQuery).matches);
  const revealed = useRef(false);
  const settled = useRef(false);

  useEffect(() => {
    reader.playerIdOf(session.address).then(setMyId).catch(() => undefined);
  }, [reader, session.address, live.view?.status]);

  // A read includes the clicks the chain credited before it started.
  useEffect(() => batcher.viewRead(live.readAt), [batcher, live.readAt]);

  const view = live.view;
  const t = clock + live.offset; // estimated block time
  const me = view?.players?.find((p) => p.playerId === myId) ?? null;
  const running = view?.status === "running";

  const act: Act = (fn) => {
    setError(null);
    fn()
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(live.refresh);
  };

  // Gems mined by hand leave with the next move (GameClient). When no move
  // comes, they are saved on their own before a minute is up, since a save
  // credits a minute of clicking at most, and a last time just before the end.
  // The number of clicks goes to the server, for statistics, never to the chain.
  const endAt = useRef(0);
  const offset = useRef(0);
  endAt.current = live.view?.endAt ?? 0;
  offset.current = live.offset;
  useEffect(() => {
    if (!running) return;
    let lastSaved = false;
    let reported = 0;
    let reportedAt = Date.now();
    const report = () => {
      if (batcher.clicks === reported) return;
      reported = batcher.clicks;
      reportedAt = Date.now();
      reportClicks(session, id, reported);
    };
    const save = () => {
      batcher.flush().catch(() => undefined).finally(live.refresh);
      report();
    };
    const timer = setInterval(() => {
      const left = endAt.current - (Date.now() / 1000 + offset.current);
      if (Date.now() - reportedAt >= saveEvery) report();
      if (batcher.counts.pending === 0) return;
      if (left <= lastSaveBeforeEnd && !lastSaved) {
        lastSaved = true;
        save();
      } else if (batcher.sinceLastSave >= saveEvery) {
        save();
      }
    }, 1000);
    return () => {
      clearInterval(timer);
      batcher.flush().catch(() => undefined);
      report();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, batcher]);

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

  const myStock = me ? stockAt(view, me, t) + unseen : 0;
  const enemies = (view.players ?? []).filter((p) => me && p.team !== me.team);
  const mate = (view.players ?? []).find((p) => me && p.team === me.team && p.seat !== me.seat) ?? null;
  const target = enemies.find((p) => p.seat === targetSeat) ?? enemies.find((p) => !p.surrendered) ?? enemies[0] ?? null;
  const actions: ActionProps | null = me ? { view, me, target, t, stock: myStock, act, session } : null;

  return (
    <div className="match with-dock cave">
      <CaveScene />
      <header className="match-head card">
        <button className="btn small" onClick={onLeave}>
          ← Lobby
        </button>
        <div className="match-title">
          <b>
            Match #{view.id} · {formatName(view.format)} · {lengthName(view.length)}
          </b>
          {view.ranked && <span className="chip">ranked</span>}
        </div>
        <Timer view={view} t={t} />
      </header>
      {pending.length > 0 && <p className="sending">Sending: {pending.map((p) => p.label).join(", ")}…</p>}
      {error && <p className="error banner">{error}</p>}

      {view.status === "settled" && <Results view={view} myId={myId} />}
      {view.status === "cancelled" && <p className="card center">This lobby closed before it filled.</p>}

      {view.status === "lobby" && me && (
        <div className="card">
          <h2>Waiting for players</h2>
          <p>
            Share the match number <b>#{view.id}</b>, or fill the empty seats with bots.
          </p>
          <h3>Your race</h3>
          <RacePicker
            value={client.chosenRace(id) ?? 0}
            onChange={(race) => {
              if (race !== client.chosenRace(id)) act(() => client.changeRace(id, race));
            }}
          />
          <p className="hint">You can change it until the lobby is full. Nobody sees it before.</p>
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

      {(view.status === "reveal" || view.status === "starting") && (
        <div className="card center get-ready">
          <h2>{view.status === "reveal" ? "Revealing races…" : `Get ready: ${seconds(view.startAt - t)}`}</h2>
          <p>The match starts as soon as every race is revealed.</p>
        </div>
      )}

      {(running || view.status === "ended" || view.status === "starting") && me && actions && (
        <div className="play-layout">
          <div className="play-col">
            <HowToPlay />
            {enemies.length > 1 && (
              <div className="row target-picker">
                <span className="hint">Looking at:</span>
                <div className="segmented">
                  {enemies.map((e) => (
                    <button key={e.seat} className={target?.seat === e.seat ? "on" : ""} onClick={() => setTargetSeat(e.seat)}>
                      {e.name || `Player #${e.playerId}`}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <DuelBar view={view} me={me} opponent={target} t={t} myStock={myStock} />
            <Threats {...actions} />
            <Crystal view={view} mySeat={me.seat} stock={myStock} gain={me.clickGain} onMine={running ? () => batcher.click(me.clickGain) : undefined} />
            <HeroQuick {...actions} />
            {mate && (
              <p className="hint center">
                Teammate {mate.name || `Player #${mate.playerId}`}: {gems(stockAt(view, mate, t))} gems, {perSecond(running ? mate.rate : 0)}
                {mate.surrendered && " (surrendered)"}
              </p>
            )}
            <details className="card field-toggle" open={wide || undefined}>
              <summary>See both mines</summary>
              <Battlefield view={view} me={me} opponent={target} t={t} myStock={myStock} />
            </details>
            <Journal view={view} myId={myId} />
            {!me.surrendered && running && (
              <p className="center">
                <button
                  className="btn ghost small"
                  onClick={() => {
                    if (confirm("Give up? It counts as a loss.")) act(() => client.surrender(view.id));
                  }}
                >
                  Surrender
                </button>
              </p>
            )}
            {me.surrendered && <p className="hint center">You surrendered; waiting for your teammate.</p>}
          </div>
          <ActionPanel {...actions} />
          <ActionDock {...actions} />
        </div>
      )}
    </div>
  );
}

/** Mined gems are saved on their own when no move carried them for this long, in milliseconds: under the minute a save can credit. */
const saveEvery = 50_000;
/** Seconds before the end of the last save of mined gems. */
const lastSaveBeforeEnd = 6;

/** The width from which the match screen uses the laptop layout. Keep in sync with styles.css. */
const wideQuery = "(min-width: 1024px)";

function useUnseen(batcher: ClickBatcher): number {
  const [n, setN] = useState(batcher.unseen);
  useEffect(() => batcher.subscribe(() => setN(batcher.unseen)), [batcher]);
  return n;
}

function Timer({ view, t }: { view: MatchView; t: number }) {
  let text = "";
  switch (view.status) {
    case "lobby":
      text = `Lobby closes in ${seconds(view.lobbyDeadline - t)}`;
      break;
    case "reveal":
      text = "Revealing races";
      break;
    case "starting":
      text = `Starts in ${seconds(view.startAt - t)}`;
      break;
    case "running":
      text = `⏱ ${seconds(view.endAt - t)}`;
      break;
    case "ended":
      text = "Time is up";
      break;
    case "settled":
      text = "Finished";
      break;
  }
  return <div className={`timer ${view.status === "running" && view.endAt - t < 30 ? "hurry" : ""}`}>{text}</div>;
}

const howToKey = "clickerwars.howToPlay.closed";

function HowToPlay() {
  const [open, setOpen] = useState(() => browserStorage.get(howToKey) !== "1");
  if (!open) {
    return (
      <p className="center">
        <button className="btn ghost small" onClick={() => setOpen(true)}>
          How to play?
        </button>
      </p>
    );
  }
  return (
    <section className="card how-to">
      <h3>How to play</h3>
      <ol>
        <li>
          <b>Tap the crystal</b> to mine gems by hand.
        </li>
        <li>
          <b>Build</b> in the actions: buildings mine gems for you every second, and 10 of the same kind mine twice as
          much.
        </li>
        <li>
          <b>Hire up to 3 heroes</b> (Heroes): each one helps all the time. Tap its round button under the crystal to fire
          its active.
        </li>
        <li>
          <b>Attack</b> your opponent with rats and raids. When one comes at you, a red bar tells you how to{" "}
          <b>defend</b>.
        </li>
        <li>
          When time runs out, <b>the player with the most gems wins</b>. Spent gems do not count!
        </li>
      </ol>
      <button
        className="btn small"
        onClick={() => {
          browserStorage.set(howToKey, "1");
          setOpen(false);
        }}
      >
        Got it
      </button>
    </section>
  );
}

function Journal({ view, myId }: { view: MatchView; myId: number | null }) {
  const log = view.log ?? [];
  if (log.length === 0) return null;
  const isMe = (i: number) => view.players?.[i]?.playerId === myId;
  const name = (i: number) => {
    const s = view.players?.[i];
    return s ? s.name || `Player #${s.playerId}` : "?";
  };
  // "You" / "you" / "Your" / "your", or the player's name.
  const subject = (i: number) => (isMe(i) ? "You" : name(i));
  const object = (i: number) => (isMe(i) ? "you" : name(i));
  const owner = (i: number, start = false) => (isMe(i) ? (start ? "Your" : "your") : `${name(i)}'s`);
  const describe = (l: LogEntry, bounced: boolean) => {
    switch (l.what) {
      case "rats":
        if (bounced) return `The rats bounced back: they eat ${perSecond(l.amount)} of ${owner(l.to)} mining, for ${object(l.from)}.`;
        return `${owner(l.from, true)} rats are eating ${owner(l.to)} mining: ${perSecond(l.amount)} for a while.`;
      case "rats_blocked":
        return `${owner(l.to, true)} ferret caught ${owner(l.from)} rats.`;
      case "raid":
        if (bounced) return `The raid bounced back: ${subject(l.from)} stole ${gems(l.amount)} gems from ${object(l.to)}.`;
        return `${subject(l.from)} raided ${object(l.to)} and stole ${gems(l.amount)} gems.`;
      case "raid_blocked":
        return `${subject(l.to)} ${isMe(l.to) ? "were" : "was"} safe from ${owner(l.from)} raid.`;
      case "returned":
        return `${owner(l.to, true)} Sentinel sent ${owner(l.from)} attack back.`;
      case "hunt":
        return `${owner(l.from, true)} ferrets drove out ${perSecond(l.amount)} of rats.`;
      case "surrender":
        return `${subject(l.from)} surrendered.`;
    }
  };
  return (
    <section className="card journal-card">
      <h4>What happened</h4>
      <ul className="journal">
        {log
          .map((l, i) => {
            // An attack sent back by a Sentinel follows its "returned" entry.
            const before = log[i - 1];
            return describe(l, before?.what === "returned" && before.at === l.at);
          })
          .reverse()
          .slice(0, 6)
          .map((text, i) => (
            <li key={i}>{text}</li>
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
      <h2>{view.winner === -1 ? "Draw" : mine ? (won ? "Victory! 🎉" : "Defeat") : `Team ${(view.winner ?? 0) + 1} wins`}</h2>
      {view.forfeitTeam >= 0 && <p className="hint">Team {view.forfeitTeam + 1} surrendered.</p>}
      <table>
        <thead>
          <tr>
            <th>Player</th>
            <th>Team</th>
            <th>Race</th>
            <th>Gems</th>
            <th>Rating</th>
          </tr>
        </thead>
        <tbody>
          {view.summary?.map((p) => (
            <tr key={p.playerId} className={p.playerId === myId ? "me" : ""}>
              <td>{p.playerId === myId ? "You" : p.name || `Player #${p.playerId}`}</td>
              <td>{p.team + 1}</td>
              <td className="who">
                <Art name={raceArt[p.race as keyof typeof raceArt]} size={28} />
                {raceName(p.race)}
              </td>
              <td>{gems(p.score)}</td>
              <td>{view.ranked ? (p.eloDelta > 0 ? `+${p.eloDelta}` : p.eloDelta) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
