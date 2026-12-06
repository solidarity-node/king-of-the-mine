import { MemoryStorage } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import { Forbidden, Invalid } from "../../src/errors.ts";
import { ClickStats } from "../../src/matches/stats.ts";

describe("click statistics", () => {
  it("keep the highest count of each player of a match", () => {
    const stats = new ClickStats(new MemoryStorage(), (id, address) => id === 1 && address === "g1me");
    expect(stats.record("g1me", { matchId: 1, clicks: 40 })).toEqual({ clicks: 40 });
    expect(stats.record("g1me", { matchId: 1, clicks: 12 })).toEqual({ clicks: 40 });
    expect(stats.forMatch(1)).toEqual({ g1me: 40 });
    expect(() => stats.record("g1other", { matchId: 1, clicks: 5 })).toThrow(Forbidden);
    expect(() => stats.record("g1me", { matchId: 1, clicks: 1e9 })).toThrow(Invalid);
  });
});
