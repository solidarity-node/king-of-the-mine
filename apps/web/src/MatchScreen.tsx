import { useEffect, useRef, useState } from "react";
import { Format, emoteLabel, emotes, stockAt, type ClickBatcher, type LogEntry, type MatchView, type SeatView } from "@clickerwars/core";
import { RaceArt } from "./RaceArt.tsx";
import { ActionDock, Threats, type Act, type ActionProps } from "./ActionTiles.tsx";
import { ArenaMoment, ArenaView } from "./ArenaView.tsx";
import { CaveScene } from "./CaveScene.tsx";
import { Coach, StoryGuide, storyGuide } from "./Coach.tsx";
import { Crystal } from "./Crystal.tsx";
import { HeroQuick } from "./HeroTiles.tsx";
import { LeaveDialog } from "./LeaveDialog.tsx";
import { PathChips, PathPick } from "./PathPick.tsx";
import { LevelResultCard, TwistChips, goalProgress, goalText, inSentence, secondGoal, twistsOf } from "./Story.tsx";
import { useMatch, useNow, usePending } from "./hooks.ts";
import { formatName, gems, lengthName, perSecond, seconds } from "./names.ts";
import { raceLock, useProfile } from "./Progress.tsx";
import { RacePicker } from "./RacePicker.tsx";
import { Results } from "./Results.tsx";
import { useMatchSounds } from "./matchSounds.ts";
import { SoundToggle } from "./SoundToggle.tsx";
import { play, tapSound } from "./sound.ts";
import { afterMatch, countMatch } from "./ads.ts";
import { reportClicks, type Session } from "./session.ts";

