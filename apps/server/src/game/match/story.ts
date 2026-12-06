// The story levels: a level's rules, what it opens
// to each seat, the player's progress towards its goals, and its result at
// the settlement.

import {
  AnyRace,
  Building,
  Goal,
  NoChase,
  NoTap,
  Race,
  type LevelDef,
  type LevelRules,
  type MatchCampaign,
} from "@kingofthemine/core";
import * as Rules from "../rules.ts";
import { Stat } from "./log.ts";
import { trollsKnockedOut } from "./resolution.ts";
import { fail, type MatchState, type SeatState } from "./state.ts";
import { indexOfSeat } from "./time.ts";

/** The flags a level may set, and the bounds of its multipliers in BP, as the campaign realm checks them. */
export const LevelFlags = NoTap | NoChase;
export const ModMinBP = 2_500;
export const ModMaxBP = 40_000;

/**
 * A level's rules, neutral where the definition leaves them out (a
 * level on chain may have none); refuses multipliers out of bounds, unknown
 * flags or races, as the campaign realm does.
 */
export function levelRules(def: Pick<LevelDef, "stock"> & Partial<LevelRules>): LevelRules {
  const multiplier = (value: number | undefined) => {
    const bp = value ?? Rules.BP;
    if (!Number.isInteger(bp) || bp < ModMinBP || bp > ModMaxBP) {
      fail(`a level's multiplier is ${ModMinBP} to ${ModMaxBP}`);
    }
    return bp;
  };
  const you = def.you ?? AnyRace;
  if (!Number.isInteger(you) || you < AnyRace || you > Race.Sprite) fail("unknown race");
  const flags = def.flags ?? 0;
  if (!Number.isInteger(flags) || flags < 0 || (flags & ~LevelFlags) !== 0) fail("unknown level flags");
  const botStock = def.botStock ?? def.stock;
  if (!Number.isInteger(botStock) || botStock < 0) fail("a starting stock is 0 or more");
  return {
    you,
    tapBP: multiplier(def.tapBP),
    buildBP: multiplier(def.buildBP),
    prodBP: multiplier(def.prodBP),
    botProdBP: multiplier(def.botProdBP),
    botStock,
    flags,
  };
}

/** In a story level, refuses what the level does not open: a building (its bit), an upgrade or the heroes. */
export function assertOpen(match: MatchState, bit: number) {
  if (match.level && (match.level.open & bit) === 0) fail("not open in this level");
}

/** Refuses what the workshop sells in a match that does not open it: 3 minutes, or a story level. */
export function assertWorkshop(match: MatchState) {
  if (match.level || !Rules.workshopOpen(match.length)) fail("for matches of 5 minutes and more");
}

/** In a story level, refuses an attack the seat may not send: the player's and the bot's are set apart. */
export function assertAttack(match: MatchState, seat: SeatState, kind: number) {
  if (!match.level) return;
  const allowed = seat.bot ? match.level.botAttacks : match.level.attacks;
  if ((allowed & (1 << kind)) === 0) fail("this attack is not open in this level");
}

/** Whether a story level closes `flag` (NoTap, NoChase) to the seat: the player only, never the bot. */
export const closedByLevel = (match: MatchState, seat: SeatState, flag: number) =>
  !seat.bot && ((match.level?.rules.flags ?? 0) & flag) !== 0;

/** The player of a story level: the seat that is not the bot. */
const levelPlayer = (match: MatchState) => match.seats.find((seat) => !seat.bot) ?? match.seats[0]!;

/** How far the player of a story level is towards its goal, in the goal's unit: MG, a count, or 1 for a win. */
const levelValue = (match: MatchState) => goalValue(match, match.level!.goal);

/** How far the player of a story level is towards `goal` (its first or its second). */
function goalValue(match: MatchState, goal: Goal): number {
  const seat = levelPlayer(match);
  const seatIndex = indexOfSeat(match, seat);
  const tally = (stat: Stat) => seat.tally[stat]!;
  switch (goal) {
    case Goal.HandMined:
      return tally(Stat.HandMined);
    case Goal.Prospectors:
      return seat.buildings[Building.Prospector] ?? 0;
    case Goal.Chase:
      return tally(Stat.Chased);
    case Goal.RaidLoss:
      return tally(Stat.RaidLost);
    case Goal.Trolls:
      return trollsKnockedOut(match, seatIndex);
    case Goal.WinWithHero:
      return Rules.heroCount(seat.heroes);
    default: {
      // A win: 1 once the match is decided for the player's team.
      const decided = match.settled || match.winner >= 0;
      return decided && match.winner === seat.team ? 1 : 0;
    }
  }
}

/** What a goal shows at the settlement: 1 or 0 for a win, its value for the others. */
function settledValue(goal: Goal, value: number, won: boolean): number {
  if (goal !== Goal.Win) return value;
  return won ? 1 : 0;
}

/**
 * The result of a story level, at the settlement: cleared when the goal is
 * reached and the hoard is worth at least one star; then a star for each
 * threshold the hoard reaches.
 */
export function levelResult(match: MatchState): {
  cleared: boolean;
  stars: number;
  hoard: number;
  value: number;
  value2?: number;
} {
  const level = match.level!;
  const seat = levelPlayer(match);
  const won = match.winner === seat.team;
  const value = levelValue(match);
  let goal = goalReached(level.goal, level.target, value, won);
  let second = {};
  if (level.goal2 !== undefined) {
    const value2 = goalValue(match, level.goal2);
    goal &&= goalReached(level.goal2, level.target2 ?? 0, value2, won);
    second = { value2: settledValue(level.goal2, value2, won) };
  }
  const hoard = seat.stock;
  const stars = level.stars.filter((threshold) => hoard >= threshold).length;
  const cleared = goal && !seat.surrendered && stars >= 1;
  return { cleared, stars: cleared ? stars : 0, hoard, value: settledValue(level.goal, value, won), ...second };
}

/**
 * Whether a goal is reached for good while the level is played: a count
 * once it reaches its target; a win, or losing little to raids, only once
 * the match is decided.
 */
function reachedForGood(match: MatchState, goal: Goal, target: number): boolean {
  const value = goalValue(match, goal);
  if (goal === Goal.Win || goal === Goal.RaidLoss || goal === Goal.WinWithHero) {
    const decided = match.settled || match.winner >= 0;
    return decided && goalReached(goal, target, value, match.winner === levelPlayer(match).team);
  }
  return goalReached(goal, target, value, false);
}

/** Whether a goal is reached, given its value at the end and the winner: the raids' goal is to lose less than the target, the others to reach it. */
function goalReached(goal: Goal, target: number, value: number, won: boolean): boolean {
  switch (goal) {
    case Goal.Win:
      return won;
    case Goal.RaidLoss:
      return value < target;
    case Goal.WinWithHero:
      return won && value >= 1;
    default:
      return value >= target;
  }
}

/** A story level as the match shows it: its goal and how far the player is. */
export function levelView(match: MatchState): MatchCampaign {
  const level = match.level!;
  return {
    level: level.n,
    name: level.name,
    goal: level.goal,
    target: level.target,
    botAttacks: level.botAttacks,
    value: levelValue(match),
    reached: reachedForGood(match, level.goal, level.target),
    stars: [...level.stars],
    ...(level.goal2 !== undefined
      ? {
          goal2: level.goal2,
          target2: level.target2 ?? 0,
          value2: goalValue(match, level.goal2),
          reached2: reachedForGood(match, level.goal2, level.target2 ?? 0),
        }
      : {}),
    rules: { ...level.rules },
    ...(level.result ? { result: { ...level.result } } : {}),
  };
}
