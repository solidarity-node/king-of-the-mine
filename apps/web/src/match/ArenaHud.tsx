import type { MatchView } from "@kingofthemine/core";
import { hurry, timeLeft } from "./matchText.ts";

/** The round buttons over the arena: ‹ to leave, the clock, … to say something, ? for the match menu. */
export function ArenaHud({
  view,
  t,
  canSurrender,
  saying,
  onBack,
  onSay,
  onMenu,
}: {
  view: MatchView;
  t: number;
  /** Whether ‹ asks before giving the match up, or simply goes home. */
  canSurrender: boolean;
  saying: boolean;
  onBack: () => void;
  onSay: () => void;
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
      <span className={`arena-timer ${hurry(view, t) ? "hurry" : ""}`}>⏱ {timeLeft(view, t)}</span>
      <button type="button" className="arena-round" onClick={onSay} aria-label="Say something" aria-expanded={saying}>
        …
      </button>
      <button type="button" className="arena-round" onClick={onMenu} aria-label="Match menu">
        ?
      </button>
    </div>
  );
}
