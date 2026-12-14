import { useState, type ReactNode } from "react";
import { Format, stockAt, type MatchView } from "@kingofthemine/core";
import { CaveScene } from "../ui/CaveScene.tsx";
import { gems, perSecond, playerName } from "../lib/names.ts";
import { useHelpFacts } from "../lib/useHelpFacts.ts";
import { ActionDock } from "./ActionDock.tsx";
import type { ActionProps } from "./actions/rows.ts";
import { ArenaHud } from "./ArenaHud.tsx";
import { ArenaView } from "./ArenaView.tsx";
import { Coach, StoryGuide } from "./Coach.tsx";
import { storyGuide } from "./coachText.ts";
import { ArenaMoment } from "./Countdown.tsx";
import { Crystal } from "./Crystal.tsx";
import { EmoteBubbles, SayButton } from "./Emotes.tsx";
import { HeroQuick } from "./HeroQuick.tsx";
import { LeaveDialog } from "./LeaveDialog.tsx";
import { MatchMenu } from "./MatchMenu.tsx";
import { leadText, watchedLeadText } from "./matchText.ts";
import { PathPick } from "./PathPick.tsx";
import { Score } from "./Score.tsx";
import type { Sides } from "./sides.ts";
import { teamStocks } from "./sides.ts";
import { StoryGoalChip } from "./StoryGoalChip.tsx";
import { TargetPicker } from "./TargetPicker.tsx";
import { Threats } from "./Threats.tsx";
import { canSurrender, useSurrender } from "./useSurrender.ts";

// The match on the arena: the 3D scene with the bar,
// the two scores face to face, the lead and the countdown over it, then the
// alerts and the dock. A spectator (a friend's "Watch") sees the same match from the player
// they watch, without the dock, the alerts and anything that sends a move.

export interface MatchArenaProps {
  /** The match seen from `sides.viewpoint`: my seat, or the seat watched. */
  actions: ActionProps;
  sides: Sides;
  /** Whether the reader only watches: no seat of theirs in the match. */
  spectator: boolean;
  /** Mines one tap; false above the rate limit. Null while the crystal mines nothing, and for a spectator. */
  onTap: (() => boolean) | null;
  /** Lines over the scores: the moves on their way, the last error. */
  banners: ReactNode;
  onLeave: () => void;
  onError: (message: string | null) => void;
  /** Reads the match again. */
  refresh: () => void;
}

