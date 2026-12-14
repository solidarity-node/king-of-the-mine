import type { MatchView } from "@kingofthemine/core";
import { hurry, timeLeft } from "./matchText.ts";

/** The round buttons over the arena: ‹ to leave, the clock, ? for the match menu. */
export function ArenaHud({
  view,
  serverTime,
  canSurrender,
  onBack,
  onMenu,
}: {
  view: MatchView;
  serverTime: number;
  /** Whether ‹ asks before giving the match up, or simply goes home. */
  canSurrender: boolean;
  onBack: () => void;
  onMenu: () => void;
}) {
  return (
    <div className="arena-hud">
      <button
        type="button"
        className="arena-round"
        onClick={onBack}
        aria-label={canSurrender ? "Leave the match" : "Back to the home page"}
      >
        ‹
      </button>
      <span className={`arena-timer ${hurry(view, serverTime) ? "hurry" : ""}`}>⏱ {timeLeft(view, serverTime)}</span>
      <button type="button" className="arena-round" onClick={onMenu} aria-label="Match menu">
        ?
      </button>
    </div>
  );
}
