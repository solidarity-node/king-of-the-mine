import { beforeEach, describe, expect, test } from "vitest";
import { BotLevel, Format, Length, Race, type KeyValueStorage } from "@kingofthemine/core";
import { dailyPool, type Facts } from "../../src/progress/challengeDefs.ts";
import {
  Challenges,
  ChallengeError,
  chestNuggets,
  dailyOf,
  maxBonusXP,
  StreakCycle,
  streakPrize,
} from "../../src/progress/challenges.ts";
import { MemoryGameStore } from "../../src/db/games.ts";
import { Games } from "../../src/game/games.ts";
import { Stat, NumStats } from "../../src/game/match.ts";

const day = 86_400;
const today = 20_000; // a UTC day number
let now = today * day + 3600;
let level = 1;
let botLevel = BotLevel.Normal;
let kv = new Map<string, string>();
const store: KeyValueStorage = {
  get: (key) => kv.get(key) ?? null,
  set: (key, value) => void kv.set(key, value),
  remove: (key) => void kv.delete(key),
};
const newChallenges = () =>
  new Challenges({ store, clock: () => now, levelOf: () => level, botLevelOf: () => botLevel });

const tally = (over: Partial<Record<Stat, number>> = {}) =>
  Array.from({ length: NumStats }, (_, stat) => over[stat as Stat] ?? 0);
/** A match that does every daily challenge at once. */
function everything(dayNumber: number): Facts {
  return {
    won: true,
    finished: true,
    race: dailyOf(dayNumber).some((challenge) => challenge.id === "win-goblins") ? Race.Goblin : Race.Gnome,
    format: Format.Teams,
    length: Length.Medium,
    beatHardBot: false,
    trolls: 2,
    buildings: [1, 10, 3, 0, 0],
    tally: tally({ [Stat.HandMined]: 10_000_000, [Stat.Stolen]: 10_000_000, [Stat.CaveIns]: 5, [Stat.Chased]: 5 }),
  };
}
const lost = (over: Partial<Facts> = {}): Facts => ({
  ...everything(today),
  won: false,
  trolls: 0,
  buildings: [1, 0, 0, 0, 0],
  tally: tally(),
  ...over,
});

beforeEach(() => {
  now = today * day + 3600;
  level = 1;
  botLevel = BotLevel.Normal;
  kv = new Map();
});

