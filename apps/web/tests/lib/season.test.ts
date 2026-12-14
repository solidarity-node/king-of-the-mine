import { describe, expect, it } from "vitest";
import { seasonName, seasonText, timeLeft } from "../../src/lib/season.ts";

const now = 1_800_000_000;
const day = 86_400;

describe("the seasons", () => {
  it("names a season", () => {
    expect(seasonName(0)).toBe("Preseason");
    expect(seasonName(3)).toBe("Season 3");
  });

  it("says a wait in its largest unit", () => {
    expect(timeLeft(5 * day + 3_600)).toBe("5 days");
    expect(timeLeft(day)).toBe("1 day");
    expect(timeLeft(2 * 3_600 + 59)).toBe("2 hours");
    expect(timeLeft(3_600)).toBe("1 hour");
    expect(timeLeft(12 * 60 + 30)).toBe("12 minutes");
    expect(timeLeft(20)).toBe("1 minute");
  });

  it("says the season running and when it ends", () => {
    expect(seasonText({ season: 2, start: now - day, end: now + 5 * day, lengthDays: 30 }, now)).toBe(
      "Season 2 · ends in 5 days",
    );
    expect(seasonText({ season: 0, start: 0, end: now + 3 * day, lengthDays: 0 }, now)).toBe(
      "Preseason · Season 1 starts in 3 days",
    );
    expect(seasonText({ season: 4, start: now - day, end: 0, lengthDays: 0 }, now)).toBe("Season 4");
    expect(seasonText({ season: 0, start: 0, end: 0, lengthDays: 0 }, now)).toBe("Preseason");
    // An end already gone: the chain is read again within a few seconds.
    expect(seasonText({ season: 2, start: now - day, end: now - 1, lengthDays: 30 }, now)).toBe("Season 2");
  });
});
