// Taps on the crystal: what one mines, the
// Pickaxe and the Instinct, and the mine bank that credits taps when they
// are saved.

import { Fork, MG, Race, type Upgrade } from "@kingofthemine/core";
import { finalRushBP, goldenPick, noPaths, type Paths, sharpInstinctShareBP, steadyHandBP, took } from "./paths.ts";
import { dwarfClickBP, spriteClickBP } from "./races.ts";
import { applyBP, BP, div, fail, MaxCost, modded, mulDiv } from "./units.ts";
import { GemFeverBP } from "./workshop.ts";

/** Taps a second the server credits at most, each worth half a gem at the base. */
export const MaxClicksPerSecond = 6;
/** Moves a player sends together at most: a batch of taps names each intruder tapped, and an attack brings up to six. */
export const MaxMoves = 16;
/** Seconds of clicking the bank holds at most. */
export const MineWindow = 60;
/** How long after the end the last mined gems can still be saved, for clicks made before the end. */
export const MineGrace = 10;

const clickBase = MG / 2;
const pickaxeStep = MG / 2;
/** The Instinct's share of the buildings' mining, per level and per tap. */
const instinctShareBP = 300;

const upgradeSpecs = [
  { baseCost: 50 * MG, growth: 16000 }, // Pickaxe
  { baseCost: 300 * MG, growth: 25000 }, // Instinct: ×2.5 a level
];

/** What a tap on the crystal depends on, besides the race: see clickGain. */
export interface Tap {
  /** The Pickaxe's and the Instinct's levels. */
  pickaxe: number;
  instinct: number;
  /** The production the Instinct shares, in MG per second. */
  rate: number;
  /** The paths taken: none when left out. */
  paths?: Paths;
  /** Whether the match is in its last FinalRushSeconds. */
  rush?: boolean;
  /** Whether Gem Fever works. */
  fever?: boolean;
  /** A story level's multiplier on the crystal: BP when left out. */
  tapBP?: number;
}

/**
 * What one tap on the crystal mines, in MG: the base, the Pickaxe, a share
 * of the production per Instinct level, then the paths, the race,
 * Gem Fever and a story level's multiplier.
 */
export function clickGain(race: Race, tap: Tap): number {
  const { pickaxe, instinct, rate, paths = noPaths, rush = false, fever = false, tapBP = BP } = tap;
  if (pickaxe < 0 || instinct < 0) fail("negative upgrade level");
  if (rate < 0) fail("negative production rate");
  const share = took(paths, Fork.Instinct, 1) ? sharpInstinctShareBP : instinctShareBP;
  let gain =
    clickBase +
    pickaxe * pickaxeStep +
    (took(paths, Fork.Pickaxe, 1) ? goldenPick : 0) +
    applyBP(rate, instinct * share);
  if (took(paths, Fork.Pickaxe, 2)) gain = applyBP(gain, steadyHandBP);
  if (rush && took(paths, Fork.Instinct, 2)) gain = applyBP(gain, finalRushBP);
  if (race === Race.Sprite) gain = applyBP(gain, spriteClickBP);
  else if (race === Race.Dwarf) gain = applyBP(gain, dwarfClickBP);
  if (fever) gain = applyBP(gain, GemFeverBP);
  return modded(gain, tapBP);
}

export function upgradeCost(upgrade: Upgrade, level: number): number {
  const spec = upgradeSpecs[upgrade] ?? fail("unknown upgrade");
  if (level < 0) fail("negative upgrade level");
  let cost = spec.baseCost;
  for (let i = 0; i < level; i++) {
    cost = mulDiv(cost, spec.growth, BP);
    if (cost >= MaxCost) return MaxCost;
  }
  return cost;
}

/** What `ms` of clicking is worth, in MG, a click being worth `gain` MG. */
export function tapsWorth(ms: number, gain: number): number {
  if (ms <= 0 || gain <= 0) return 0;
  return mulDiv(ms, MaxClicksPerSecond * gain, 1000);
}

/**
 * What a save of `gems` MG is credited from a bank of `bank` ms worth
 * `worth` MG, the ms it uses, a share of the bank in proportion to the worth
 * it takes, rounded up, and the worth those ms take from the bank, also
 * rounded up: what rounding leaves over is lost, as a click cut short.
 */
export function mineFromWorth(
  gems: number,
  bank: number,
  worth: number,
): { credited: number; used: number; spent: number } {
  if (gems <= 0 || bank <= 0 || worth <= 0) return { credited: 0, used: 0, spent: 0 };
  if (gems >= worth) return { credited: worth, used: bank, spent: worth };
  let used = div(mulDiv(gems, bank, 1) + worth - 1, worth);
  if (used > bank) used = bank;
  let spent = div(mulDiv(worth, used, 1) + bank - 1, bank);
  if (spent > worth) spent = worth;
  return { credited: gems, used, spent };
}

/** What a save of `gems` MG is credited from a bank of `bank` ms, a click being worth `gain` MG, and the ms it uses. The taps that chase an intruder or hit the troll count this way, a tap being worth 1000. */
export function mineCredit(gems: number, gain: number, bank: number): { credited: number; used: number } {
  if (gain <= 0 || gems <= 0 || bank <= 0) return { credited: 0, used: 0 };
  const perSecond = MaxClicksPerSecond * gain;
  let credited = mulDiv(bank, perSecond, 1000);
  if (gems < credited) credited = gems;
  let used = div(credited * 1000 + perSecond - 1, perSecond);
  if (used > bank) used = bank;
  return { credited, used };
}