describe("daily challenges", () => {
  test("three a day, from three families, the same for everyone: two to play, one to win", () => {
    for (let dayNumber = today; dayNumber < today + 60; dayNumber++) {
      const three = dailyOf(dayNumber);
      expect(three).toHaveLength(3);
      expect(new Set(three.map((challenge) => challenge.family)).size).toBe(3);
      expect(three.map((challenge) => challenge.group)).toEqual(["play", "play", "win"]);
      expect(dailyOf(dayNumber)).toEqual(three);
    }
    // Only what a new player can do: no hero, and the two races open at level 1.
    expect(dailyPool.map((challenge) => challenge.id)).not.toContain("heroes");
    expect(dailyPool.filter((challenge) => challenge.family === "race").map((challenge) => challenge.id)).toEqual([
      "win-gnomes",
      "win-goblins",
    ]);
    // Over two months, every challenge of the pool comes.
    const seen = new Set<string>();
    for (let dayNumber = today; dayNumber < today + 60; dayNumber++) {
      for (const challenge of dailyOf(dayNumber)) seen.add(challenge.id);
    }
    expect(seen.size).toBe(dailyPool.length);
  });

  test("progress across matches, experience and nuggets once each, then the chest", () => {
    const service = newChallenges();
    const daily = dailyOf(today);
    let xp = 0;
    for (let index = 0; index < 3; index++) xp += service.count("alice", 1 + index, today, everything(today));
    const shown = service.view("alice");
    expect(shown.daily.every((challenge) => challenge.n === challenge.of)).toBe(true);
    expect(xp).toBe(daily.reduce((sum, challenge) => sum + challenge.xp, 0));
    // Another match gives nothing more for today.
    expect(service.count("alice", 9, today, everything(today))).toBe(0);
    expect(shown.chest).toEqual({ nuggets: chestNuggets, ready: true, opened: false });
    const before = shown.nuggets;
    expect(service.openChest("alice").nuggets).toBe(before + chestNuggets);
    expect(() => service.openChest("alice")).toThrow("today's chest is already open");
    // The next day: new challenges, a closed chest.
    now += day;
    const next = service.view("alice");
    expect(next.daily.every((challenge) => challenge.n === 0)).toBe(true);
    expect(next.chest.ready).toBe(false);
    expect(() => service.openChest("alice")).toThrow(ChallengeError);
  });

  test("progress belongs to a challenge: a change of the pool during the day does not move it", () => {
    const service = newChallenges();
    service.count("alice", 1, today, everything(today));
    const [first, second, third] = dailyOf(today);
    // A server from before: the same day, the progress of three other challenges, without their ids.
    const saved = JSON.parse(kv.get("challenges/alice")!);
    kv.set("challenges/alice", JSON.stringify({ ...saved, daily: [5, 5, 5], dailyIds: undefined }));
    expect(service.view("alice").daily.map((challenge) => challenge.n)).toEqual([0, 0, 0]);
    // The pool changed and only one challenge stayed, at another place: it keeps its progress.
    kv.set(
      "challenges/alice",
      JSON.stringify({ ...saved, daily: [0, 7, 0], dailyIds: ["gone", third!.id, "also-gone"] }),
    );
    expect(service.view("alice").daily.map((challenge) => challenge.n)).toEqual([0, 0, Math.min(7, third!.of)]);
    expect([first, second].every((challenge) => challenge!.id !== third!.id)).toBe(true);
  });

  test("the report of a match, for its end screen", () => {
    const service = newChallenges();
    expect(service.report("alice", 1)).toBeNull();
    service.count("alice", 1, today, everything(today));
    const report = service.report("alice", 1)!;
    expect(report.matchId).toBe(1);
    expect(report.daily.length).toBe(3);
    expect(report.badges.map((badge) => badge.name)).toContain("First Win");
    expect(report.nuggets).toBe(service.view("alice").nuggets);
  });

  test("the streak: days in a row with a challenge done, and every 7th day", () => {
    const service = newChallenges();
    const win = (dayNumber: number) => service.count("alice", dayNumber, dayNumber, everything(dayNumber));
    win(today);
    win(today + 1);
    now = (today + 1) * day;
    expect(service.view("alice").streak).toEqual({
      days: 2,
      today: true,
      prize: streakPrize,
      cycle: StreakCycle,
      lit: 2,
      candle: 1, // lit today
    });
    now = (today + 2) * day;
    // today can still keep it: today's candle is the next one
    expect(service.view("alice").streak).toMatchObject({ days: 2, today: false, lit: 2, candle: 2 });
    now = (today + 3) * day;
    expect(service.view("alice").streak.days).toBe(0); // a day missed
    for (let dayNumber = today + 3; dayNumber < today + 10; dayNumber++) win(dayNumber);
    now = (today + 9) * day;
    const shown = service.view("alice");
    expect(shown.streak).toMatchObject({ days: 7, lit: StreakCycle, candle: StreakCycle - 1 }); // the prize's candle
    now = (today + 10) * day;
    expect(service.view("alice").streak).toMatchObject({ days: 7, today: false, lit: 0, candle: 0 }); // a new cycle
    now = (today + 9) * day;
    expect(shown.looks.find((look) => look.id === "lantern")!.owned).toBe(true); // Loyal Miner
    expect(service.report("alice", today + 9)!.nuggets).toBeGreaterThanOrEqual(streakPrize);
  });
});

