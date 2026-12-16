import { describe, expect, test } from "vitest";
import type { MatchState } from "../../src/game/match.ts";
import { Settlement } from "../../src/progress/settlement.ts";

describe("settlement", () => {
  test("a match counts for the challenges, then the experience; a story level for the story, then the experience", () => {
    const calls: string[] = [];
    const settlement = new Settlement({
      campaign: { countLevel: (match) => void calls.push(`campaign ${match.id}`) },
      challenges: { countMatch: (match) => void calls.push(`challenges ${match.id}`) },
      profiles: { countExperience: (match) => void calls.push(`profiles ${match.id}`) },
    });
    settlement.countSettled({ id: 1 } as MatchState);
    settlement.countSettled({ id: 2, level: {} } as MatchState);
    expect(calls).toEqual(["challenges 1", "profiles 1", "campaign 2", "profiles 2"]);
  });
});
