import { describe, expect, it } from "vitest";
import {
  candleLabel,
  firstShown,
  hoursAndMinutes,
  medalTier,
  nextThreshold,
  shelvesOf,
  candlesOf,
  streakPrizeText,
  streakTitle,
} from "../../src/profile/challengesText.ts";
import { achievement } from "../fixtures.ts";

describe("the notice board's words", () => {
  it("counts down in hours and minutes", () => {
    expect(hoursAndMinutes(7 * 3600 + 12 * 60)).toBe("7 h 12 min");
    expect(hoursAndMinutes(61)).toBe("2 min");
    expect(hoursAndMinutes(-5)).toBe("0 min");
  });

  it("lays out the server's cycle of candles, today's among them", () => {
    const streak = { days: 3, today: true, prize: 50, cycle: 7, lit: 3, candle: 2 };
    expect(candlesOf(streak)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(candlesOf({ ...streak, cycle: 5 })).toHaveLength(5);
    expect(candleLabel(2, streak)).toBe("Today");
    expect(candleLabel(6, streak)).toBe("Prize");
    expect(candleLabel(4, { ...streak, cycle: 5 })).toBe("Prize");
    expect(candleLabel(0, streak)).toBe("Day 1");
  });

  it("says the cycle's prize, with the Loyal Miner's first reward until it is earned", () => {
    const streak = { days: 3, today: true, prize: 50, cycle: 7, lit: 3, candle: 2 };
    const loyal = achievement({ id: "loyal-miner", tiers: [7, 30], got: 0, rewards: ["the Lantern", "300 nuggets"] });
    expect(streakPrizeText(streak, [loyal])).toBe("Day 7: +50 nuggets and the Lantern");
    expect(streakPrizeText(streak, [{ ...loyal, got: 1 }])).toBe("Day 7: +50 nuggets");
    expect(streakPrizeText({ ...streak, cycle: 5 }, [loyal])).toBe("Day 5: +50 nuggets");
  });

  it("words the streak", () => {
    expect(streakTitle(0)).toBe("Start a streak today");
    expect(streakTitle(1)).toBe("1 day in a row");
    expect(streakTitle(4)).toBe("4 days in a row");
  });
});

describe("the medals", () => {
  it("shows the medal of the last level earned, and the next threshold", () => {
    expect(medalTier(achievement({}))).toBe(0);
    expect(medalTier(achievement({ got: 2 }))).toBe(2);
    expect(nextThreshold(achievement({ got: 1 }))).toBe(50);
    expect(nextThreshold(achievement({ got: 3 }))).toBe(100);
  });

  it("opens on the first medal started, and shelves them by four", () => {
    const list = [
      achievement({ id: "a", got: 3, n: 120 }),
      achievement({ id: "b", n: 0 }),
      achievement({ id: "c", n: 4 }),
      achievement({ id: "d" }),
      achievement({ id: "e" }),
    ];
    expect(firstShown(list)).toBe(2);
    expect(firstShown([achievement({})])).toBe(0);
    expect(shelvesOf(list).map((shelf) => [shelf.first, shelf.medals.map((medal) => medal.id)])).toEqual([
      [0, ["a", "b", "c", "d"]],
      [4, ["e"]],
    ]);
  });
});
