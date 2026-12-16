import { useEffect, useRef, useState } from "react";
import { messageOf, stockAt, type MatchView, type PlayerProfile } from "@kingofthemine/core";
import { CaveScene } from "../ui/CaveScene.tsx";
import { LevelResultCard } from "../story/LevelResultCard.tsx";
import { useMatch, useNow, usePending } from "../lib/hooks.ts";
import { play, tapSound } from "../lib/sound.ts";
import { afterMatch, countMatch } from "../lib/ads.ts";
import type { Session } from "../lib/session.ts";
import { useHelpFacts } from "../lib/useHelpFacts.ts";
import { useProfile } from "../profile/useProfile.ts";
import type { Act, ActionProps } from "./actions/rows.ts";
import { MatchArena } from "./MatchArena.tsx";
import { MatchLobby } from "./MatchLobby.tsx";
import { clockText, hurry, matchTitle, rankedMatch } from "./matchText.ts";
import { Results } from "./Results.tsx";
import { sidesOf, viewpointOf } from "./sides.ts";
import { useTapSaving } from "./useTapSaving.ts";
import { useMatchSounds } from "./matchSounds.ts";
import { useUnseen } from "./useUnseen.ts";

// The match screen: the lobby, the match on the
// arena (MatchArena.tsx), then the results or the end of the story level.
// It reads the match every second and estimates the server's time between
// two reads.

export function MatchScreen({
  session,
  id,
  watching = null,
  onLeave,
  onOpen,
  onStory,
}: {
  session: Session;
  id: number;
  /** For a spectator (a friend's "Watch"): the player whose side the match is seen from. */
  watching?: number | null;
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
  const batcher = client.tapBatcher(id);
  const profile = useProfile(session, 15_000);
  const facts = useHelpFacts(session.server);
  // The level when the match opened, to show what the match unlocked at the end.
  const profileBefore = useRef(profile);
  profileBefore.current ??= profile;
  const unseen = useUnseen(batcher);
  const myId = session.playerId;
  const view = live.view;
  const serverTime = clock + live.offset;
  // My seat, while I play in the match; a settled match lists its players in its summary only.
  const me = view?.players?.find((seat) => seat.playerId === myId) ?? null;
  const mySummary = view?.summary?.find((player) => player.playerId === myId) ?? null;
  useMatchSounds(view, me?.seat ?? null, me?.team ?? mySummary?.team ?? null, serverTime);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  // A read tells what the server credited for the taps in all: what was sent beyond it still shows.
  const minedInRead = me?.mined;
  const readAt = live.readAt;
  useEffect(() => {
    // Each read (readAt) tells the batcher again, even when the total is the same.
    if (minedInRead !== undefined && readAt > 0) batcher.viewRead(minedInRead);
  }, [batcher, minedInRead, readAt]);
  // The device holds the server's limit of taps a second.
  const tapLimit = view?.maxTapsPerSecond;
  useEffect(() => {
    if (tapLimit) batcher.limit(tapLimit);
  }, [batcher, tapLimit]);

  const running = view?.status === "running";
  const settled = view?.status === "settled";
  // A match the player finished counts toward the ad break.
  const played = me !== null || mySummary !== null;
  useEffect(() => {
    if (settled && played) countMatch(id);
  }, [settled, played, id]);
  /** Leaving a finished match plays the ad break first, when one is due. */
  const leave = (then: () => void) => () => (settled && played ? afterMatch(then) : then());
  /**
   * A player leaves the arena only once the match is over for them: ‹ then
   * Leave surrenders first, and after a surrender or the end ‹ goes home. A
   * surrender is a defeat, so the match counts toward the ad break too:
   * quitting a level halfway does not skip the ad.
   */
  const leaveArena = () => {
    if (me === null) return onLeave();
    countMatch(id);
    afterMatch(onLeave);
  };

  const act: Act = (move) => {
    setError(null);
    move()
      .catch((failure: unknown) => setError(messageOf(failure)))
      .finally(live.refresh);
  };

  useTapSaving({
    session,
    id,
    batcher,
    running,
    endAt: view?.endAt ?? 0,
    offset: live.offset,
    refresh: live.refresh,
  });

  if (!view) return <p className="center">{live.error ?? "Loading the match…"}</p>;

  /** Starts a story level, as the race played here, and opens it. */
  const startLevel = (level: number) => {
    if (!level || !onOpen) return;
    setStarting(true);
    session.server
      .playLevel(level, me && me.race !== -1 ? me.race : 0)
      .then(onOpen)
      .catch((failure: unknown) => setError(messageOf(failure)))
      .finally(() => setStarting(false));
  };

  const sending = pending.length > 0 && (
    <p className="sending">Sending: {pending.map((move) => move.label).join(", ")}…</p>
  );
  const failed = error && <p className="error banner">{error}</p>;
  const playing = running || view.status === "ended" || view.status === "starting";
  // The seat the match is seen from: mine, or for a spectator the player watched.
  const viewpoint = viewpointOf(view, myId, watching);

  // The match itself: the arena, then the scores, the alerts and the dock (not for a spectator).
  if (playing && viewpoint) {
    const spectator = me === null;
    const sides = sidesOf(view, viewpoint, null);
    const viewpointStock = stockAt(view, viewpoint, serverTime) + (spectator ? 0 : unseen);
    const actions: ActionProps = {
      view,
      me: viewpoint,
      target: sides.target,
      serverTime,
      stock: viewpointStock,
      act,
      session,
    };
    const mineOpen = running && serverTime < view.endAt;
    /** A tap on the crystal: false when above the rate limit; null while the crystal mines nothing. */
    const onTap =
      !spectator && mineOpen && viewpoint.allowed?.tap !== false
        ? () => {
            const counted = batcher.tap(viewpoint.tapGain);
            if (counted) play(tapSound(viewpoint.decorations?.tap));
            return counted;
          }
        : null;
    return (
      <MatchArena
        actions={actions}
        sides={sides}
        spectator={spectator}
        onTap={onTap}
        banners={
          <>
            {sending}
            {failed}
          </>
        }
        onLeave={leaveArena}
        onError={setError}
        refresh={live.refresh}
      />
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
          <b>{matchTitle(view, facts?.seconds)}</b>
          {rankedMatch(view) && <span className="chip">ranked</span>}
        </div>
        <div className={`timer ${hurry(view, serverTime) ? "hurry" : ""}`}>{clockText(view, serverTime)}</div>
      </header>
      {sending}
      {failed}
      {view.status === "settled" && (
        <SettledMatch
          view={view}
          myId={myId}
          session={session}
          before={profileBefore.current}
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
  startLevel: (level: number) => void;
}) {
  const campaign = view.campaign;
  if (!campaign) return <Results view={view} myId={myId} onLeave={leave(onLeave)} session={session} before={before} />;
  return (
    <LevelResultCard
      campaign={campaign}
      xp={view.summary?.find((player) => player.playerId === myId)?.xp}
      busy={starting}
      onNext={leave(() => startLevel(campaign.result?.next ?? 0))}
      onReplay={leave(() => startLevel(campaign.level))}
      onMap={leave(onStory ?? onLeave)}
    />
  );
}
