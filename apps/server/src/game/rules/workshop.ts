// The workshop: what matches of 5 minutes and more
// add to the shop. The Deep Drill, the one-time crafts, the boosts and the
// Quake.

import { type Boost, Building, Craft, Length, MG } from "@kingofthemine/core";
import { capCost, type CostSpec, fail, type Pace, priced } from "./units.ts";

/**
 * Whether a match of this length opens the workshop: the Deep Drill, the
 * crafts, the boosts and the Quake. Not in 3 minutes, where everything else
 * can be bought already, nor in a story level.
 */
export const workshopOpen = (length: Length) => length === Length.Medium || length === Length.Long;

// ── Crafts ──

/** The one-time crafts a player bought, by Craft: 1 once bought. */
export type Crafts = number[];
export const NumCrafts = 4;
export const noCrafts: Crafts = new Array<number>(NumCrafts).fill(0);

/** The craft that makes each kind of mine mine more. */
export const craftOf: Partial<Record<number, Craft>> = {
  [Building.Prospector]: Craft.Lanterns,
  [Building.MineShaft]: Craft.Rails,
  [Building.CrystalForge]: Craft.Bellows,
};
/** What a craft makes its kind of mine mine, in BP of what it mined. */
export const CraftMineBP = 15000;
const craftCosts = [1000 * MG, 1200 * MG, 2500 * MG, 2500 * MG]; // Lanterns, Rails, Bellows, Reinforced Strongboxes
/** The Reinforced Strongboxes: each Strongbox protects 30 % more, up to 80 %, or 85 % for the Rock Golems. */
export const reinforcedBP = 13000;
export const reinforcedCapBP = 8000;
export const reinforcedDwarfCapBP = 8500;

export function craftCost(craft: Craft | number): number {
  return craftCosts[craft] ?? fail("unknown craft");
}

// ── Boosts ──

/** The boosts: a price in seconds of the buyer's production, like the attacks, how long they work and recharge. */
interface BoostSpec {
  cost: CostSpec;
  lasts: number;
  cooldown: number;
}
export const NumBoosts = 3;
const boostSpecs: BoostSpec[] = [
  { cost: { base: 50 * MG, seconds: 10 }, lasts: 15, cooldown: 90 }, // Gem Fever: taps ×2
  { cost: { base: 50 * MG, seconds: 11 }, lasts: 15, cooldown: 90 }, // Overdrive: buildings ×2
  { cost: { base: 50 * MG, seconds: 15 }, lasts: 20, cooldown: 120 }, // Crystal Shield: attacks bounce off
];
/** What Gem Fever makes of a tap, in BP. */
export const GemFeverBP = 20000;
/** What Overdrive makes of the buildings' mining while it works, in BP. */
export const OverdriveBP = 20000;

function boostSpec(boost: Boost | number): BoostSpec {
  return boostSpecs[boost] ?? fail("unknown boost");
}
export const boostCost = (boost: Boost | number, rate: number) => capCost(priced(boostSpec(boost).cost, rate));
export const boostLasts = (boost: Boost | number) => boostSpec(boost).lasts;
export const boostCooldown = (boost: Boost | number) => boostSpec(boost).cooldown;

// ── The Quake ──

/** The Quake: its tremors cut this share of what the target's buildings mine, for this long by length (the last one: StoryPace). */
export const QuakeCutBP = 5000;
const quakeSeconds = [20, 33, 60, 30];
export const quakeLasts = (pace: Pace) => quakeSeconds[pace] ?? fail("unknown length");
