import type { MatchCampaign } from "@kingofthemine/core";
import { goalProgress, goalText, inSentence, secondGoal, twistsOf } from "../story/goals.ts";
import { TwistChips } from "../story/TwistChips.tsx";

/** In a story level, over the arena: the goal and how far the player is, then the level's rules. */
export function StoryGoalChip({ campaign }: { campaign: MatchCampaign }) {
  const second = secondGoal(campaign);
  const progress = goalProgress(campaign);
  const secondProgress = second ? goalProgress({ ...campaign, ...second }) : "";
  return (
    <div className="story-goal-wrap">
      <div className="story-goal-chip" aria-live="polite">
        <small>
          Level {campaign.level} · {second ? "both goals" : "goal"}
        </small>
        <b>
          {goalText(campaign)}
          {progress && <em> · {progress}</em>}
        </b>
        {second && (
          <b className="story-goal-and">
            and {inSentence(goalText(second))}
            {secondProgress && <em> · {secondProgress}</em>}
          </b>
        )}
      </div>
      {campaign.rules && (
        <TwistChips twists={twistsOf(campaign.rules, campaign.rules.botStock).filter((x) => x.kind !== "must")} mini />
      )}
    </div>
  );
}
