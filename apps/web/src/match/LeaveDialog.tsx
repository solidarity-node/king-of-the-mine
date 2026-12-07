import { useEffect, useRef } from "react";
import type { MatchView, SeatView } from "@kingofthemine/core";
import { RaceArt } from "../ui/RaceArt.tsx";

/** What the player surrenders: a story level, a ranked match (one with a wait), or a match. */
function quitWhat(level: number | undefined, wait: number): string {
  if (level) return `level ${level}`;
  return wait > 0 ? "this ranked match" : "the match";
}

/** What surrendering does: a teammate plays on alone, a story level can be played again, a ranked match costs rating. */
function quitBody(alone: boolean, level: number | undefined, wait: number): string {
  if (alone) return "You surrender. Your teammate plays on alone; if they surrender too, your team loses.";
  if (level) return "You surrender this try. You can play the level again from the map.";
  if (wait > 0) return "You surrender: it counts as a loss, and your rating drops.";
  return "You surrender: it counts as a loss.";
}

/**
 * "Are you sure?" before a player surrenders a match, from ‹ or from
 * the menu's Surrender. In a ranked match it says how long "Find a player"
 * stays closed: the server's wait, read in the match view (leaveWait), not a
 * copy of the rule.
 */
export function LeaveDialog({
  view,
  me,
  mate,
  leave,
  busy,
  onStay,
  onGo,
}: {
  view: MatchView;
  me: SeatView;
  mate: SeatView | null;
  /** From ‹: surrender and go home. From the menu: surrender and stay to see the end. */
  leave: boolean;
  busy: boolean;
  onStay: () => void;
  onGo: () => void;
}) {
  const stay = useRef<HTMLButtonElement>(null);
  // The match screen draws again ten times a second: the focus moves to Keep playing once, and Escape reads the latest onStay.
  const close = useRef(onStay);
  close.current = busy ? () => undefined : onStay;
  useEffect(() => {
    stay.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") close.current();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const level = view.campaign?.level;
  const wait = view.leaveWait ?? 0;
  const verb = leave ? "Leave" : "Surrender";
  const what = quitWhat(level, wait);
  // In a 2v2, a player only votes: their team surrenders once its other player does too. A bot does not vote.
  const alone = !!mate && !mate.bot && !mate.surrendered;
  const body = quitBody(alone, level, wait);

  return (
    <>
      <div className="leave-backdrop" onClick={busy ? undefined : onStay} />
      <div
        className="leave-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="leave-title"
        aria-describedby="leave-body"
      >
        <span className="leave-face">
          <RaceArt race={me.race} size={76} />
        </span>
        <h2 id="leave-title">
          {verb} {what}?
        </h2>
        <p id="leave-body">{body}</p>
        {wait > 0 && (
          <div className="leave-wait">
            <span aria-hidden="true">⏳</span>
            <span>
              <b>You can't use Find a player for {duration(wait)}.</b>
              <small>Bots and the story stay open.</small>
            </span>
          </div>
        )}
        <div className="leave-buttons">
          <button type="button" ref={stay} className="leave-stay" disabled={busy} onClick={onStay}>
            Keep playing
          </button>
          <button type="button" className="leave-go" disabled={busy} onClick={onGo}>
            {busy ? "Surrendering…" : verb}
          </button>
        </div>
      </div>
    </>
  );
}

/** "5 min", or "45 s" under a minute. */
const duration = (secondsLeft: number) =>
  secondsLeft >= 60 ? `${Math.ceil(secondsLeft / 60)} min` : `${secondsLeft} s`;
