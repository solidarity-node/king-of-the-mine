// What the challenges are made of: the pool of
// daily challenges, the achievements and their tiers, and the looks that
// nuggets buy or achievements give. The rules that count them are in
// challenges.ts.

import { type ArtName, Building, Format, Length, type LookKind, MG, Race } from "@kingofthemine/core";
import { Stat } from "../game/match.ts";

/** What one settled match says about one player. */
export interface Facts {
  won: boolean;
  /** Played to the end, without surrendering. */
  finished: boolean;
  race: Race;
  format: Format;
  length: Length;
  /** Won against a team with a bot at the Hard level. */
  beatHardBot: boolean;
  /** The buildings the player had at the end, by Building: the ones built, since none is ever sold. */
  buildings: number[];
  tally: number[];
  /** Trolls the player helped knock out. */
  trolls: number;
}

// ── The daily challenges ──

// Every daily challenge is something done in a match, the way the game is
// won: winning, mining, building, stealing, defending, the troll. None asks
// for a spend that does not pay off (hiring heroes, sending gems), and none
// is only about turning up. Each target was checked with the simulator
// against the bots. A day has one challenge to win and two to play, so a
// player who loses still moves forward. Only what a new player can do: the
// races of the challenges are the two open at level 1 (raceLevels in
// game/unlocks.ts), and no challenge needs a hero.

export interface DailyDef {
  id: string;
  /** "win" challenges need a victory; a day has one of them and two "play" ones. */
  group: "win" | "play";
  /** A day draws families, then one challenge in each: never two of a family. */
  family: string;
  title: string;
  art: ArtName;
  of: number;
  xp: number;
  nuggets: number;
  amount: (facts: Facts) => number;
}

/** What a match counted for a player, by Stat (a tally of game/match/log.ts). */
export const stat = (facts: Facts, kind: Stat) => facts.tally[kind] ?? 0;
/** A Stat counted in milli-gems, in whole gems. */
export const gems = (facts: Facts, kind: Stat) => Math.floor(stat(facts, kind) / MG);
const wonAs = (facts: Facts, race: Race) => +(facts.won && facts.race === race);

export const dailyPool: readonly DailyDef[] = [
  {
    id: "win",
    group: "win",
    family: "win",
    title: "Win a match",
    art: "gem",
    of: 1,
    xp: 100,
    nuggets: 30,
    amount: (facts) => +facts.won,
  },
  {
    id: "win-gnomes",
    group: "win",
    family: "race",
    title: "Win as Crystal Growers",
    art: "gnome-tinkerer",
    of: 1,
    xp: 120,
    nuggets: 40,
    amount: (facts) => wonAs(facts, Race.Gnome),
  },
  {
    id: "win-goblins",
    group: "win",
    family: "race",
    title: "Win as Gem Slimes",
    art: "goblin-raider",
    of: 1,
    xp: 120,
    nuggets: 40,
    amount: (facts) => wonAs(facts, Race.Goblin),
  },
  {
    id: "win-2v2",
    group: "win",
    family: "team",
    title: "Win a 2v2",
    art: "rats",
    of: 1,
    xp: 120,
    nuggets: 40,
    amount: (facts) => +(facts.won && facts.format === Format.Teams),
  },
  {
    id: "win-8",
    group: "win",
    family: "long",
    title: "Win a 5-minute match",
    art: "crystal-forge",
    of: 1,
    xp: 120,
    nuggets: 40,
    amount: (facts) => +(facts.won && facts.length === Length.Medium),
  },
  {
    id: "mine",
    group: "play",
    family: "mine",
    title: "Mine 1,000 gems by hand",
    art: "gem",
    of: 1000,
    xp: 60,
    nuggets: 20,
    amount: (facts) => gems(facts, Stat.HandMined),
  },
  {
    id: "prospectors",
    group: "play",
    family: "build",
    title: "Build 10 Prospectors",
    art: "prospector",
    of: 10,
    xp: 60,
    nuggets: 20,
    amount: (facts) => facts.buildings[Building.Prospector] ?? 0,
  },
  {
    id: "mine-shafts",
    group: "play",
    family: "build",
    title: "Build 3 Mine Shafts",
    art: "mine-shaft",
    of: 3,
    xp: 80,
    nuggets: 25,
    amount: (facts) => facts.buildings[Building.MineShaft] ?? 0,
  },
  {
    id: "steal",
    group: "play",
    family: "steal",
    title: "Steal 200 gems with Rats and raids",
    art: "raid",
    of: 200,
    xp: 100,
    nuggets: 30,
    amount: (facts) => gems(facts, Stat.Stolen),
  },
  {
    id: "cave-in",
    group: "play",
    family: "cave-in",
    title: "Land a cave-in",
    art: "cave-in",
    of: 1,
    xp: 80,
    nuggets: 25,
    amount: (facts) => stat(facts, Stat.CaveIns),
  },
  {
    id: "stop",
    group: "play",
    family: "defend",
    title: "Chase 10 intruders out of your mine",
    art: "ferret",
    of: 10,
    xp: 80,
    nuggets: 25,
    amount: (facts) => stat(facts, Stat.Chased),
  },
  {
    id: "troll",
    group: "play",
    family: "troll",
    title: "Knock out a troll",
    art: "troll",
    of: 1,
    xp: 80,
    nuggets: 25,
    amount: (facts) => facts.trolls,
  },
];

