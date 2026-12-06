// The attacks: their price, how long they travel, the
// trap's settings, what Rats divert and what a raid steals.

import { AttackKind, Hero, MG, Race, TrapSetting } from "@kingofthemine/core";
import { heroPassive, type Heroes } from "./heroes.ts";
import { gnomeAttackCostBP, goblinQuakeCostBP, goblinRaidLootBP, goblinTravelBP } from "./races.ts";
import { type Timings, timingsFor } from "./timings.ts";
import { applyBP, BP, capCost, type CostSpec, div, fail, mulDiv, type Pace, priced } from "./units.ts";

// A fixed part, plus seconds of the buyer's production.
const attackCosts: Partial<Record<number, CostSpec>> = {
  [AttackKind.Rats]: { base: 30 * MG, seconds: 8 },
  [AttackKind.Raid]: { base: 40 * MG, seconds: 12 },
  [AttackKind.CaveIn]: { base: 40 * MG, seconds: 8 },
  [AttackKind.Intercept]: { base: 40 * MG, seconds: 12 }, // as a Raid
  [AttackKind.Trap]: { base: 20 * MG, seconds: 5 },
  [AttackKind.Quake]: { base: 60 * MG, seconds: 6 }, // the workshop's attack
};

export function attackCost(kind: AttackKind | number, race: Race, rate: number): number {
  const spec = attackCosts[kind] ?? fail("unknown attack kind");
  let cost = priced(spec, rate);
  if (race === Race.Gnome) cost = mulDiv(cost, gnomeAttackCostBP, BP);
  // The Gem Slimes' Quake costs half.
  if (race === Race.Goblin && kind === AttackKind.Quake) cost = mulDiv(cost, goblinQuakeCostBP, BP);
  return capCost(cost);
}

/** How many attacks a player can have on their way at once. */
export const MaxInFlight = 2;

// ── The trap ──

/** A trap's setting: how much of the target's mining it cuts, in BP, for how long, and its taps against the base, in BP. */
export interface TrapSettingSpec {
  cutBP: number;
  lasts: number;
  tapsBP: number;
}

/**
 * The settings of a trap, by TrapSetting: for how long at the reference
 * scale (trapLengthBP). Left alone, each takes the same; a strong one is
 * quick to clear, a long one thorny.
 */
const trapSettings: Record<TrapSetting, TrapSettingSpec> = {
  // The quick one cuts the most in all: 12 s of mining, 10 and 8 for the others.
  [TrapSetting.JawTrap]: { cutBP: 6000, lasts: 20, tapsBP: 5000 },
  [TrapSetting.GlueTrap]: { cutBP: 2500, lasts: 40, tapsBP: 10000 },
  [TrapSetting.Brambles]: { cutBP: 1000, lasts: 80, tapsBP: 15000 },
};
/** Traps last longer in longer matches, as the Rats do: ×0.75 in 3 minutes, ×1.25 in 5, ×2.5 in 15, ×1 in a story level (StoryPace). */
const trapLengthBP = [7500, 12500, 25000, 10000];

export const NumTrapSettings = Object.keys(trapSettings).length;

export function trapSetting(setting: TrapSetting | number, pace: Pace): TrapSettingSpec {
  const trap = trapSettings[setting as TrapSetting] ?? fail("unknown trap setting");
  return { ...trap, lasts: div(trap.lasts * (trapLengthBP[pace] ?? fail("unknown length")), BP) };
}

// ── Travel ──

/** How long an attack or a convoy of `kind` sent by `race` travels at this pace, in seconds. Goblins' attacks travel faster. */
export function travel(kind: AttackKind | number, race: Race, pace: Pace): number {
  const timing = timingsFor(pace);
  if (kind === AttackKind.Convoy) return timing.travelConvoy;
  const seconds = attackTravel(kind, timing);
  return race === Race.Goblin ? div(seconds * goblinTravelBP, BP) : seconds;
}

/** How long an attack of `kind` travels before the race's bonus. */
function attackTravel(kind: AttackKind | number, timing: Timings): number {
  switch (kind) {
    case AttackKind.Rats:
    case AttackKind.Trap:
      return timing.travelRats;
    case AttackKind.Raid:
      return timing.travelRaid;
    case AttackKind.CaveIn:
    case AttackKind.Quake:
      return timing.travelCaveIn;
    case AttackKind.Intercept:
      // Half a convoy's: launched early enough, it gets there first.
      return div(timing.travelConvoy, 2);
    default:
      return fail("unknown attack kind");
  }
}

// ── What they take ──

const ratsShareBP = 2500;
const raidShareBP = 2500;
const raidCapMultiple = 3;

/** What a cave-in that finds no building gives back to its sender, in BP of its price. */
export const CaveInRefundBP = 5000;

/** What a cave-in that finds no building gives back to its sender: half its cost. */
export const caveInRefund = (cost: number) => applyBP(cost, CaveInRefundBP);

export function ratsDiversion(targetRate: number, attacker: Heroes): number {
  if (targetRate < 0) fail("negative production rate");
  let share = ratsShareBP;
  const tamer = heroPassive(Hero.RatTamer, attacker[Hero.RatTamer] ?? 0);
  if (tamer > 0) share = tamer;
  return mulDiv(targetRate, share, BP);
}

export function raidLoot(stock: number, protectionBP: number, attacker: Race, heroes: Heroes, cost: number): number {
  if (stock <= 0 || protectionBP >= BP) return 0;
  if (protectionBP < 0) fail("negative protection");
  let loot = applyBP(applyBP(stock, BP - protectionBP), raidShareBP);
  if (attacker === Race.Goblin) loot = applyBP(loot, goblinRaidLootBP);
  const pilferer = heroPassive(Hero.Pilferer, heroes[Hero.Pilferer] ?? 0);
  if (pilferer > 0) loot = applyBP(loot, BP + pilferer);
  return Math.min(loot, raidCapMultiple * cost);
}
