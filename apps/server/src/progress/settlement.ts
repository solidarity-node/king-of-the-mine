// What a settled match counts for off chain, in one place and in this order: a story level counts for
// the story only; any other match counts for the daily challenges first,
// then for the experience, which adds the challenges' bonus (SeatState.bonusXP).

import type { MatchState } from "../game/match.ts";
import type { Profiles } from "../players/profiles.ts";
import type { Campaign } from "./campaign.ts";
import type { Challenges } from "./challenges.ts";

export class Settlement {
  constructor(
    private readonly deps: {
      campaign: Pick<Campaign, "settle">;
      challenges: Pick<Challenges, "settle">;
      profiles: Pick<Profiles, "settle">;
    },
  ) {}

  /** Counts a match Games just settled. */
  settle(m: MatchState): void {
    if (m.level) {
      this.deps.campaign.settle(m);
      return;
    }
    this.deps.challenges.settle(m);
    this.deps.profiles.settle(m);
  }
}
