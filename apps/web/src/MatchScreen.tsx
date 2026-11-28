import { useEffect, useRef, useState } from "react";
import { Format, raceArt, stockAt, type ClickBatcher, type LogEntry, type MatchView, type SeatView } from "@clickerwars/core";
import { ActionDock, Threats, type Act, type ActionProps } from "./ActionTiles.tsx";
import { ArenaMoment, ArenaView } from "./ArenaView.tsx";
import { Art } from "./Art.tsx";
import { CaveScene } from "./CaveScene.tsx";
import { Crystal } from "./Crystal.tsx";
import { HeroQuick } from "./HeroTiles.tsx";
import { useMatch, useNow, usePending } from "./hooks.ts";
import { formatName, gems, lengthName, perSecond, seconds } from "./names.ts";
import { RacePicker } from "./RacePicker.tsx";
import { Results } from "./Results.tsx";
import { fillWithBots, reportClicks, type Session } from "./session.ts";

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
  const [menu, setMenu] = useState(false);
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
  // comes, they are saved on their own before they are a minute old, since
  // the chain banks a minute of clicking at most, and a last time once time is up:
  // the chain takes them for 10 more seconds, so the clicks of the last
  // seconds count. The number of clicks goes to the server, for statistics,
  // never to the chain.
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
      if (left <= 0 && !lastSaved) {
        lastSaved = true;
        save();
      } else if (left > 0 && batcher.pendingAge >= saveEvery) {
        save();
      }
    }, 500);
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
    // Settle once the 10 seconds left for the last mined gems are over.
    if (view.status === "ended" && !settled.current) {
      settled.current = true;
      const wait = Math.max(0, (view.endAt + view.mineGrace + 1 - (Date.now() / 1000 + live.offset)) * 1000);
      const timer = setTimeout(() => act(() => client.settle(id)), wait);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.status, me?.revealed]);

  if (!view) return <p className="center">{live.error ?? "Loading the match…"}</p>;

  const myStock = me ? stockAt(view, me, t) + unseen : 0;
  const players = view.players ?? [];
  const enemies = players.filter((p) => me && p.team !== me.team);
  const mate = players.find((p) => me && p.team === me.team && p.seat !== me.seat) ?? null;
  const target = enemies.find((p) => p.seat === targetSeat) ?? enemies.find((p) => !p.surrendered) ?? enemies[0] ?? null;
  const actions: ActionProps | null = me ? { view, me, target, t, stock: myStock, act, session } : null;
  const playing = running || view.status === "ended" || view.status === "starting";
  const sending = pending.length > 0 && <p className="sending">Sending: {pending.map((p) => p.label).join(", ")}…</p>;
  const failed = error && <p className="error banner">{error}</p>;

  // The match itself: the arena, then the scores, the alerts and the dock.
  if (playing && me && actions) {
    const stockOf = (p: SeatView) => (p.seat === me.seat ? myStock : stockAt(view, p, t));
    const team = (inMine: boolean) => players.filter((p) => (p.team === me.team) === inMine).reduce((n, p) => n + stockOf(p), 0);
    const ours = team(true), theirs = team(false);
    const weLead = ours >= theirs;
    const duo = view.format === Format.Teams;
    const rival = target ? target.name || `Player #${target.playerId}` : "Them";
    const lead = Math.abs(ours - theirs) < 1 ? "Tied" : weLead ? `${duo ? "Your team leads" : "You lead"} +${gems(ours - theirs)}` : `${duo ? "They lead" : `${rival} leads`} +${gems(theirs - ours)}`;
    const open = running && t < view.endAt;
    const mine = open ? () => batcher.click(me.clickGain) : null;
    const left = view.status === "running" ? seconds(view.endAt - t) : view.status === "starting" ? seconds(view.startAt - t) : "0 s";
    return (
      <div className="match cave arena-mode with-dock">
        <CaveScene />
        <ArenaView
          props={actions}
          theirStock={target ? stockAt(view, target, t) : 0}
          weLead={weLead}
          mine={mine}
          fallback={
            <>
              <Crystal view={view} t={t} mySeat={me.seat} stock={myStock} gain={me.clickGain} onMine={mine ?? undefined} />
              <HeroQuick {...actions} />
            </>
          }
        >
          <div className="arena-hud">
            <button className="arena-round" onClick={onLeave} aria-label="Back to the home page">
              ‹
            </button>
            <span className={`arena-timer ${view.status === "running" && view.endAt - t < 30 ? "hurry" : ""}`}>⏱ {left}</span>
            <button className="arena-round" onClick={() => setMenu(true)} aria-label="Match menu">
              ?
            </button>
          </div>
          <div className={`arena-lead ${weLead ? "up" : "down"}`}>{lead}</div>
          <ArenaMoment view={view} t={t} />
        </ArenaView>

        <div className="arena-lower">
          {sending}
          {failed}
          {enemies.length > 1 && (
            <div className="segmented target-picker" role="radiogroup" aria-label="Opponent shown and attacked">
              {enemies.map((e) => (
                <button key={e.seat} role="radio" aria-checked={target?.seat === e.seat} className={target?.seat === e.seat ? "on" : ""} onClick={() => setTargetSeat(e.seat)}>
                  {e.name || `Player #${e.playerId}`}
                </button>
              ))}
            </div>
          )}
          <div className="arena-scores">
            <Score seat={me} stock={myStock} name="You" mine running={running} />
            {target ? <Score seat={target} stock={stockAt(view, target, t)} name={rival} mine={false} running={running} /> : <span />}
          </div>
          {mate && (
            <p className="hint center">
              Teammate {mate.name || `Player #${mate.playerId}`}: {gems(stockAt(view, mate, t))} gems, {perSecond(running ? mate.rate : 0)}
              {mate.surrendered && " (surrendered)"}
            </p>
          )}
          {me.surrendered && <p className="hint center">You surrendered; waiting for your teammate.</p>}
          <Threats {...actions} />
        </div>
        <ActionDock {...actions} />

        {menu && <div className="sheet-backdrop" onClick={() => setMenu(false)} />}
        <section className={`sheet ${menu ? "open" : ""}`} aria-hidden={!menu} aria-label="Match menu">
          {menu && (
            <>
              <div className="sheet-head">
                <b>
                  Match #{view.id} · {formatName(view.format)} · {lengthName(view.length)}
                  {view.ranked ? " · ranked" : ""}
                </b>
                <button className="btn small" onClick={() => setMenu(false)} aria-label="Close">
                  ✕
                </button>
              </div>
              <HowToPlay />
              <Journal view={view} myId={myId} />
              {!me.surrendered && running && (
                <p className="center">
                  <button
                    className="btn ghost small"
                    onClick={() => {
                      if (confirm("Give up? It counts as a loss.")) {
                        setMenu(false);
                        act(() => client.surrender(view.id));
                      }
                    }}
                  >
                    Surrender
                  </button>
                </p>
              )}
            </>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="match cave">
      <CaveScene />
      <header className="match-head card">
        <button className="btn small" onClick={onLeave}>
          ← Home
        </button>
        <div className="match-title">
          <b>
            Match #{view.id} · {formatName(view.format)} · {lengthName(view.length)}
          </b>
          {view.ranked && <span className="chip">ranked</span>}
        </div>
        <Timer view={view} t={t} />
      </header>
      {sending}
      {failed}

      {view.status === "settled" && <Results view={view} myId={myId} onLeave={onLeave} />}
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

      {view.status === "reveal" && (
        <div className="card center get-ready">
          <h2>Revealing races…</h2>
          <p>The match starts as soon as every race is revealed.</p>
        </div>
      )}
    </div>
  );
}

/** One side of the scores under the arena: the race, the stock, the mining speed. */
function Score({ seat, stock, name, mine, running }: { seat: SeatView; stock: number; name: string; mine: boolean; running: boolean }) {
  const race = raceArt[seat.race as keyof typeof raceArt];
  return (
    <div className={`arena-score ${mine ? "me" : "them"}`}>
      {race ? <Art name={race} size={30} /> : <span className="arena-hidden">?</span>}
      <span>
        <b>{gems(stock)}</b>
        <small>
          {name} · {perSecond(running ? seat.rate : 0)}
        </small>
      </span>
    </div>
  );
}

/** Mined gems are saved on their own once the oldest has waited this long for a move to carry it, in milliseconds: under the minute the chain's bank holds. */
const saveEvery = 50_000;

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
      text = view.forfeitTeam >= 0 ? "Game over" : "Time is up";
      break;
    case "settled":
      text = "Finished";
      break;
  }
  return <div className={`timer ${view.status === "running" && view.endAt - t < 30 ? "hurry" : ""}`}>{text}</div>;
}

function HowToPlay() {
  return (
    <section className="how-to">
      <h4>How to play</h4>
      <ol>
        <li>
          <b>Tap the big crystal</b> on your island to mine gems by hand.
        </li>
        <li>
          <b>Build</b> from the dock: buildings mine gems for you every second, and appear on your island.
        </li>
        <li>
          <b>Hire up to 3 heroes</b>: they stand in front of the crystal. When a hero's ring turns green, tap the hero to fire
          its power.
        </li>
        <li>
          <b>Attack</b> with rats and raids: they cross the bridge. When one comes at you, a red bar says how to{" "}
          <b>defend</b>.
        </li>
        <li>
          When time runs out, <b>the player with the most gems wins</b>. The crown shows who leads. Spent gems do not count!
        </li>
      </ol>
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
    <section className="journal-card">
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
