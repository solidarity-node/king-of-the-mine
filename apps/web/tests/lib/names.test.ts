import { Format, Length, Race } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import {
  count,
  formatName,
  gems,
  lengthName,
  percent,
  perSecond,
  playerName,
  raceName,
  races,
  seconds,
  shortAddress,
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
    expect(lengthName(Length.Short)).toBe("3 min");
    expect(lengthName(Length.Long)).toBe("15 min");
    expect(lengthName(7 as Length)).toBe("?");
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
});