/** What a player has done in all, by Count. */
export enum Count {
  Wins,
  Matches,
  Trolls,
  /** Gems stolen with rats and raids, in whole gems. */
  Stolen,
  HardBotWins,
  WinsInARow,
  BestWinsInARow,
  Intercepts,
  /** Wins without a gem lost to an attack. */
  Untouched,
  Stopped,
  /** A bit per race won with. */
  RacesWon,
}
/** The number of Counts: the length of a player's counts. */
export const NumCounts = Object.values(Count).filter((value) => typeof value === "number").length;

export interface Reward {
  nuggets?: number;
  look?: string;
}

/** What the achievements read of a player: their counts, by Count, and their best streak. */
export interface Progress {
  counts: number[];
  bestStreak: number;
}

export interface AchievementDef {
  id: string;
  name: string;
  what: string;
  art: ArtName;
  tiers: number[];
  rewards: Reward[];
  /** How far a player of `level` is, to compare with the tiers. */
  progress: (progress: Progress, level: number) => number;
}

/** How many of the four lowest bits are set: the races won with. */
const bits = (value: number) => [0, 1, 2, 3].filter((i) => value & (1 << i)).length;
const countOf = (progress: Progress, count: Count) => progress.counts[count] ?? 0;

export const achievementDefs: readonly AchievementDef[] = [
  {
    id: "first-win",
    name: "First Win",
    what: "Win a match.",
    art: "gem",
    tiers: [1],
    rewards: [{ nuggets: 20 }],
    progress: (progress) => countOf(progress, Count.Wins),
  },
  {
    id: "every-race",
    name: "Every Race",
    what: "Win with each of the four races.",
    art: "sprite-swarm",
    tiers: [4],
    rewards: [{ nuggets: 150 }],
    progress: (progress) => bits(countOf(progress, Count.RacesWon)),
  },
  {
    id: "troll-slayer",
    name: "Troll Slayer",
    what: "Knock out trolls.",
    art: "troll",
    tiers: [1, 10, 50],
    rewards: [{ nuggets: 20 }, { nuggets: 100 }, { look: "troll-horn" }],
    progress: (progress) => countOf(progress, Count.Trolls),
  },
  {
    id: "raider",
    name: "Raider",
    what: "Steal gems with Rats and raids.",
    art: "raid",
    tiers: [1_000, 10_000, 100_000],
    rewards: [{ nuggets: 20 }, { nuggets: 100 }, { look: "gem-thief" }],
    progress: (progress) => countOf(progress, Count.Stolen),
  },
  {
    id: "bot-breaker",
    name: "Bot Breaker",
    what: "Beat a Hard bot.",
    art: "crystal-forge",
    tiers: [1],
    rewards: [{ nuggets: 40 }],
    progress: (progress) => countOf(progress, Count.HardBotWins),
  },
  {
    id: "hot-streak",
    name: "Hot Streak",
    what: "Win 5 matches in a row.",
    art: "goblin-raider",
    tiers: [5],
    rewards: [{ nuggets: 60 }],
    progress: (progress) => countOf(progress, Count.BestWinsInARow),
  },
  {
    id: "convoy-hunter",
    name: "Convoy Hunter",
    what: "Intercept convoys.",
    art: "hero-pilferer",
    tiers: [1, 10, 50],
    rewards: [{ look: "convoy-hunter" }, { nuggets: 100 }, { nuggets: 200 }],
    progress: (progress) => countOf(progress, Count.Intercepts),
  },
  {
    id: "untouchable",
    name: "Untouchable",
    what: "Win without losing a gem to an attack or a troll.",
    art: "hero-sentinel",
    tiers: [1],
    rewards: [{ nuggets: 60 }],
    progress: (progress) => countOf(progress, Count.Untouched),
  },
  {
    id: "trapper",
    name: "Bouncer",
    what: "Chase intruders out of your mine: rats, thieves and rocks.",
    art: "traps",
    tiers: [25, 250, 1000],
    rewards: [{ nuggets: 20 }, { nuggets: 100 }, { look: "iron-jaw" }],
    progress: (progress) => countOf(progress, Count.Stopped),
  },
  {
    id: "loyal-miner",
    name: "Loyal Miner",
    what: "Do a challenge every day, days in a row.",
    art: "mine-shaft",
    tiers: [7, 30],
    rewards: [{ look: "lantern" }, { nuggets: 300 }],
    progress: (progress) => progress.bestStreak,
  },
  {
    id: "regular",
    name: "Regular",
    what: "Play matches to the end.",
    art: "hero-foreman",
    tiers: [10, 100, 500],
    rewards: [{ nuggets: 20 }, { nuggets: 100 }, { look: "veteran" }],
    progress: (progress) => countOf(progress, Count.Matches),
  },
  {
    id: "tunneler",
    name: "Deep Digger",
    what: "Reach a level.",
    art: "dwarf-warden",
    tiers: [10, 25, 50],
    rewards: [{ nuggets: 50 }, { nuggets: 150 }, { nuggets: 300 }],
    progress: (_p, level) => level,
  },
];