describe("achievements, nuggets and looks", () => {
  test("tiers give nuggets, looks and medals; the card shows the best three", () => {
    const service = newChallenges();
    service.count("alice", 1, today, lost({ tally: tally({ [Stat.Intercepts]: 1, [Stat.Chased]: 250 }) }));
    const shown = service.view("alice");
    const trapper = shown.achievements.find((achievement) => achievement.id === "trapper")!;
    expect(trapper).toMatchObject({ name: "Bouncer", n: 250, got: 2 }); // bronze and silver at once
    expect(shown.looks.find((look) => look.id === "convoy-hunter")).toMatchObject({
      owned: true,
      price: 0,
      from: "Convoy Hunter, bronze",
    });
    const stop = dailyOf(today)
      .filter((challenge) => challenge.id === "stop")
      .reduce((sum, challenge) => sum + challenge.nuggets, 0);
    expect(shown.nuggets).toBe(20 + 100 + stop); // Bouncer bronze and silver, and "Chase 10 intruders" when it is today's
    service.wear("alice", "convoy-hunter", "title");
    expect(service.look("alice")).toEqual({
      frame: "",
      title: "Convoy Hunter",
      badges: [
        { art: "traps", name: "Bouncer", tier: 2 },
        { art: "hero-pilferer", name: "Convoy Hunter", tier: 1 },
      ],
      medals: 3,
      allMedals: 25,
    });
    expect(() => service.wear("alice", "lava", "frame")).toThrow("you do not have this look yet");
    expect(() => service.wear("alice", "convoy-hunter", "frame")).toThrow("unknown look");
    service.wear("alice", "", "title");
    expect(service.look("alice").title).toBe("");
  });

  test("buying a look with nuggets", () => {
    const service = newChallenges();
    expect(() => service.buy("alice", "moss")).toThrow("it costs 300 nuggets; you have 0");
    expect(() => service.buy("alice", "lantern")).toThrow("earn it: Loyal Miner, silver");
    expect(() => service.buy("alice", "nope")).toThrow("unknown look");
    service.count("alice", 1, today, lost({ tally: tally({ [Stat.Chased]: 250 }) })); // 120 nuggets
    service.count("alice", 2, today, { ...everything(today), tally: tally({ [Stat.Chased]: 0 }) }); // a first win, and maybe a challenge
    service.giveNuggets("alice", 300); // a look costs two full days of challenges (minNuggets)
    const before = service.view("alice").nuggets;
    expect(before).toBeGreaterThanOrEqual(300);
    const after = service.buy("alice", "night-shift");
    expect(after.nuggets).toBe(before - 300);
    expect(after.looks.find((look) => look.id === "night-shift")!.owned).toBe(true);
    expect(() => service.buy("alice", "night-shift")).toThrow("you have it already");
  });

  test("wins in a row, a Hard bot beaten, every race, and a level reached between matches", () => {
    const service = newChallenges();
    const win = (race: Race, more: Partial<Facts> = {}) =>
      service.count("alice", 1, today, { ...lost(), won: true, race, ...more });
    win(Race.Gnome, { beatHardBot: true });
    win(Race.Goblin);
    win(Race.Dwarf);
    service.count("alice", 2, today, lost());
    win(Race.Sprite);
    const got = (id: string) => service.view("alice").achievements.find((achievement) => achievement.id === id)!;
    expect(got("bot-breaker").got).toBe(1);
    expect(got("every-race").got).toBe(1);
    expect(got("every-race").rewards).toEqual(["150 nuggets"]); // the Rainbow frame left the game
    expect(service.view("alice").looks.some((look) => look.id === "rainbow")).toBe(false);
    expect(got("hot-streak").n).toBe(3); // the best run: 3, broken by the loss
    expect(got("untouchable").got).toBe(1);
    level = 25;
    expect(got("tunneler")).toMatchObject({ n: 25, got: 2 });
  });
});

describe("settled matches", () => {
  test("a match counts for its players, not its bots, and its experience goes with the result", () => {
    let time = today * day + 3600;
    const gameStore = new MemoryGameStore();
    const games = new Games(gameStore, () => time);
    now = time;
    botLevel = BotLevel.Hard;
    const service = newChallenges();
    games.onSettle = (match) => service.countMatch(match);
    games.player("flint", true, "Flint (bot)");
    // A bot that surrenders in the countdown: the match gives nothing.
    const early = games.create("alice", Format.Duel, Length.Short, Race.Gnome);
    games.join(early, "flint", Race.Goblin);
    time += 10;
    games.play(early, "flint", [{ kind: "surrender" }]);
    time += 11;
    games.sweep();
    expect(games.match(early).seats[0]!.bonusXP).toBeUndefined();
    expect(service.view("alice").achievements.find((achievement) => achievement.id === "bot-breaker")!.got).toBe(0);

    // After two minutes of play, it counts.
    const id = games.create("alice", Format.Duel, Length.Short, Race.Gnome);
    games.join(id, "flint", Race.Goblin);
    time = games.match(id).startAt + 130;
    games.play(id, "flint", [{ kind: "surrender" }]);
    time += 11;
    games.sweep();
    const match = games.match(id);
    expect(match.seats[1]!.bonusXP).toBeUndefined(); // a bot
    const won = dailyOf(today)
      .filter((challenge) => challenge.id === "win" || challenge.id === "win-gnomes")
      .reduce((sum, challenge) => sum + challenge.xp, 0);
    expect(match.seats[0]!.bonusXP).toBe(Math.min(maxBonusXP, won));
    expect(service.view("alice").achievements.find((achievement) => achievement.id === "bot-breaker")!.got).toBe(1);
    expect(service.view("flint").nuggets).toBe(0);
  });
});
