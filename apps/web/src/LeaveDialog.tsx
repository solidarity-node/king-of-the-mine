import { useEffect, useRef } from "react";
import type { MatchView, SeatView } from "@clickerwars/core";
import { RaceArt } from "./RaceArt.tsx";

/**
 * "Are you sure?" before a player gives up a match, from ‹ or from
 * the menu's Surrender (option A of public/mockups/leave-match.html). In a
 * ranked match it says how long "Find a player" stays closed: the server's
 * wait, read in the match view (leaveWait), not a copy of the rule.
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
  /** From ‹: give up and go home. From the menu: give up and stay to see the end. */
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
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const level = view.campaign?.level;
  const wait = view.leaveWait ?? 0;
  const verb = leave ? "Leave" : "Give up";
  const what = level ? `level ${level}` : wait > 0 ? "this ranked match" : "the match";
  // In a 2v2, a player only votes: their team gives up once its other player does too. A bot does not vote.
  const alone = mate && !mate.bot && !mate.surrendered;
  const body = alone
    ? "You give up. Your teammate plays on alone; if they give up too, your team loses."
    : level
      ? "You give up this try. You can play the level again from the map."
      : wait > 0
        ? "You give up: it counts as a loss, and your rating drops."
        : "You give up: it counts as a loss.";

  return (
    <>
      <div className="leave-backdrop" onClick={busy ? undefined : onStay} />
      <div className="leave-dialog" role="dialog" aria-modal="true" aria-labelledby="leave-title" aria-describedby="leave-body">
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
          <button ref={stay} className="leave-stay" disabled={busy} onClick={onStay}>
            Keep playing
          </button>
          <button className="leave-go" disabled={busy} onClick={onGo}>
            {busy ? "Giving up…" : verb}
          </button>
        </div>
      </div>
    </>
  );
}

/** "5 min", or "45 s" under a minute. */
const duration = (s: number) => (s >= 60 ? `${Math.ceil(s / 60)} min` : `${s} s`);
