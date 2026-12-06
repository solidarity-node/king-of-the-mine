import type { MatchView } from "@kingofthemine/core";
import { SoundToggle } from "../ui/SoundToggle.tsx";
import { journalLines } from "./journal.ts";
import { matchTitle, rankedMatch } from "./matchText.ts";

/** The sheet behind the arena's "?": the rules in five lines, the sound, the journal, and Surrender. */
export function MatchMenu({
  view,
  myId,
  open,
  onClose,
  onSurrender,
}: {
  view: MatchView;
  myId: number | null;
  open: boolean;
  onClose: () => void;
  /** Opens "Are you sure?"; null once the player can no longer give up. */
  onSurrender: (() => void) | null;
}) {
  return (
    <>
      {open && <div className="sheet-backdrop" onClick={onClose} />}
      <section className={`sheet ${open ? "open" : ""}`} aria-hidden={!open} aria-label="Match menu">
        {open && (
          <>
            <div className="sheet-head">
              <b>
                {matchTitle(view)}
                {rankedMatch(view) ? " · ranked" : ""}
              </b>
              <button type="button" className="btn small" onClick={onClose} aria-label="Close">
                ✕
              </button>
            </div>
            <ShortHowToPlay />
            <SoundToggle />
            <Journal view={view} myId={myId} />
            {onSurrender && (
              <p className="center">
                <button type="button" className="btn ghost small" onClick={onSurrender}>
                  Surrender
                </button>
              </p>
            )}
          </>
        )}
      </section>
    </>
  );
}

/** The rules in five lines, for a player in the middle of a match. */
function ShortHowToPlay() {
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
          <b>Hire up to 3 heroes</b>: they stand in front of the crystal. When a hero's ring turns green, tap the hero
          to fire its power.
        </li>
        <li>
          <b>Attack</b> with rats, raids and cave-ins: they cross the bridge. When one comes at you, a red bar says how
          to <b>defend</b>.
        </li>
        <li>
          When time runs out, <b>the player with the most gems wins</b>. The crown shows who leads. Spent gems do not
          count!
        </li>
      </ol>
    </section>
  );
}

/** What happened lately, newest first. */
function Journal({ view, myId }: { view: MatchView; myId: number | null }) {
  if ((view.log ?? []).length === 0) return null;
  return (
    <section className="journal-card">
      <h4>What happened</h4>
      <ul className="journal">
        {journalLines(view, myId).map((text, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: plain lines without state, and the log has no id: two entries can read the same
          <li key={i}>{text}</li>
        ))}
      </ul>
    </section>
  );
}
