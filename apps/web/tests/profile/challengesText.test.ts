import type { Achievement } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import {
  candleLabel,
  firstShown,
  hoursAndMinutes,
  medalTier,
  nextThreshold,
  shelvesOf,
  streakCandles,
  streakTitle,
} from "../../src/profile/challengesText.ts";

const achievement = (fields: Partial<Achievement>) =>
  ({ id: "a", got: 0, n: 0, tiers: [10, 50, 100], medals: [1, 2, 3], ...fields }) as Achievement;

describe("the notice board's words", () => {
  it("counts down in hours and minutes", () => {
    expect(hoursAndMinutes(7 * 3600 + 12 * 60)).toBe("7 h 12 min");
    expect(hoursAndMinutes(61)).toBe("2 min");
    expect(hoursAndMinutes(-5)).toBe("0 min");
  });

  it("lights the candles of this week of the streak", () => {
    expect(streakCandles({ days: 0, today: false, prize: 0 })).toEqual({ lit: 0, today: 0 });
    expect(streakCandles({ days: 3, today: true, prize: 0 })).toEqual({ lit: 3, today: 2 });
    expect(streakCandles({ days: 3, today: false, prize: 0 })).toEqual({ lit: 3, today: 3 });
    expect(streakCandles({ days: 7, today: true, prize: 0 })).toEqual({ lit: 7, today: 6 });
    expect(streakCandles({ days: 8, today: false, prize: 0 })).toEqual({ lit: 1, today: 1 });
  });

  it("words the candles and the streak", () => {
    expect(candleLabel(2, 2)).toBe("Today");
    expect(candleLabel(6, 2)).toBe("Prize");
    expect(candleLabel(0, 2)).toBe("Day 1");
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
