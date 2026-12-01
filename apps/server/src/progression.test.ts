import { describe, expect, test } from "vitest";
import { Format, Length, MemoryStorage, Race } from "@clickerwars/core";
import { Games, type GameStore } from "./game/games.ts";
import { matchXP, progress } from "./game/xp.ts";
import { Profiles } from "./progression.ts";

const day = 86_400;

describe("experience", () => {
  test("the level curve is the chain's (levels.gno)", () => {
    const cases: Array<[number, number, number, number]> = [
      [0, 1, 0, 50], [49, 1, 49, 50], [50, 2, 0, 100], [150, 3, 0, 150], [500, 5, 0, 250],
      [2249, 9, 449, 450], [2250, 10, 0, 500], [2750, 11, 0, 500], [2250 + 500 * 990 + 7, 1000, 7, 500],
    ];
    for (const [xp, level, levelXp, nextLevelXp] of cases) expect(progress(xp)).toEqual({ level, levelXp, nextLevelXp });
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
    let saved: string | null = null;
    const store: GameStore = { load: () => saved, save: (json) => (saved = json) };
    const games = new Games(store, () => now);
    const kv = new MemoryStorage();
    const homes = new Map([["alice-phone", "alice-guest"]]);
    const profiles = new Profiles(kv, (a) => homes.get(a) ?? a);
    games.onSettle = (m) => profiles.settle(m);
    games.player("flint", true, "Flint (bot)");

    const duel = (a: string, b: string, winner: string) => {
      const id = games.create(a, Format.Duel, Length.Short, Race.Gnome);
      games.join(id, b, Race.Goblin);
      now += 10;
      games.play(id, winner === a ? b : a, [{ kind: "surrender" }]);
      now += 400;
      games.sweep();
      return games.match(id);
    };
    // A surrender in the countdown: no play, so no experience, and no daily bonus.
    let m = duel("alice-guest", "flint", "alice-guest");
    expect(m.seats.map((s) => s.xp)).toEqual([0, undefined]);
    expect(profiles.get("alice-guest").xp).toBe(0);

    // Played matches: the second key of alice shares her home.
    const id = games.create("alice-phone", Format.Duel, Length.Short, Race.Gnome);
    games.join(id, "bob", Race.Goblin);
    now += 200; // the countdown, then some play
    games.play(id, "bob", [{ kind: "surrender" }]);
    now += 400;
    games.sweep();
    m = games.match(id);
    const alice = m.seats[0]!;
    expect(m.winner).toBe(alice.team);
    expect(alice.xp).toBeGreaterThan(m.seats[1]!.xp!);
    expect(alice.xpBefore).toBe(0);
    expect(profiles.get("alice-guest").xp).toBe(alice.xp);
    expect(profiles.get("alice-phone").xp).toBe(alice.xp);

    // The experience gained off chain is carried once.
    expect(profiles.toCarry("alice-phone", 120)).toBe(120);
    profiles.carried("alice-phone");
    expect(profiles.toCarry("alice-guest", 120)).toBe(0);
  });

  test("a player whose experience the chain kept before keeps it, already on chain", () => {
    const kv = new MemoryStorage();
    kv.set("profile/old", JSON.stringify({ xp: 700, level: 5, levelXp: 200, nextLevelXp: 250, title: "", frame: "" }));
    const profiles = new Profiles(kv, (a) => a);
    expect(profiles.get("old").level).toBe(5);
    expect(profiles.toCarry("old", 700)).toBe(0);
  });
});
