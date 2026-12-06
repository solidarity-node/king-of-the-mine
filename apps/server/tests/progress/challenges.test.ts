import { beforeEach, describe, expect, test } from "vitest";
import { BotLevel, Format, Length, Race, type KeyValueStorage } from "@kingofthemine/core";
import { dailyPool, type Facts } from "../../src/progress/challengeDefs.ts";
import {
  Challenges,
  ChallengeError,
  chestNuggets,
  dailyOf,
  maxBonusXP,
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
  get: (k) => kv.get(k) ?? null,
  set: (k, v) => void kv.set(k, v),
  remove: (k) => void kv.delete(k),
};
const newChallenges = () =>
  new Challenges({ store, clock: () => now, levelOf: () => level, botLevelOf: () => botLevel });

const tally = (over: Partial<Record<Stat, number>> = {}) =>
  Array.from({ length: NumStats }, (_, s) => over[s as Stat] ?? 0);
/** A match that does every daily challenge at once. */
function everything(d: number): Facts {
  return {
    won: true,
    finished: true,
    race: dailyOf(d).some((c) => c.id === "win-goblins") ? Race.Goblin : Race.Gnome,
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
    for (let d = today; d < today + 60; d++) {
      const three = dailyOf(d);
      expect(three).toHaveLength(3);
      expect(new Set(three.map((c) => c.family)).size).toBe(3);
      expect(three.map((c) => c.group)).toEqual(["play", "play", "win"]);
      expect(dailyOf(d)).toEqual(three);
    }
    // Only what a new player can do: no hero, and the two races open at level 1.
    expect(dailyPool.map((c) => c.id)).not.toContain("heroes");
    expect(dailyPool.filter((c) => c.family === "race").map((c) => c.id)).toEqual(["win-gnomes", "win-goblins"]);
    // Over two months, every challenge of the pool comes.
    const seen = new Set<string>();
    for (let d = today; d < today + 60; d++) for (const c of dailyOf(d)) seen.add(c.id);
    expect(seen.size).toBe(dailyPool.length);
  });

  test("progress across matches, experience and nuggets once each, then the chest", () => {
    const c = newChallenges();
    const daily = dailyOf(today);
    let xp = 0;
    for (let k = 0; k < 3; k++) xp += c.count("alice", 1 + k, today, everything(today));
    const v = c.view("alice");
    expect(v.daily.every((d) => d.n === d.of)).toBe(true);
    expect(xp).toBe(daily.reduce((s, d) => s + d.xp, 0));
    // Another match gives nothing more for today.
    expect(c.count("alice", 9, today, everything(today))).toBe(0);
    expect(v.chest).toEqual({ nuggets: chestNuggets, ready: true, opened: false });
    const before = v.nuggets;
    expect(c.openChest("alice").nuggets).toBe(before + chestNuggets);
    expect(() => c.openChest("alice")).toThrow("today's chest is already open");
    // The next day: new challenges, a closed chest.
    now += day;
    const next = c.view("alice");
    expect(next.daily.every((d) => d.n === 0)).toBe(true);
    expect(next.chest.ready).toBe(false);
    expect(() => c.openChest("alice")).toThrow(ChallengeError);
  });

  test("progress belongs to a challenge: a change of the pool during the day does not move it", () => {
    const c = newChallenges();
    c.count("alice", 1, today, everything(today));
    const [first, second, third] = dailyOf(today);
    // A server from before: the same day, the progress of three other challenges, without their ids.
    const saved = JSON.parse(kv.get("challenges/alice")!);
    kv.set("challenges/alice", JSON.stringify({ ...saved, daily: [5, 5, 5], dailyIds: undefined }));
    expect(c.view("alice").daily.map((d) => d.n)).toEqual([0, 0, 0]);
    // The pool changed and only one challenge stayed, at another place: it keeps its progress.
    kv.set(
      "challenges/alice",
      JSON.stringify({ ...saved, daily: [0, 7, 0], dailyIds: ["gone", third!.id, "also-gone"] }),
    );
    expect(c.view("alice").daily.map((d) => d.n)).toEqual([0, 0, Math.min(7, third!.of)]);
    expect([first, second].every((d) => d!.id !== third!.id)).toBe(true);
  });

  test("the report of a match, for its end screen", () => {
    const c = newChallenges();
    expect(c.report("alice", 1)).toBeNull();
    c.count("alice", 1, today, everything(today));
    const r = c.report("alice", 1)!;
    expect(r.matchId).toBe(1);
    expect(r.daily.length).toBe(3);
    expect(r.badges.map((b) => b.name)).toContain("First Win");
    expect(r.nuggets).toBe(c.view("alice").nuggets);
  });

  test("the streak: days in a row with a challenge done, and every 7th day", () => {
    const c = newChallenges();
    const win = (d: number) => c.count("alice", d, d, everything(d));
    win(today);
    win(today + 1);
    now = (today + 1) * day;
    expect(c.view("alice").streak).toEqual({ days: 2, today: true, prize: streakPrize });
    now = (today + 2) * day;
    expect(c.view("alice").streak.days).toBe(2); // today can still keep it
    now = (today + 3) * day;
    expect(c.view("alice").streak.days).toBe(0); // a day missed
    for (let d = today + 3; d < today + 10; d++) win(d);
    now = (today + 9) * day;
    const v = c.view("alice");
    expect(v.streak.days).toBe(7);
    expect(v.looks.find((l) => l.id === "lantern")!.owned).toBe(true); // Loyal Miner
    expect(c.report("alice", today + 9)!.nuggets).toBeGreaterThanOrEqual(streakPrize);
  });
});

