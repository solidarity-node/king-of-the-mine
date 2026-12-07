import type { MatchView } from "@kingofthemine/core";
import { Sheet } from "../ui/Sheet.tsx";
import { SoundToggle } from "../ui/SoundToggle.tsx";
import { logItems } from "./logLines.ts";
import { matchTitle, rankedMatch } from "./matchText.ts";

/** The sheet behind the arena's "?": the rules in five lines, the sound, the log, and Surrender. */
export function MatchMenu({
  view,
  lengthSeconds,
  myId,
  open,
  onClose,
  onSurrender,
}: {
  view: MatchView;
  /** How long a match of each length lasts (HelpFacts.seconds); undefined until it is read. */
  lengthSeconds: readonly number[] | undefined;
  myId: number | null;
  open: boolean;
  onClose: () => void;
  /** Opens "Are you sure?"; null once the player can no longer surrender. */
  onSurrender: (() => void) | null;
}) {
  return (
    <Sheet
      open={open}
      title={
        <>
          {matchTitle(view, lengthSeconds)}
          {rankedMatch(view) ? " · ranked" : ""}
        </>
      }
      label="Match menu"
      onClose={onClose}
    >
      <ShortHowToPlay maxHeroes={view.maxHeroes} />
      <SoundToggle />
      <Log view={view} myId={myId} />
      {onSurrender && (
        <p className="center">
          <button type="button" className="btn ghost small" onClick={onSurrender}>
            Surrender
          </button>
        </p>
      )}
    </Sheet>
  );
}

/** The rules in five lines, for a player in the middle of a match. */
function ShortHowToPlay({ maxHeroes }: { maxHeroes: number }) {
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
          <b>Hire up to {maxHeroes} heroes</b>: they stand in front of the crystal. When a hero's ring turns green, tap
          the hero to fire its power.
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

/** The log: what happened lately, newest first. */
function Log({ view, myId }: { view: MatchView; myId: number | null }) {
  if ((view.log ?? []).length === 0) return null;
  return (
    <section className="log-card">
      <h4>What happened</h4>
      <ul className="log">
        {logItems(view, myId).map((item) => (
          <li key={item.key}>{item.text}</li>
        ))}
      </ul>
    </section>
  );
}
