import { useEffect, useRef, useState } from "react";
import { Format, messageOf, stockAt, type MatchView, type PlayerProfile, type SeatView } from "@kingofthemine/core";
import { CaveScene } from "../ui/CaveScene.tsx";
import { LevelResultCard } from "../story/LevelResultCard.tsx";
import { useMatch, useNow, usePending } from "../lib/hooks.ts";
import { gems, perSecond, playerName } from "../lib/names.ts";
import { play, tapSound } from "../lib/sound.ts";
import { afterMatch, countMatch } from "../lib/ads.ts";
import type { Session } from "../lib/session.ts";
import { useProfile } from "../profile/Progress.tsx";
import { ActionDock } from "./ActionDock.tsx";
import type { Act, ActionProps } from "./actions/rows.ts";
import { ArenaHud } from "./ArenaHud.tsx";
import { ArenaMoment, ArenaView } from "./ArenaView.tsx";
import { Coach, StoryGuide, storyGuide } from "./Coach.tsx";
import { Crystal } from "./Crystal.tsx";
import { EmoteBubbles, EmoteRow } from "./Emotes.tsx";
import { HeroQuick } from "./HeroTiles.tsx";
import { LeaveDialog } from "./LeaveDialog.tsx";
import { MatchLobby } from "./MatchLobby.tsx";
import { MatchMenu } from "./MatchMenu.tsx";
import { clockText, hurry, leadText, matchTitle, rankedMatch } from "./matchText.ts";
import { PathPick } from "./PathPick.tsx";
import { Results } from "./Results.tsx";
import { Score } from "./Score.tsx";
import { StoryGoalChip } from "./StoryGoalChip.tsx";
import { TargetPicker } from "./TargetPicker.tsx";
import { Threats } from "./Threats.tsx";
import { useClickSaving } from "./useClickSaving.ts";
import { canGiveUp, useGiveUp } from "./useGiveUp.ts";
import { useMatchSounds } from "./matchSounds.ts";
import { useUnseen } from "./useUnseen.ts";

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
  useMatchSounds(
    live.view,
    seated?.seat ?? null,
    seated?.team ?? live.view?.summary?.find((p) => p.playerId === session.playerId)?.team ?? null,
    clock + live.offset,
  );
  const [error, setError] = useState<string | null>(null);
  const [targetSeat, setTargetSeat] = useState<number | null>(null);
  const [menu, setMenu] = useState(false);
  const [saying, setSaying] = useState(false);
  /** The forks the player left for later: they wait in the Build or Click sheet. */
  const [later, setLater] = useState<number[]>([]);
  const [starting, setStarting] = useState(false);
  const { quitting, setQuitting, givingUp, giveUp } = useGiveUp({
    client,
    onLeave,
    onError: setError,
    refresh: live.refresh,
  });
  // A read tells what the server credited for the taps in all: what was sent beyond it still shows.
  const minedInRead = seated?.mined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: each read of the match (readAt) tells the batcher again, even when the total is the same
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
      .catch((e: unknown) => setError(messageOf(e)))
      .finally(live.refresh);
  };

  useClickSaving({
    session,
    id,
    batcher,
    running,
    endAt: live.view?.endAt ?? 0,
    offset: live.offset,
    refresh: live.refresh,
  });

  if (!view) return <p className="center">{live.error ?? "Loading the match…"}</p>;

  /** Starts a story level, as the race played here, and opens it. */
  const startLevel = (n: number) => {
    if (!n || !onOpen) return;
    setStarting(true);
    session.server
      .playLevel(n, me?.race ?? 0)
      .then(onOpen)
      .catch((e: unknown) => setError(messageOf(e)))
      .finally(() => setStarting(false));
  };

  const myStock = me ? stockAt(view, me, t) + unseen : 0;
  const players = view.players ?? [];
  const enemies = players.filter((p) => me && p.team !== me.team);
  const mate = players.find((p) => me && p.team === me.team && p.seat !== me.seat) ?? null;
  const target =
    enemies.find((p) => p.seat === targetSeat) ?? enemies.find((p) => !p.surrendered) ?? enemies[0] ?? null;
  const actions: ActionProps | null = me ? { view, me, target, t, stock: myStock, act, session } : null;
  // In a story level, the guide says what to do now, with the stock as the screen shows it.
  const guide = me && view.campaign ? storyGuide(view, { ...me, stock: myStock }, t) : null;
  const playing = running || view.status === "ended" || view.status === "starting";
  const sending = pending.length > 0 && <p className="sending">Sending: {pending.map((p) => p.label).join(", ")}…</p>;
  const failed = error && <p className="error banner">{error}</p>;

  // The match itself: the arena, then the scores, the alerts and the dock.
  if (playing && me && actions) {
    const stockOf = (seat: SeatView) => (seat.seat === me.seat ? myStock : stockAt(view, seat, t));
    const team = (inMine: boolean) =>
      players.filter((seat) => (seat.team === me.team) === inMine).reduce((sum, seat) => sum + stockOf(seat), 0);
    const ours = team(true);
    const theirs = team(false);
    const weLead = ours >= theirs;
    const rival = target ? playerName(target) : "Them";
    const open = running && t < view.endAt;
    const mine =
      open && me.allowed?.tap !== false
        ? () => {
            const counted = batcher.click(me.clickGain);
            if (counted) play(tapSound(me.decorations?.tap));
            return counted;
          }
        : null;
    const mayGiveUp = canGiveUp(view, me);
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
              <Crystal
                view={view}
                t={t}
                mySeat={me.seat}
                stock={myStock}
                gain={me.clickGain}
                onMine={mine ?? undefined}
              />
              <HeroQuick {...actions} />
            </>
          }
        >
          <ArenaHud
            view={view}
            t={t}
            canGiveUp={mayGiveUp}
            saying={saying}
            onBack={() => (mayGiveUp ? setQuitting("leave") : onLeave())}
            onSay={() => setSaying((open) => !open)}
            onMenu={() => setMenu(true)}
          />
          {saying && (
            <EmoteRow
              me={me}
              onSay={(emote) => {
                setSaying(false);
                client.emote(id, emote).catch(() => undefined);
              }}
            />
          )}
          <EmoteBubbles view={view} me={me} t={t} />
          <div className={`arena-lead ${weLead ? "up" : "down"}`}>
            {leadText(ours, theirs, view.format === Format.Teams, rival)}
          </div>
          {view.campaign && <StoryGoalChip campaign={view.campaign} />}
          <ArenaMoment view={view} t={t} />
        </ArenaView>

        <div className="arena-lower">
          {view.campaign ? <StoryGuide step={guide} /> : <Coach view={view} me={me} t={t} />}
          {sending}
          {failed}
          <TargetPicker enemies={enemies} target={target} onPick={setTargetSeat} />
          <div className="arena-scores">
            <Score seat={me} stock={myStock} name="You" mine running={running} />
            {target ? (
              <Score seat={target} stock={stockAt(view, target, t)} name={rival} mine={false} running={running} />
            ) : (
              <span />
            )}
          </div>
          {mate && (
            <p className="hint center">
              Teammate {playerName(mate)}: {gems(stockAt(view, mate, t))} gems, {perSecond(running ? mate.rate : 0)}
              {mate.surrendered && " (surrendered)"}
            </p>
          )}
          {me.surrendered && running && <p className="hint center">You surrendered; waiting for your teammate.</p>}
          <Threats {...actions} />
        </div>
        <ActionDock {...actions} glow={guide?.dock} />
        <PathPick props={actions} later={later} onLater={(fork) => setLater([...later, fork])} />

        <MatchMenu
          view={view}
          myId={myId}
          open={menu}
          onClose={() => setMenu(false)}
          onSurrender={
            mayGiveUp
              ? () => {
                  setMenu(false);
                  setQuitting("surrender");
                }
              : null
          }
        />
        {quitting && mayGiveUp && (
          <LeaveDialog
            view={view}
            me={me}
            mate={mate}
            leave={quitting === "leave"}
            busy={givingUp}
            onStay={() => setQuitting(null)}
            onGo={() => giveUp(view.id, quitting === "leave")}
          />
        )}
      </div>
    );
  }

  return (
    <div className="match cave">
      <CaveScene />
      <header className="match-head card">
        <button type="button" className="btn small" onClick={leave(onLeave)}>
          ← Home
        </button>
        <div className="match-title">
          <b>{matchTitle(view)}</b>
          {rankedMatch(view) && <span className="chip">ranked</span>}
        </div>
        <div className={`timer ${hurry(view, t) ? "hurry" : ""}`}>{clockText(view, t)}</div>
      </header>
      {sending}
      {failed}
      {view.status === "settled" && (
        <SettledMatch
          view={view}
          myId={myId}
          session={session}
          before={before.current}
          starting={starting}
          leave={leave}
          onLeave={onLeave}
          onStory={onStory}
          startLevel={startLevel}
        />
      )}
      {view.status === "cancelled" && <p className="card center">This lobby closed before it filled.</p>}
      {view.status === "lobby" && me && (
        <MatchLobby view={view} session={session} profile={profile} busy={pending.length > 0} act={act} />
      )}
    </div>
  );
}

/** A finished match: the end of the story level, or the results. */
function SettledMatch({
  view,
  myId,
  session,
  before,
  starting,
  leave,
  onLeave,
  onStory,
  startLevel,
}: {
  view: MatchView;
  myId: number | null;
  session: Session;
  before: PlayerProfile | null;
  starting: boolean;
  leave: (then: () => void) => () => void;
  onLeave: () => void;
  onStory?: () => void;
  startLevel: (n: number) => void;
}) {
  const campaign = view.campaign;
  if (!campaign) return <Results view={view} myId={myId} onLeave={leave(onLeave)} session={session} before={before} />;
  return (
    <LevelResultCard
      c={campaign}
      busy={starting}
      onNext={leave(() => startLevel(campaign.result?.next ?? 0))}
      onReplay={leave(() => startLevel(campaign.level))}
      onMap={leave(onStory ?? onLeave)}
    />
  );
}
