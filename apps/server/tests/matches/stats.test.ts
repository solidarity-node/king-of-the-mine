import { MemoryStorage } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import { Forbidden, Invalid } from "../../src/errors.ts";
import { TapStats } from "../../src/matches/stats.ts";

describe("tap statistics", () => {
  it("keep the highest count of each player of a match", () => {
    const stats = new TapStats(new MemoryStorage(), (id, address) => id === 1 && address === "g1me");
    expect(stats.record("g1me", { matchId: 1, taps: 40 })).toEqual({ taps: 40 });
    expect(stats.record("g1me", { matchId: 1, taps: 12 })).toEqual({ taps: 40 });
    expect(stats.forMatch(1)).toEqual({ g1me: 40 });
    expect(() => stats.record("g1other", { matchId: 1, taps: 5 })).toThrow(Forbidden);
    expect(() => stats.record("g1me", { matchId: 1, taps: 1e9 })).toThrow(Invalid);
  });
});
