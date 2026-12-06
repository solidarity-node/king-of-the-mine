import { describe, expect, test } from "vitest";
import type { MatchState } from "../../src/game/match.ts";
import { Settlement } from "../../src/progress/settlement.ts";

describe("settlement", () => {
  test("a match counts for the challenges, then the experience; a story level for the story only", () => {
    const calls: string[] = [];
    const settlement = new Settlement({
      campaign: { settle: (m) => void calls.push(`campaign ${m.id}`) },
      challenges: { settle: (m) => void calls.push(`challenges ${m.id}`) },
      profiles: { settle: (m) => void calls.push(`profiles ${m.id}`) },
    });
    settlement.settle({ id: 1 } as MatchState);
    settlement.settle({ id: 2, level: {} } as MatchState);
    expect(calls).toEqual(["challenges 1", "profiles 1", "campaign 2"]);
  });
});
