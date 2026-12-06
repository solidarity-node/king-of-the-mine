import { describe, expect, test } from "vitest";
import { Format, Length, MemoryStorage, Race } from "@kingofthemine/core";
import { MemoryGameStore } from "../../src/db/games.ts";
import { Games } from "../../src/game/games.ts";
import { matchXP, progress } from "../../src/game/xp.ts";
import { Profiles } from "../../src/players/profiles.ts";

const day = 86_400;

describe("experience", () => {
  test("the level curve is the chain's (levels.gno)", () => {
    const cases: Array<[number, number, number, number]> = [
      [0, 1, 0, 50],
      [49, 1, 49, 50],
      [50, 2, 0, 100],
      [150, 3, 0, 150],
      [500, 5, 0, 250],
      [2249, 9, 449, 450],
      [2250, 10, 0, 500],
      [2750, 11, 0, 500],
      [2250 + 500 * 990 + 7, 1000, 7, 500],
    ];
    for (const [xp, level, levelXp, nextLevelXp] of cases) {
      expect(progress(xp)).toEqual({ level, levelXp, nextLevelXp });
    }
  });

  test("a match gives 10 XP a minute, half as much again for a win, 100 for the first win of the day", () => {
    expect(matchXP(240, true, true, 0)).toBe(160);
    expect(matchXP(240, false, true, 0)).toBe(40);
    expect(matchXP(240, true, false, 0)).toBe(60);
    expect(matchXP(900, true, true, 0)).toBe(325);
    expect(matchXP(100, true, true, 0)).toBe(24); // under 2 minutes: no daily bonus
    expect(matchXP(-10, false, false, 0)).toBe(0); // surrendered in the countdown
    expect(matchXP(240, true, false, 200)).toBe(260); // the challenges' experience adds
  });

  test("the server counts each player's experience at the settlement, under their home", () => {
    let now = 10 * day;
    const store = new MemoryGameStore();
    const games = new Games(store, () => now);
    const kv = new MemoryStorage();
    const homes = new Map([["alice-phone", "alice-guest"]]);
    const profiles = new Profiles(kv, (address) => homes.get(address) ?? address);
    games.onSettle = (match) => profiles.countExperience(match);
    games.player("flint", true, "Flint (bot)");

    const duel = (first: string, second: string, winner: string) => {
      const id = games.create(first, Format.Duel, Length.Short, Race.Gnome);
      games.join(id, second, Race.Goblin);
      now += 10;
      games.play(id, winner === first ? second : first, [{ kind: "surrender" }]);
      now += 400;
      games.sweep();
      return games.match(id);
    };
    // A surrender in the countdown: no play, so no experience, and no daily bonus.
    let match = duel("alice-guest", "flint", "alice-guest");
    expect(match.seats.map((seat) => seat.xp)).toEqual([0, undefined]);
    expect(profiles.get("alice-guest").xp).toBe(0);

    // Played matches: the second key of alice shares her home.
    const id = games.create("alice-phone", Format.Duel, Length.Short, Race.Gnome);
    games.join(id, "bob", Race.Goblin);
    now += 150; // the countdown, then some play
    games.play(id, "bob", [{ kind: "surrender" }]);
    now += 400;
    games.sweep();
    match = games.match(id);
    const alice = match.seats[0]!;
    expect(match.winner).toBe(alice.team);
    expect(alice.xp).toBeGreaterThan(match.seats[1]!.xp!);
    expect(alice.xpBefore).toBe(0);
    expect(profiles.get("alice-guest").xp).toBe(alice.xp);
    expect(profiles.get("alice-phone").xp).toBe(alice.xp);
  });

  test("a player whose experience the chain kept before keeps it, already on chain", () => {
    const kv = new MemoryStorage();
    kv.set("profile/old", JSON.stringify({ xp: 700, level: 5, levelXp: 200, nextLevelXp: 250, title: "", frame: "" }));
    const profiles = new Profiles(kv, (address) => address);
    expect(profiles.get("old").level).toBe(5);
  });
});
