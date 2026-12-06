// The story mode: its levels as the campaign realm
// keeps them, and a level's progress as the game server shows it.

import type { BotLevel, Race } from "./game.ts";

/** What clears a story level; its target says how much. */
export enum Goal {
  /** Win the duel. */
  Win = 0,
  /** Mine the target, in MG, by hand. */
  HandMined = 1,
  /** Own the target number of Prospectors at the end. */
  Prospectors = 2,
  /** Chase the target number of intruders out of your mine. */
  Chase = 3,
  /** Lose less than the target, in MG, to raids. */
  RaidLoss = 4,
  /** Knock out the target number of trolls. */
  Trolls = 5,
  /** Win with at least one hero hired. */
  WinWithHero = 6,
}

/** Bits of LevelDef.open beyond the buildings, which take the bit of their number (Prospector 1 to Guard post 5). */
export const OpenPickaxe = 1 << 8;

export const OpenInstinct = 1 << 9;

export const OpenHeroes = 1 << 10;

/** Bits of LevelDef.flags: what a level closes for the player, beyond `open` and `attacks`. */
export const NoTap = 1 << 0; // tapping the crystal: the buildings mine alone

export const NoChase = 1 << 1; // chasing by hand: only Guard posts chase

/** LevelDef.you when the player chooses their race, and LevelDef.goal2 for no second goal. */
export const AnyRace = -1;

export const NoGoal = -1;

/** A level's multipliers (tapBP, buildBP, prodBP, botProdBP), in basis points: 10 000 leaves a thing as it is. */
export const NeutralBP = 10_000;

/**
 * A level of the story mode, as the campaign realm keeps it: the
 * bot's race and level, the length, the starting stock (MG), what both
 * players may build and hire (open), the attacks of the player and of the
 * bot (bits by AttackKind), the trolls, the goal, the hoard (MG) for 1, 2
 * and 3 stars, and what the first clear gives.
 */
export interface LevelDef {
  n: number;
  chapter: number;
  name: string;
  line: string;
  race: Race;
  bot: BotLevel;
  seconds: number;
  stock: number;
  open: number;
  attacks: number;
  botAttacks: number;
  trolls: number;
  goal: Goal;
  target: number;
  stars: [number, number, number];
  nuggets: number;
  title: string;
  /** The level's rules beyond the above, neutral by default: see LevelRules. */
  you: Race | typeof AnyRace;
  tapBP: number;
  buildBP: number;
  prodBP: number;
  botProdBP: number;
  botStock: number;
  flags: number;
  /** A second goal to reach as well, NoGoal for none, and its target. */
  goal2: Goal | typeof NoGoal;
  target2: number;
}

/**
 * The rules a level adds: the race the player must play (AnyRace:
 * their choice); what the player's taps on the crystal mine, the price of
 * their buildings and what their buildings produce, then what the bot's
 * buildings produce, in BP; the bot's starting stock (MG); and what the
 * level closes (flags: NoTap, NoChase).
 */
export type LevelRules = Pick<LevelDef, "you" | "tapBP" | "buildBP" | "prodBP" | "botProdBP" | "botStock" | "flags">;

/** A level's rules and second goal when it adds none; the bot's stock is the player's. */
export function neutralRules(stock: number): LevelRules & Pick<LevelDef, "goal2" | "target2"> {
  return {
    you: AnyRace,
    tapBP: NeutralBP,
    buildBP: NeutralBP,
    prodBP: NeutralBP,
    botProdBP: NeutralBP,
    botStock: stock,
    flags: 0,
    goal2: NoGoal,
    target2: 0,
  };
}

/** The story mode for a player: the chapters and levels, and the stars won at each level (0 before it is cleared). */
export interface CampaignView {
  chapters: string[];
  levels: LevelDef[];
  /** By level: the most stars the player got, 0 before a clear. */
  best: number[];
  /** By level: whether the player may play it (the first, and each one after a level cleared). */
  open: boolean[];
  /** Whether the levels were read from the chain; when it does not answer, the server's own copy. */
  fromChain: boolean;
  realm: string;
}

/** A story level in a match: its goal, how far the player is (in the goal's unit), and its result once settled. */
export interface MatchCampaign {
  level: number;
  name: string;
  goal: Goal;
  target: number;
  /** What the bot may send (bits by AttackKind), to name the intruders of the goal. */
  botAttacks: number;
  value: number;
  /** Whether the goal is reached for good: a count once it reaches its target; a win, or losing little to raids, once the match is decided. */
  reached: boolean;
  stars: [number, number, number];
  /** The second goal, if the level has one, how far the player is, and whether it is reached for good. */
  goal2?: Goal;
  target2?: number;
  value2?: number;
  reached2?: boolean;
  /** The level's rules, for the app's chips. */
  rules: LevelRules;
  result?: LevelResult;
}

/** How a story level went: cleared or not, the stars (0 to 3), the hoard and the goal's value at the end, and what the first clear gave. */
export interface LevelResult {
  cleared: boolean;
  stars: number;
  hoard: number;
  value: number;
  /** The second goal's value at the end, if the level has one. */
  value2?: number;
  /** Set by the server's campaign: whether this was the first clear, what it gave, and the level that opens next (0 for none). */
  first?: boolean;
  nuggets?: number;
  title?: string;
  next?: number;
  best?: number;
}