export interface LookDef {
  id: string;
  kind: LookKind;
  name: string;
  price: number;
}

/** The looks: bought with nuggets (price), or given by an achievement (price 0). */
export const lookDefs: readonly LookDef[] = [
  { id: "moss", kind: "frame", name: "Moss frame", price: 300 },
  { id: "lava", kind: "frame", name: "Lava frame", price: 300 },
  { id: "frost", kind: "frame", name: "Frost frame", price: 300 },
  { id: "lantern", kind: "frame", name: "Lantern frame", price: 0 },
  { id: "troll-horn", kind: "frame", name: "Troll Horn frame", price: 0 },
  { id: "iron-jaw", kind: "frame", name: "Iron Jaw frame", price: 0 },
  { id: "night-shift", kind: "title", name: "Night Shift", price: 300 },
  { id: "gem-whisperer", kind: "title", name: "Gem Whisperer", price: 350 },
  { id: "gem-thief", kind: "title", name: "Gem Thief", price: 0 },
  { id: "convoy-hunter", kind: "title", name: "Convoy Hunter", price: 0 },
  { id: "veteran", kind: "title", name: "Mine Veteran", price: 0 },
  { id: "founder-frame", kind: "frame", name: "Founder frame", price: 0 },
  { id: "founder", kind: "title", name: "Founder", price: 0 },
  // The titles of the story bosses.
  { id: "crystal-keeper", kind: "title", name: "Crystal Keeper", price: 0 },
  { id: "rat-catcher", kind: "title", name: "Rat Catcher", price: 0 },
  { id: "deep-delver", kind: "title", name: "Deep Delver", price: 0 },
  { id: "golden-hand", kind: "title", name: "Golden Hand", price: 0 },
  { id: "deal-breaker", kind: "title", name: "Deal Breaker", price: 0 },
  { id: "shapeshifter", kind: "title", name: "Shapeshifter", price: 0 },
  { id: "iron-will", kind: "title", name: "Iron Will", price: 0 },
  { id: "baron-breaker", kind: "title", name: "Baron Breaker", price: 0 },
  { id: "two-fisted", kind: "title", name: "Two-Fisted", price: 0 },
  { id: "tide-turner", kind: "title", name: "Tide Turner", price: 0 },
  { id: "vault-keeper", kind: "title", name: "Vault Keeper", price: 0 },
  { id: "glass-breaker", kind: "title", name: "Glass Breaker", price: 0 },
  { id: "spark-catcher", kind: "title", name: "Spark Catcher", price: 0 },
  { id: "slime-slayer", kind: "title", name: "Slime Slayer", price: 0 },
  { id: "abyss-walker", kind: "title", name: "Abyss Walker", price: 0 },
  { id: "king-of-the-mine", kind: "title", name: "King of the Mine", price: 0 },
];

/** Looks that come with a pack of the shop or a story level, not with an achievement: where each comes from. */
export const lookSources: Record<string, string> = {
  "founder-frame": "the Founder pack",
  founder: "the Founder pack",
  "crystal-keeper": "the story, level 4",
  "rat-catcher": "the story, level 8",
  "deep-delver": "the story, level 12",
  "golden-hand": "the story, level 16",
  "deal-breaker": "the story, level 20",
  shapeshifter: "the story, level 24",
  "iron-will": "the story, level 28",
  "baron-breaker": "the story, level 32",
  "two-fisted": "the story, level 36",
  "tide-turner": "the story, level 40",
  "vault-keeper": "the story, level 44",
  "glass-breaker": "the story, level 48",
  "spark-catcher": "the story, level 52",
  "slime-slayer": "the story, level 56",
  "abyss-walker": "the story, level 60",
  "king-of-the-mine": "the story, level 64",
};
