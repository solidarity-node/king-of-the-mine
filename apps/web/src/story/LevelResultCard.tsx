import { Goal, type MatchCampaign } from "@kingofthemine/core";
import { Nugget } from "../ui/Rewards.tsx";
import { gems } from "../lib/names.ts";
import { goalProgress, goalText, inSentence, secondGoal } from "./goals.ts";
import { Stars, starNumbers } from "./Stars.tsx";

/** The end of a story level, in the match screen: the stars, the hoard against the thresholds, the goal, the experience, what the first clear gave, and what next. */
export function LevelResultCard({
  campaign,
  xp,
  busy,
  onNext,
  onReplay,
  onMap,
}: {
  campaign: MatchCampaign;
  /** The experience the level gave, once the server counted it. */
  xp?: number;
  busy: boolean;
  onNext: () => void;
  onReplay: () => void;
  onMap: () => void;
}) {
  const result = campaign.result;
  if (!result) return <p className="center">Counting your stars…</p>;
  // The meter ends a little past the third star's hoard.
  const meterEnd = campaign.stars[2] * 1.2;
  const meterAt = (hoard: number) => `${Math.min(100, (100 * hoard) / meterEnd)}%`;
  const second = secondGoal(campaign);
  // The second goal at the end, as the result counted it.
  const secondAtEnd = secondGoal({ ...campaign, value2: result.value2 ?? 0 });
  const nextLevel = result.cleared && result.next;
  return (
    <section className="story-result" aria-label="Level result">
      <h2 className={result.cleared ? "" : "miss"}>
        {result.cleared ? `Level ${campaign.level} cleared!` : "Not yet!"}
      </h2>
      <p className="story-sub">{campaign.name}</p>
      <Stars filled={result.stars} className="story-result-stars" />
      <div className="story-meter" role="img" aria-label={`Your hoard: ${gems(result.hoard)} gems`}>
        <i style={{ width: meterAt(result.hoard) }} />
        {starNumbers(3).map((stars) => {
          const threshold = campaign.stars[stars - 1] ?? 0;
          return (
            <span key={stars} style={{ left: meterAt(threshold) }}>
              <Stars filled={stars} of={stars} />
              <em>{gems(threshold)}</em>
            </span>
          );
        })}
      </div>
      <p className="story-sub">
        Your hoard: <b>{gems(result.hoard)} gems</b>
      </p>
      <div className={`story-goal-line ${result.cleared ? "ok" : "miss"}`}>
        {result.cleared ? "✓" : "✗"} {goalText(campaign)}
        {campaign.goal !== Goal.Win && campaign.goal !== Goal.WinWithHero
          ? ` · ${goalProgress({ ...campaign, value: result.value })}`
          : ""}
      </div>
      {second && (
        <div className={`story-goal-line ${result.cleared ? "ok" : "miss"}`}>
          and {inSentence(goalText(second))}
          {campaign.goal2 !== Goal.Win && secondAtEnd ? ` · ${goalProgress({ ...campaign, ...secondAtEnd })}` : ""}
        </div>
      )}
      {((xp ?? 0) > 0 || result.first) && (
        <div className="story-reward">
          {(xp ?? 0) > 0 && <span className="story-pill">+{xp} XP</span>}
          {result.first && (result.nuggets ?? 0) > 0 && (
            <span className="story-pill">
              <Nugget size={18} />+{result.nuggets}
            </span>
          )}
          {result.first && result.title && <span className="story-title-chip">New title! Wear it from your card.</span>}
        </div>
      )}
      {!result.first && result.best !== undefined && result.best > 0 && (
        <p className="story-sub">
          Best: {result.best} star{result.best > 1 ? "s" : ""}
        </p>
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
