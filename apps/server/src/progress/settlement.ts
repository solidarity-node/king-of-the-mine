// What a settled match counts for off chain, in one place and in this
// order: a story level counts for
// the story only; any other match counts for the daily challenges first,
// then for the experience, which adds the challenges' bonus (SeatState.bonusXP).

import type { MatchState } from "../game/match.ts";
import type { Profiles } from "../players/profiles.ts";
import type { Campaign } from "./campaign.ts";
import type { Challenges } from "./challenges.ts";

export class Settlement {
  constructor(
    private readonly deps: {
      campaign: Pick<Campaign, "countLevel">;
      challenges: Pick<Challenges, "countMatch">;
      profiles: Pick<Profiles, "countExperience">;
    },
  ) {}

  /** Counts a match Games just settled. */
  countSettled(match: MatchState): void {
    if (match.level) {
      this.deps.campaign.countLevel(match);
      return;
    }
    this.deps.challenges.countMatch(match);
    this.deps.profiles.countExperience(match);
  }
}