export function MatchScreen({
  session,
  id,
  onLeave,
  onOpen,
  onStory,
}: {
  session: Session;
  id: number;
  onLeave: () => void;
  /** Opens another match: the next story level, or this one again. */
  onOpen?: (id: number) => void;
  /** Opens the story map. */
  onStory?: () => void;
}) {
  const { client, reader } = session;
  const live = useMatch(reader, id, 1000);
  const pending = usePending(client.queue);
  const clock = useNow(10);
  const batcher = client.clicker(id);
  const profile = useProfile(session, 15_000);
  // The level when the match opened, to show what the match unlocked at the end.
  const before = useRef(profile);
  before.current ??= profile;
  const unseen = useUnseen(batcher);
  const myId = session.playerId;
  const seated = live.view?.players?.find((p) => p.playerId === session.playerId) ?? null;
  useMatchSounds(live.view, seated?.seat ?? null, seated?.team ?? (live.view?.summary?.find((p) => p.playerId === session.playerId)?.team ?? null), clock + live.offset);
  const [error, setError] = useState<string | null>(null);
  const [targetSeat, setTargetSeat] = useState<number | null>(null);
  const [menu, setMenu] = useState(false);
  /** "Are you sure?" before giving up: from ‹, to go home after ("leave"), or from the menu's Surrender. */
  const [quitting, setQuitting] = useState<"leave" | "surrender" | null>(null);
  const [givingUp, setGivingUp] = useState(false);
  const [saying, setSaying] = useState(false);
  /** The forks the player left for later: they wait in the Build or Click sheet. */
  const [later, setLater] = useState<number[]>([]);
  const [starting, setStarting] = useState(false);
  // A read tells what the server credited for the taps in all: what was sent beyond it still shows.
  const minedInRead = live.view?.players?.find((p) => p.playerId === session.playerId)?.mined;
  useEffect(() => {
    if (minedInRead !== undefined) batcher.viewRead(minedInRead);
  }, [batcher, minedInRead, live.readAt]);
  // The device holds the server's limit of taps a second.
  const tapLimit = live.view?.maxClicksPerSecond;
  useEffect(() => {
    if (tapLimit) batcher.limit(tapLimit);
  }, [batcher, tapLimit]);

  const view = live.view;
  const t = clock + live.offset; // estimated server time
  const me = view?.players?.find((p) => p.playerId === myId) ?? null;
  const running = view?.status === "running";
  const settled = view?.status === "settled";
  // A match the player finished counts toward the ad break.
  // A settled match lists its players in its summary.
  const played = me !== null || !!view?.summary?.some((p) => p.playerId === myId);
  useEffect(() => {
    if (settled && played) countMatch(id);
  }, [settled, played, id]);
  /** Leaving a finished match plays the ad break first, when one is due. */
  const leave = (then: () => void) => () => (settled && played ? afterMatch(then) : then());

  const act: Act = (fn) => {
    setError(null);
    fn()
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(live.refresh);
  };

  // Gems mined by hand leave with the next move (GameClient). When no move
  // comes, they are saved on their own every second or two, so that the
  // opponent sees them, and a last time once time is up: the server takes
  // them for 10 more seconds, so the clicks of the last seconds count. The
  // number of clicks goes to the server's statistics now and then.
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
      if (Date.now() - reportedAt >= reportEvery) report();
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

  if (!view) return <p className="center">{live.error ?? "Loading the match…"}</p>;

  /** Starts a story level, as the race played here, and opens it. */
  const startLevel = (n: number) => {
    if (!n || !onOpen) return;
    setStarting(true);
    session.server
      .playLevel(n, me?.race ?? 0)
      .then(onOpen)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setStarting(false));
  };

  const myStock = me ? stockAt(view, me, t) + unseen : 0;
  const players = view.players ?? [];
  const enemies = players.filter((p) => me && p.team !== me.team);
  const mate = players.find((p) => me && p.team === me.team && p.seat !== me.seat) ?? null;
  const target = enemies.find((p) => p.seat === targetSeat) ?? enemies.find((p) => !p.surrendered) ?? enemies[0] ?? null;
  const actions: ActionProps | null = me ? { view, me, target, t, stock: myStock, act, session } : null;
  // In a story level, the guide says what to do now, with the stock as the screen shows it.
  const guide = me && view.campaign ? storyGuide(view, { ...me, stock: myStock }, t) : null;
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
    const mine = open && me.allowed?.tap !== false
      ? () => {
          const counted = batcher.click(me.clickGain);
          if (counted) play(tapSound(me.decorations?.tap));
          return counted;
        }
      : null;
    const left = view.status === "running" ? seconds(view.endAt - t) : view.status === "starting" ? seconds(view.startAt - t) : "0 s";
    // A player gives up in the countdown or the match, once; after that, ‹ simply goes home.
    const canGiveUp = !me.surrendered && (running || view.status === "starting");
    /** Gives the match up; from ‹, then goes home, even if the match ended meanwhile. */
    const giveUp = (home: boolean) => {
      setGivingUp(true);
      setError(null);
      client
        .surrender(view.id)
        .then(
          () => (home ? onLeave() : undefined),
          (e: unknown) => (home ? onLeave() : setError(e instanceof Error ? e.message : String(e))),
        )
        .finally(() => {
          setGivingUp(false);
          setQuitting(null);
          if (!home) live.refresh();
        });
    };
    return (
      <div className={`match cave arena-mode with-dock ${me.workshop ? "with-quick" : ""}`}>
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
            <button className="arena-round" onClick={() => (canGiveUp ? setQuitting("leave") : onLeave())} aria-label={canGiveUp ? "Leave the match" : "Back to the home page"}>
              ‹
            </button>
            <span className={`arena-timer ${view.status === "running" && view.endAt - t < 30 ? "hurry" : ""}`}>⏱ {left}</span>
            <button className="arena-round" onClick={() => setSaying((x) => !x)} aria-label="Say something" aria-expanded={saying}>
              …
            </button>
            <button className="arena-round" onClick={() => setMenu(true)} aria-label="Match menu">
              ?
            </button>
          </div>
          {saying && (
            <div className="emote-row" role="group" aria-label="Say something">
              {[...emotes.map((_, i) => i), ...(me.emotesOwned ?? [])].map((n) => (
                <button
                  key={n}
                  className={n >= emotes.length ? "bought" : ""}
                  onClick={() => {
                    setSaying(false);
                    client.emote(id, n).catch(() => undefined);
                  }}
                >
                  {emoteLabel(n)}
                </button>
              ))}
            </div>
          )}
          <div className="emote-bubbles" aria-live="polite">
            {(view.emotes ?? [])
              .filter((e) => t - e.at < 6)
              .map((e) => (
                <span key={`${e.at}-${e.seat}`} className={`emote-bubble ${e.seat === me.seat ? "mine" : ""}`}>
                  <b>{e.seat === me.seat ? "You" : players[e.seat]?.name || `Player #${players[e.seat]?.playerId ?? ""}`}</b> {emoteLabel(e.emote)}
                </span>
              ))}
          </div>
          <div className={`arena-lead ${weLead ? "up" : "down"}`}>{lead}</div>
          {view.campaign && (
            <div className="story-goal-wrap">
              <div className="story-goal-chip" aria-live="polite">
                <small>Level {view.campaign.level} · {secondGoal(view.campaign) ? "both goals" : "goal"}</small>
                <b>
                  {goalText(view.campaign)}
                  {goalProgress(view.campaign) && <em> · {goalProgress(view.campaign)}</em>}
                </b>
                {secondGoal(view.campaign) && (
                  <b className="story-goal-and">
                    and {inSentence(goalText(secondGoal(view.campaign)!))}
                    {goalProgress({ ...view.campaign, ...secondGoal(view.campaign)! }) && <em> · {goalProgress({ ...view.campaign, ...secondGoal(view.campaign)! })}</em>}
                  </b>
                )}
              </div>
              {view.campaign.rules && <TwistChips twists={twistsOf(view.campaign.rules, view.campaign.rules.botStock).filter((x) => x.kind !== "must")} mini />}
            </div>
          )}
          <ArenaMoment view={view} t={t} />
        </ArenaView>

        <div className="arena-lower">
          {view.campaign ? <StoryGuide step={guide} /> : <Coach view={view} me={me} t={t} />}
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
          {me.surrendered && running && <p className="hint center">You surrendered; waiting for your teammate.</p>}
          <Threats {...actions} />
        </div>
        <ActionDock {...actions} glow={guide?.dock} />
        <PathPick props={actions} later={later} onLater={(f) => setLater([...later, f])} />

        {menu && <div className="sheet-backdrop" onClick={() => setMenu(false)} />}
        <section className={`sheet ${menu ? "open" : ""}`} aria-hidden={!menu} aria-label="Match menu">
          {menu && (
            <>
              <div className="sheet-head">
                <b>
                  {view.campaign ? `Story · level ${view.campaign.level}` : `Match #${view.id} · ${formatName(view.format)} · ${lengthName(view.length)}`}
                  {rankedMatch(view) ? " · ranked" : ""}
                </b>
                <button className="btn small" onClick={() => setMenu(false)} aria-label="Close">
                  ✕
                </button>
              </div>
              <HowToPlay />
              <SoundToggle />
              <Journal view={view} myId={myId} />
              {canGiveUp && (
                <p className="center">
                  <button
                    className="btn ghost small"
                    onClick={() => {
                      setMenu(false);
                      setQuitting("surrender");
                    }}
                  >
                    Surrender
                  </button>
                </p>
              )}
            </>
          )}
        </section>
        {quitting && canGiveUp && (
          <LeaveDialog
            view={view}
            me={me}
            mate={mate}
            leave={quitting === "leave"}
            busy={givingUp}
            onStay={() => setQuitting(null)}
            onGo={() => giveUp(quitting === "leave")}
          />
        )}
      </div>
    );
  }

  return (
    <div className="match cave">
      <CaveScene />
      <header className="match-head card">
        <button className="btn small" onClick={leave(onLeave)}>
          ← Home
        </button>
        <div className="match-title">
          <b>
            {view.campaign ? `Story · level ${view.campaign.level}` : `Match #${view.id} · ${formatName(view.format)} · ${lengthName(view.length)}`}
          </b>
          {rankedMatch(view) && <span className="chip">ranked</span>}
        </div>
        <Timer view={view} t={t} />
      </header>
      {sending}
      {failed}

      {view.status === "settled" &&
        (view.campaign ? (
          <LevelResultCard
            c={view.campaign}
            busy={starting}
            onNext={leave(() => startLevel(view.campaign!.result?.next ?? 0))}
            onReplay={leave(() => startLevel(view.campaign!.level))}
            onMap={leave(onStory ?? onLeave)}
          />
        ) : (
          <Results view={view} myId={myId} onLeave={leave(onLeave)} session={session} before={before.current} />
        ))}
      {view.status === "cancelled" && <p className="card center">This lobby closed before it filled.</p>}

      {view.status === "lobby" && me && (
        <div className="card">
          {view.invite ? (
            // A match only for friends: it waits for them; once they came or said no, bots fill the rest.
            <>
              <h2>Only for you and {view.invite.names.join(" and ")}</h2>
              <p>
                {view.invite.pending > 0
                  ? `Waiting for ${view.invite.names.filter((_, i) => !view.invite!.declined.includes(view.invite!.to[i]!)).join(" and ")}: they see your invite on their home page. Nobody else can take the seat.`
                  : view.invite.declined.length > 0
                    ? `${view.invite.names.filter((_, i) => view.invite!.declined.includes(view.invite!.to[i]!)).join(" and ")} said not now. Fill the seats with bots, or leave.`
                    : "Your friend is here: fill the other team with bots to start."}
              </p>
            </>
          ) : (
            <>
              <h2>Waiting for players</h2>
              <p>
                Share the match number <b>#{view.id}</b>, or fill the empty seats with bots.
              </p>
            </>
          )}
          <h3>Your race</h3>
          <RacePicker
            value={client.chosenRace(id) ?? 0}
            onChange={(race) => {
              if (race !== client.chosenRace(id)) act(() => client.changeRace(id, race));
            }}
            lockOf={(race) => raceLock(profile, race)}
          />
          <p className="hint">You can change it until the lobby is full. Nobody sees it before.</p>
          <div className="row">
            <button className="btn primary" disabled={pending.length > 0 || (view.invite?.pending ?? 0) > 0} onClick={() => act(() => session.server.fillWithBots(id))}>
              Fill with bots
            </button>
            <button className="btn" disabled={pending.length > 0} onClick={() => act(() => client.leaveMatch(id))}>
              Leave
            </button>
          </div>
        </div>
      )}

    </div>
  );
}

