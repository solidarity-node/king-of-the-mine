import type { MatchView } from "@kingofthemine/core";
import { countdownAt, endText } from "./matchText.ts";

// The start and the end of a match: the big countdown, then "Go!",
// and the stamp while the last gems are counted. They show over the arena
// (ArenaMoment), or on the crystal on a device without 3D (Crystal.tsx).

/** The countdown's big number, then "Go!"; a new key each second replays its animation. */
export function CountdownNumber({ startsIn }: { startsIn: number }) {
  const secondsToGo = Math.ceil(startsIn);
  return (
    <span key={secondsToGo > 0 ? secondsToGo : "go"} className={`countdown-number ${secondsToGo > 0 ? "" : "go"}`}>
      {secondsToGo > 0 ? secondsToGo : "Go!"}
    </span>
  );
}

/** "Time's up!", or "Game over!" after a surrender, stamped while the last gems are counted. */
export function EndStamp({ view }: { view: MatchView }) {
  return <div className="times-up">{endText(view)}</div>;
}

/** The countdown before the start, and the end's stamp, in the middle of the arena. */
export function ArenaMoment({ view, serverTime }: { view: MatchView; serverTime: number }) {
  const startsIn = countdownAt(view, serverTime);
  if (startsIn !== null) {
    return (
      <div className="arena-moment" role="timer" aria-live="assertive">
        <CountdownNumber startsIn={startsIn} />
      </div>
    );
  }
  if (view.status === "ended") {
    return (
      <div className="arena-moment">
        <EndStamp view={view} />
      </div>
    );
  }
  return null;
}
