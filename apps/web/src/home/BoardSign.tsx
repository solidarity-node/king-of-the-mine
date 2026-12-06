import type { ChallengesView } from "@kingofthemine/core";
import { Art } from "../ui/Art.tsx";
import { artOr } from "../lib/artName.ts";
import { boardNote } from "./homeText.ts";

/** The wooden sign of the home page: today's three notes, and what is left; it opens the notice board. */
export function BoardSign({ view, onClick }: { view: ChallengesView; onClick: () => void }) {
  const done = view.daily.filter((challenge) => challenge.n >= challenge.of).length;
  const chest = view.chest.ready && !view.chest.opened;
  return (
    <button type="button" className={`home-board ${chest ? "ready" : ""}`} onClick={onClick}>
      <span className="home-board-notes" aria-hidden="true">
        {view.daily.map((challenge) => (
          <span key={challenge.id} className={challenge.n >= challenge.of ? "done" : ""}>
            <Art name={artOr(challenge.art)} size={24} />
          </span>
        ))}
      </span>
      <span className="home-board-text">
        <b>Challenges · {done}/3</b>
        <small>{boardNote(view, done)}</small>
      </span>
    </button>
  );
}
