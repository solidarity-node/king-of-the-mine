import type { Fork, SeatView } from "@kingofthemine/core";
import { forks, pathName, type ForkText } from "./actions/pathRows.ts";
import type { ActionProps } from "./actions/rows.ts";
import { Art } from "../ui/Art.tsx";
import { playerName } from "../lib/names.ts";

// The paths at milestones: when a fork opens, two
// cards come up over the match; the player takes one, or decides later in
// the Build or Click sheet (actions/pathRows.ts). Under each score, the paths
// the seat took.

/** The first fork open for the player that they have not left for later. */
function openFork(props: ActionProps, later: number[]): ForkText | null {
  if (props.view.status !== "running") return null;
  return forks.find((fork) => props.me.forkOpen?.[fork.fork] && !later.includes(fork.fork)) ?? null;
}

/** The two cards of a fork, over the match, at the milestone. */
export function PathPick({
  props,
  later,
  onLater,
}: {
  props: ActionProps;
  later: number[];
  onLater: (fork: Fork) => void;
}) {
  const fork = openFork(props, later);
  if (!fork) return null;
  const { view, me, target, act, session } = props;
  const theirs = target ? pathName(target, fork.fork) : null;
  return (
    <>
      <div className="pick-scrim" onClick={() => onLater(fork.fork)} />
      <section className="pick" role="dialog" aria-labelledby="pick-title">
        <h3 id="pick-title">{fork.reached(me)}!</h3>
        <p>
          Pick a path for the rest of the match. It is free{target ? `, and ${playerName(target)} will see it` : ""}.
        </p>
        <div className="pick-cards">
          {fork.paths.map((path, i) => (
            <button
              type="button"
              key={path.name}
              className={`pick-card ${path.style}`}
              onClick={() => act(() => session.client.choosePath(view.id, fork.fork, i + 1))}
            >
              <Art name={path.art} size={46} />
              <span className={`path-tag ${path.style}`}>{path.style}</span>
              <b>{path.name}</b>
              <small>{path.effect}</small>
              <small className="pick-gain">{path.gain(me.pathGain?.[fork.fork]?.[i] ?? 0, view)}</small>
            </button>
          ))}
        </div>
        {target && theirs && (
          <p className="pick-them">
            {playerName(target)} took <b>{theirs}</b>.
          </p>
        )}
        <button type="button" className="pick-later" onClick={() => onLater(fork.fork)}>
          Decide later, in {fork.sheet}
        </button>
      </section>
    </>
  );
}

/** The paths a seat took, as small chips under its score: the opponent's are in sight. */
export function PathChips({ seat }: { seat: SeatView }) {
  const taken = forks.flatMap((fork) => {
    const path = fork.paths[(seat.paths?.[fork.fork] ?? 0) - 1];
    return path ? [{ fork, path }] : [];
  });
  if (taken.length === 0) return null;
  return (
    <span className="path-chips">
      {taken.map(({ fork, path }) => (
        <span key={fork.fork} className={`path-tag ${path.style}`}>
          {path.name}
        </span>
      ))}
    </span>
  );
}