/** One side of the scores under the arena: the race, the stock, the mining speed. */
/** Whether a match counts for the ratings: the chain's answer once it has the result, before that a match of ranked players found by the queue. */
const rankedMatch = (view: MatchView) => (view.recorded ? view.ranked : !!view.onChain);

function Score({ seat, stock, name, mine, running }: { seat: SeatView; stock: number; name: string; mine: boolean; running: boolean }) {
  const known = seat.race >= 0 && seat.race < 4;
  return (
    <div className={`arena-score ${mine ? "me" : "them"}`}>
      {known ? <RaceArt race={seat.race} size={30} /> : <span className="arena-hidden">?</span>}
      <span>
        <b>{gems(stock)}</b>
        <small>
          {name} · {perSecond(running ? seat.rate : 0)}
        </small>
        <PathChips seat={seat} />
      </span>
    </div>
  );
}

/** Mined gems are saved on their own once the oldest has waited this long for a move to carry it, in milliseconds. */
const saveEvery = 1_500;
/** The click count goes to the server's statistics this often, in milliseconds. */
const reportEvery = 15_000;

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
          <b>Attack</b> with rats, raids and cave-ins: they cross the bridge. When one comes at you, a red bar says how to{" "}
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
      case "raid":
        if (bounced) return `The raid bounced back: thieves grabbed ${gems(l.amount)} of ${owner(l.to)} gems, for ${object(l.from)}.`;
        return `${owner(l.from, true)} thieves grabbed ${gems(l.amount)} of ${owner(l.to)} gems and ran for the bridge.`;
      case "raid_escaped":
        return `${owner(l.from, true)} thieves got away with ${gems(l.amount)} of ${owner(l.to)} gems.`;
      case "raid_blocked":
        return `${subject(l.to)} ${isMe(l.to) ? "were" : "was"} safe from ${owner(l.from)} raid.`;
      case "cave_in":
        if (bounced) return `The cave-in bounced back: ${owner(l.to)} mine lost ${perSecond(l.amount)} for a while.`;
        return `${owner(l.from, true)} cave-in shut part of ${owner(l.to)} mine: −${perSecond(l.amount)} for a while.`;
      case "trap":
        if (bounced) return `The trap bounced back: it cuts ${perSecond(l.amount)} of ${owner(l.to)} mining, for a while.`;
        return `${owner(l.from, true)} trap landed in ${owner(l.to)} mine: −${perSecond(l.amount)} while it stays.`;
      case "quake":
        if (bounced) return `The quake bounced back: tremors cut ${perSecond(l.amount)} of ${owner(l.to)} mining, for a while.`;
        return `${owner(l.from, true)} quake shook ${owner(l.to)} mine: −${perSecond(l.amount)} until the tremors are chased.`;
      case "decoy":
        return `${owner(l.from, true)} convoy to ${object(l.to)} was a fake: it carried nothing.`;
      case "intercept_decoy":
        return `${subject(l.from)} intercepted a fake convoy: there was nothing to steal.`;
      case "shielded":
        return `${owner(l.from, true)} attack bounced off ${owner(l.to)} Crystal Shield.`;
      case "cave_in_empty":
        return `${owner(l.from, true)} cave-in found no mine: ${gems(l.amount)} gems came back.`;
      case "send":
        return `${subject(l.from)} sent ${object(l.to)} ${gems(l.amount)} gems.`;
      case "convoy":
        return `${owner(l.from, true)} convoy brought ${object(l.to)} ${gems(l.amount)} gems.`;
      case "intercept":
        return `${subject(l.from)} intercepted a convoy to ${object(l.to)} and stole ${gems(l.amount)} gems.`;
      case "intercept_missed":
        return `${owner(l.from, true)} interception found no convoy.`;
      case "troll_up":
        return `A troll came out in the tunnel, with a chest of ${gems(l.amount)} gems.`;
      case "troll_down":
        return `${subject(l.from)} knocked the troll out: its chest of ${gems(l.amount)} gems was shared by the hits.`;
      case "troll_pillage":
        return `The troll left, robbing ${object(l.to)} of ${gems(l.amount)} gems.`;
      case "returned":
        return `${owner(l.to, true)} Sentinel sent ${owner(l.from)} attack back.`;
      case "hunt":
        return `${owner(l.from, true)} ferrets chased ${l.amount} intruders.`;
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