describe("achievements, nuggets and looks", () => {
  test("tiers give nuggets, looks and medals; the card shows the best three", () => {
    const c = newChallenges();
    c.count("alice", 1, today, lost({ tally: tally({ [Stat.Intercepts]: 1, [Stat.Chased]: 250 }) }));
    const v = c.view("alice");
    const trapper = v.achievements.find((a) => a.id === "trapper")!;
    expect(trapper).toMatchObject({ name: "Bouncer", n: 250, got: 2 }); // bronze and silver at once
    expect(v.looks.find((l) => l.id === "convoy-hunter")).toMatchObject({
      owned: true,
      price: 0,
      from: "Convoy Hunter, bronze",
    });
    const stop = dailyOf(today)
      .filter((d) => d.id === "stop")
      .reduce((s, d) => s + d.nuggets, 0);
    expect(v.nuggets).toBe(20 + 100 + stop); // Bouncer bronze and silver, and "Chase 10 intruders" when it is today's
    c.wear("alice", "convoy-hunter", "title");
    expect(c.look("alice")).toEqual({
      frame: "",
      title: "Convoy Hunter",
      badges: [
        { art: "traps", name: "Bouncer", tier: 2 },
        { art: "hero-pilferer", name: "Convoy Hunter", tier: 1 },
      ],
      medals: 3,
      allMedals: 25,
    });
    expect(() => c.wear("alice", "lava", "frame")).toThrow("you do not have this look yet");
    expect(() => c.wear("alice", "convoy-hunter", "frame")).toThrow("unknown look");
    c.wear("alice", "", "title");
    expect(c.look("alice").title).toBe("");
  });

  test("buying a look with nuggets", () => {
    const c = newChallenges();
    expect(() => c.buy("alice", "moss")).toThrow("it costs 300 nuggets; you have 0");
    expect(() => c.buy("alice", "lantern")).toThrow("earn it: Loyal Miner, silver");
    expect(() => c.buy("alice", "nope")).toThrow("unknown look");
    c.count("alice", 1, today, lost({ tally: tally({ [Stat.Chased]: 250 }) })); // 120 nuggets
    c.count("alice", 2, today, { ...everything(today), tally: tally({ [Stat.Chased]: 0 }) }); // a first win, and maybe a challenge
    c.giveNuggets("alice", 300); // a look costs two full days of challenges (minNuggets)
    const before = c.view("alice").nuggets;
    expect(before).toBeGreaterThanOrEqual(300);
    const after = c.buy("alice", "night-shift");
    expect(after.nuggets).toBe(before - 300);
    expect(after.looks.find((l) => l.id === "night-shift")!.owned).toBe(true);
    expect(() => c.buy("alice", "night-shift")).toThrow("you have it already");
  });

  test("wins in a row, a Hard bot beaten, every race, and a level reached between matches", () => {
    const c = newChallenges();
    const win = (race: Race, more: Partial<Facts> = {}) =>
      c.count("alice", 1, today, { ...lost(), won: true, race, ...more });
    win(Race.Gnome, { beatHardBot: true });
    win(Race.Goblin);
    win(Race.Dwarf);
    c.count("alice", 2, today, lost());
    win(Race.Sprite);
    const got = (id: string) => c.view("alice").achievements.find((a) => a.id === id)!;
    expect(got("bot-breaker").got).toBe(1);
    expect(got("every-race").got).toBe(1);
    expect(got("every-race").rewards).toEqual(["150 nuggets"]); // the Rainbow frame left the game
    expect(c.view("alice").looks.some((l) => l.id === "rainbow")).toBe(false);
    expect(got("hot-streak").n).toBe(3); // the best run: 3, broken by the loss
    expect(got("untouchable").got).toBe(1);
    level = 25;
    expect(got("tunneler")).toMatchObject({ n: 25, got: 2 });
  });
});

describe("settled matches", () => {
  test("a match counts for its players, not its bots, and its experience goes with the result", () => {
    let t = today * day + 3600;
    const gameStore = new MemoryGameStore();
    const g = new Games(gameStore, () => t);
    now = t;
    botLevel = BotLevel.Hard;
    const c = newChallenges();
    g.onSettle = (m) => c.settle(m);
    g.player("flint", true, "Flint (bot)");
    // A bot that surrenders in the countdown: the match gives nothing.
    const early = g.create("alice", Format.Duel, Length.Short, Race.Gnome);
    g.join(early, "flint", Race.Goblin);
    t += 10;
    g.play(early, "flint", [{ kind: "surrender" }]);
    t += 11;
    g.sweep();
    expect(g.match(early).seats[0]!.bonusXP).toBeUndefined();
    expect(c.view("alice").achievements.find((a) => a.id === "bot-breaker")!.got).toBe(0);

    // After two minutes of play, it counts.
    const id = g.create("alice", Format.Duel, Length.Short, Race.Gnome);
    g.join(id, "flint", Race.Goblin);
    t = g.match(id).startAt + 130;
    g.play(id, "flint", [{ kind: "surrender" }]);
    t += 11;
    g.sweep();
    const m = g.match(id);
    expect(m.seats[1]!.bonusXP).toBeUndefined(); // a bot
    const won = dailyOf(today)
      .filter((d) => d.id === "win" || d.id === "win-gnomes")
      .reduce((s, d) => s + d.xp, 0);
    expect(m.seats[0]!.bonusXP).toBe(Math.min(maxBonusXP, won));
    expect(c.view("alice").achievements.find((a) => a.id === "bot-breaker")!.got).toBe(1);
    expect(c.view("flint").nuggets).toBe(0);
  });
});
