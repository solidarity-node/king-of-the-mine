import { Format, Length, Race } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import {
  asMuchText,
  charactersText,
  count,
  durationWords,
  formatName,
  gems,
  guardTapText,
  howOftenText,
  lengthName,
  nameProblem,
  nameRuleText,
  percent,
  perSecond,
  playerName,
  raceName,
  races,
  seconds,
  shortAddress,
  timesText,
  wholePercent,
} from "../../src/lib/names.ts";

describe("names", () => {
  it("names the four races, in the order of the Race enum", () => {
    expect(races.map((entry) => entry.race)).toEqual([Race.Gnome, Race.Goblin, Race.Dwarf, Race.Sprite]);
    expect(raceName(Race.Dwarf)).toBe("Rock Golems");
    expect(raceName(-1)).toBe("Hidden");
    expect(raceName(9, "?")).toBe("?");
  });

  it("writes a share in basis points as a percent", () => {
    expect(percent(5000)).toBe("50 %");
    expect(percent(1250)).toBe("12.5 %");
    expect(wholePercent(1250)).toBe("13 %");
    expect(wholePercent(2000)).toBe("20 %");
  });

  it("names formats and lengths", () => {
    expect(formatName(Format.Duel)).toBe("1v1");
    expect(formatName(Format.Teams)).toBe("2v2");
    expect(lengthName(Length.Short, [180, 300, 900])).toBe("3 min");
    expect(lengthName(Length.Long, [180, 300, 900])).toBe("15 min");
    expect(lengthName(Length.Medium, [180, 90, 900])).toBe("90 s");
    expect(lengthName(Length.Long, undefined)).toBe("Long");
    expect(lengthName(7 as Length, undefined)).toBe("?");
  });

  it("writes numbers and milli-gems", () => {
    expect(count(1250)).toBe("1,250");
    expect(gems(1_234_567)).toBe("1,235");
    expect(gems(1500, 1)).toBe("1.5");
    expect(perSecond(2500)).toBe("2.50 / s");
  });

  it("names a player by their name, or else their number", () => {
    expect(playerName({ name: "bob", playerId: 3 })).toBe("bob");
    expect(playerName({ name: "", playerId: 3 })).toBe("Player #3");
  });

  it("shortens an address", () => {
    expect(shortAddress("g1abcdefghijklmnop")).toBe("g1abcd…mnop");
    expect(shortAddress("")).toBe("");
  });

  it("writes a time as seconds, or minutes and seconds", () => {
    expect(seconds(42.2)).toBe("43 s");
    expect(seconds(-3)).toBe("0 s");
    expect(seconds(75)).toBe("1:15");
    expect(seconds(600)).toBe("10:00");
    expect(seconds(125)).toBe("2:05"); // a story level's length
  });

  it("writes a duration in words", () => {
    expect(durationWords(180)).toBe("3 minutes");
    expect(durationWords(60)).toBe("1 minute");
    expect(durationWords(90)).toBe("90 seconds");
  });

  it("says how often, from the seconds between two times", () => {
    expect(howOftenText(1)).toBe("once a second");
    expect(howOftenText(0.5)).toBe("2 times a second");
    expect(howOftenText(3)).toBe("every 3 s");
    expect(guardTapText(10_000)).toBe("as much as one of your taps");
    expect(guardTapText(2_500)).toBe("25 % of one of your taps");
  });

  it("writes a multiplier in basis points", () => {
    expect(timesText(20_000)).toBe("×2");
    expect(timesText(15_000)).toBe("×1.5");
    expect(timesText(12_500)).toBe("×1.25");
    expect(asMuchText(20_000)).toBe("twice as much");
    expect(asMuchText(30_000)).toBe("×3 as much");
  });

  it("says the server's rule of names", () => {
    const rule = { min: 3, max: 16, allowed: "abcdefghijklmnopqrstuvwxyz0123456789_", level: 5 };
    expect(charactersText(rule.allowed)).toBe("a-z, 0-9, _");
    expect(charactersText("ab_")).toBe("a, b, _");
    expect(nameRuleText(rule)).toBe("3 to 16: a-z, 0-9, _");
    expect(nameProblem("gem_digger", rule)).toBeNull();
    expect(nameProblem("ab", rule)).toBe("A name has 3 to 16 characters: a-z, 0-9, _.");
    expect(nameProblem("gem-digger", rule)).not.toBeNull();
    expect(nameProblem("a".repeat(17), rule)).not.toBeNull();
  });
});