export function MatchArena({ actions, sides, spectator, onTap, banners, onLeave, onError, refresh }: MatchArenaProps) {
  const { view, session, serverTime, stock } = actions;
  const { viewpoint, mate, enemies, target } = sides;
  const [targetSeat, setTargetSeat] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const facts = useHelpFacts(session.server);
  /** The top of the dock's open sheet: the scene slides up above it. */
  const [sheetTop, setSheetTop] = useState<number | null>(null);
  /** The forks the player left for later: they wait in the Build or Tap sheet. */
  const [forksLater, setForksLater] = useState<number[]>([]);
  const { quitting, setQuitting, surrendering, surrender } = useSurrender({
    client: session.client,
    onLeave,
    onError,
    refresh,
  });
  // The opponent picked in 2v2 changes the arena's other island and where the attacks go.
  const shownTarget = enemies.find((seat) => seat.seat === targetSeat) ?? target;
  const shown: ActionProps = { ...actions, target: shownTarget };
  const running = view.status === "running";
  const { ours, theirs } = teamStocks(view, viewpoint, serverTime, stock);
  const weLead = ours >= theirs;
  const rival = shownTarget ? playerName(shownTarget) : "Them";
  const myName = spectator ? playerName(viewpoint) : "You";
  const maySurrender = !spectator && canSurrender(view, viewpoint);
  // In a story level, the guide says what to do now, with the stock as the screen shows it.
  const guide = !spectator && view.campaign ? storyGuide(view, { ...viewpoint, stock }, serverTime) : null;

  return (
    <div
      className={`match cave arena-mode ${spectator ? "" : "with-dock"} ${viewpoint.workshop && !spectator ? "with-quick" : ""}`}
    >
      <CaveScene />
      <ArenaView
        props={shown}
        theirStock={shownTarget ? stockAt(view, shownTarget, serverTime) : 0}
        weLead={weLead}
        onTap={onTap}
        spectator={spectator}
        sheetTop={sheetTop}
        fallback={
          <>
            <Crystal
              view={view}
              serverTime={serverTime}
              mySeat={viewpoint.seat}
              stock={stock}
              gain={viewpoint.tapGain}
              onMine={onTap ?? undefined}
            />
            {!spectator && <HeroQuick {...shown} />}
          </>
        }
      >
        <ArenaHud
          view={view}
          serverTime={serverTime}
          canSurrender={maySurrender}
          onBack={() => (maySurrender ? setQuitting("leave") : onLeave())}
          onMenu={() => setMenuOpen(true)}
        />
        <EmoteBubbles
          view={view}
          mySeat={spectator ? null : viewpoint.seat}
          onIslands={shownTarget ? [viewpoint.seat, shownTarget.seat] : [viewpoint.seat]}
          serverTime={serverTime}
        />
        {/* Under the bar, one under the other: the two scores face to face, who leads, the level's goal. */}
        <div className="arena-top">
          <div className="arena-versus">
            <Score seat={viewpoint} stock={stock} name={myName} isMine={!spectator} running={running} />
            <span className="arena-vs" aria-hidden="true">
              VS
            </span>
            {shownTarget ? (
              <Score
                seat={shownTarget}
                stock={stockAt(view, shownTarget, serverTime)}
                name={rival}
                isMine={false}
                running={running}
              />
            ) : (
              <span />
            )}
          </div>
          <div className={`arena-lead ${weLead ? "up" : "down"}`}>
            {spectator
              ? watchedLeadText(
                  ours,
                  theirs,
                  sideName(view, viewpoint.team, myName),
                  sideName(view, 1 - viewpoint.team, rival),
                )
              : leadText(ours, theirs, view.format === Format.Teams, rival)}
          </div>
          {view.campaign && <StoryGoalChip campaign={view.campaign} />}
        </div>
        <ArenaMoment view={view} serverTime={serverTime} />
        {!spectator && (
          <SayButton
            view={view}
            me={viewpoint}
            to={view.format === Format.Teams ? "everyone" : rival}
            serverTime={serverTime}
            onSay={(emote) => session.client.emote(view.id, emote).catch(() => undefined)}
          />
        )}
      </ArenaView>

      <div className="arena-lower">
        {!spectator &&
          (view.campaign ? (
            <StoryGuide step={guide} />
          ) : (
            <Coach view={view} me={{ ...viewpoint, stock }} serverTime={serverTime} />
          ))}
        {banners}
        <TargetPicker enemies={enemies} target={shownTarget} onPick={setTargetSeat} />
        {mate && (
          <p className="hint center">
            {spectator ? `${myName}'s teammate` : "Teammate"} {playerName(mate)}:{" "}
            {gems(stockAt(view, mate, serverTime))} gems, {perSecond(running ? mate.rate : 0)}
            {mate.surrendered && " (surrendered)"}
          </p>
        )}
        {!spectator && viewpoint.surrendered && running && (
          <p className="hint center">You surrendered; waiting for your teammate.</p>
        )}
        {!spectator && <Threats {...shown} />}
      </div>
      {!spectator && (
        <>
          <ActionDock {...shown} glow={guide?.dock} onSheet={setSheetTop} />
          <PathPick props={shown} later={forksLater} onLater={(fork) => setForksLater([...forksLater, fork])} />
        </>
      )}

      <MatchMenu
        view={view}
        lengthSeconds={facts?.seconds}
        myId={spectator ? null : viewpoint.playerId}
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onSurrender={
          maySurrender
            ? () => {
                setMenuOpen(false);
                setQuitting("surrender");
              }
            : null
        }
      />
      {quitting && maySurrender && (
        <LeaveDialog
          view={view}
          me={viewpoint}
          mate={mate}
          leave={quitting === "leave"}
          busy={surrendering}
          onStay={() => setQuitting(null)}
          onGo={() => surrender(view.id, quitting === "leave")}
        />
      )}
    </div>
  );
}

/** A side by its players, for a spectator: the one player's name in a duel, "Team 1" or "Team 2" in 2v2. */
function sideName(view: MatchView, team: number, duelName: string): string {
  return view.format === Format.Teams ? `Team ${team + 1}` : duelName;
}
