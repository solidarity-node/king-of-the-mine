import { Goal, type MatchCampaign } from "@kingofthemine/core";
import { Nugget } from "../ui/Rewards.tsx";
import { gems } from "../lib/names.ts";
import { goalProgress, goalText, inSentence, secondGoal } from "./goals.ts";
import { Stars } from "./Stars.tsx";

/** The end of a story level, in the match screen: the stars, the hoard against the thresholds, the goal, what the first clear gave, and what next. */
export function LevelResultCard({
  c,
  busy,
  onNext,
  onReplay,
  onMap,
}: {
  c: MatchCampaign;
  busy: boolean;
  onNext: () => void;
  onReplay: () => void;
  onMap: () => void;
}) {
  const result = c.result;
  if (!result) return <p className="center">Counting your stars…</p>;
  const top = c.stars[2] * 1.2;
  const pos = (v: number) => `${Math.min(100, (100 * v) / top)}%`;
  const second = secondGoal(c);
  // The second goal at the end, as the result counted it.
  const secondAtEnd = secondGoal({ ...c, value2: result.value2 ?? 0 });
  const nextLevel = result.cleared && result.next;
  return (
    <section className="story-result" aria-label="Level result">
      <h2 className={result.cleared ? "" : "miss"}>{result.cleared ? `Level ${c.level} cleared!` : "Not yet!"}</h2>
      <p className="story-sub">{c.name}</p>
      <Stars n={result.stars} className="story-result-stars" />
      <div className="story-meter" role="img" aria-label={`Your hoard: ${gems(result.hoard)} gems`}>
        <i style={{ width: pos(result.hoard) }} />
        {c.stars.map((threshold, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the thresholds are a fixed tuple: a place is a number of stars
          <span key={i} style={{ left: pos(threshold) }}>
            <Stars n={i + 1} of={i + 1} />
            <em>{gems(threshold)}</em>
          </span>
        ))}
      </div>
      <p className="story-sub">
        Your hoard: <b>{gems(result.hoard)} gems</b>
      </p>
      <div className={`story-goal-line ${result.cleared ? "ok" : "miss"}`}>
        {result.cleared ? "✓" : "✗"} {goalText(c)}
        {c.goal !== Goal.Win && c.goal !== Goal.WinWithHero ? ` · ${goalProgress({ ...c, value: result.value })}` : ""}
      </div>
      {second && (
        <div className={`story-goal-line ${result.cleared ? "ok" : "miss"}`}>
          and {inSentence(goalText(second))}
          {c.goal2 !== Goal.Win && secondAtEnd ? ` · ${goalProgress({ ...c, ...secondAtEnd })}` : ""}
        </div>
      )}
      {result.first ? (
        <div className="story-reward">
          {(result.nuggets ?? 0) > 0 && (
            <span className="story-pill">
              <Nugget size={18} />+{result.nuggets}
            </span>
          )}
          {result.title && <span className="story-title-chip">New title! Wear it from your card.</span>}
        </div>
      ) : (
        result.best !== undefined &&
        result.best > 0 && (
          <p className="story-sub">
            Best: {result.best} star{result.best > 1 ? "s" : ""}
          </p>
        )
      )}
      <div className="story-buttons">
        {nextLevel ? (
          <button type="button" className="story-big wide" disabled={busy} onClick={onNext}>
            Next level
          </button>
        ) : (
          <button type="button" className="story-big wide" disabled={busy} onClick={onReplay}>
            {result.cleared ? "Play again" : "Try again"}
          </button>
        )}
        {nextLevel ? (
          <button type="button" className="story-big ghost" disabled={busy} onClick={onReplay}>
            Replay
          </button>
        ) : null}
        <button type="button" className={`story-big ghost ${nextLevel ? "" : "wide"}`} onClick={onMap}>
          The map
        </button>
      </div>
    </section>
  );
}
