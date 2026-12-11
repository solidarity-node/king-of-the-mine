// The buildings: what each costs and
// mines, the Strongboxes' protection and the Guard posts.

import { Building, Fork, Hero, MG, Race } from "@kingofthemine/core";
import { heroPassive, type Heroes } from "./heroes.ts";
import { cheapPicksBP, noPaths, type Paths, took } from "./paths.ts";
import { dwarfStrongboxBP, spriteBuildingCostBP } from "./races.ts";
import { BP, capCost, type CostSpec, div, fail, MaxCost, mulDiv, NumBuildings, type Pace, priced } from "./units.ts";
import { reinforcedBP, reinforcedCapBP, reinforcedDwarfCapBP } from "./workshop.ts";

interface BuildingSpec {
  /** MG, price of the first copy. */
  baseCost: number;
  /** BP, price multiplier per copy already owned. */
  growth: number;
  /** MG per second, production of one copy. */
  rate: number;
}

export const buildingSpecs: readonly BuildingSpec[] = [
  { baseCost: 0, growth: 0, rate: 1 * MG }, // Burrow
  { baseCost: 60 * MG, growth: 11500, rate: 1 * MG }, // Prospector
  { baseCost: 400 * MG, growth: 11500, rate: 5 * MG }, // Mine Shaft
  { baseCost: 3000 * MG, growth: 11500, rate: 30 * MG }, // Crystal Forge
  { baseCost: 100 * MG, growth: 15000, rate: 0 }, // Strongbox
  { baseCost: 0, growth: 0, rate: 0 }, // Guard post: priced on production, guardPostCost
  { baseCost: 8000 * MG, growth: 11500, rate: 100 * MG }, // Deep Drill: the workshop's mine, 5 minutes and more
];

/** The buildings that mine, in the order of their specs: the Burrow, Strongboxes and Guard posts mine nothing more. */
export const mines: readonly Building[] = [
  Building.Prospector,
  Building.MineShaft,
  Building.CrystalForge,
  Building.DeepDrill,
];

export function buildingCost(
  building: Building,
  owned: number,
  race: Race,
  heroes: Heroes,
  paths: Paths = noPaths,
): number {
  if (building === Building.Burrow) fail("the Burrow cannot be built");
  if (building === Building.GuardPost) fail("a Guard post is priced on production: guardPostCost");
  if (building < 0 || building >= NumBuildings) fail("unknown building");
  if (owned < 0) fail("negative building count");
  const spec = buildingSpecs[building]!;
  let cost = spec.baseCost;
  for (let i = 0; i < owned; i++) {
    cost = mulDiv(cost, spec.growth, BP);
    if (cost >= MaxCost) return MaxCost;
  }
  if (race === Race.Sprite) cost = mulDiv(cost, spriteBuildingCostBP, BP);
  const discount = heroPassive(Hero.Engineer, heroes[Hero.Engineer] ?? 0);
  if (discount > 0) cost = mulDiv(cost, BP - discount, BP);
  if (took(paths, Fork.Prospectors, 2) && (building === Building.Prospector || building === Building.MineShaft)) {
    cost = mulDiv(cost, cheapPicksBP, BP);
  }
  return capCost(cost);
}

/**
 * The shop's fixed prices (buildings, Strongboxes, Pickaxe and Instinct,
 * heroes and their levels) by Length, then StoryPace: 30 % in 3 minutes,
 * 60 % in 5, so that a person who taps 2 or 3 times a second reaches the
 * Crystal Forge (measured with the simulator's people). Prices indexed on
 * production (attacks, Guard posts) follow the match by themselves.
 */
export const priceScaleBP = [3000, 6000, BP, BP];

/** A fixed price of the shop at this pace (priceScaleBP). */
export function lengthPrice(pace: Pace, cost: number): number {
  const scaleBP = priceScaleBP[pace] ?? fail("unknown length");
  return capCost(mulDiv(cost, scaleBP, BP));
}

// ── Strongboxes ──

const strongboxFirstBP = 3000;
const strongboxCapBP = 6000;
const strongboxDwarfCapBP = 7500;

/** The share of a hoard Strongboxes keep from raids; the workshop's Reinforced Strongboxes make each protect 30 % more, up to 80 %. */
export function strongboxProtection(race: Race, strongboxes: number, reinforced = false): number {
  if (strongboxes < 0) fail("negative strongbox count");
  let protection = 0;
  let step = strongboxFirstBP;
  for (let i = 0; i < strongboxes && step > 0; i++) {
    protection += step;
    step = div(step, 2);
  }
  let limit = reinforced ? reinforcedCapBP : strongboxCapBP;
  if (race === Race.Dwarf) {
    protection = div(protection * dwarfStrongboxBP, BP);
    limit = reinforced ? reinforcedDwarfCapBP : strongboxDwarfCapBP;
  }
  if (reinforced) protection = div(protection * reinforcedBP, BP);
  return Math.min(protection, limit);
}

// ── Guard posts ──

/** Guard posts a player can build. */
export const MaxGuardPosts = 3;

/**
 * A Guard post's price follows its owner's production, as an attack's does:
 * a fixed price would weigh nothing once the mine has grown.
 */
const guardPostSpec: CostSpec = { base: 50 * MG, seconds: 15 };
const guardPostGrowthBP = 18000;

export function guardPostCost(owned: number, rate: number): number {
  if (owned < 0) fail("negative building count");
  if (owned >= MaxGuardPosts) return 0;
  let cost = priced(guardPostSpec, rate);
  for (let i = 0; i < owned; i++) cost = mulDiv(cost, guardPostGrowthBP, BP);
  return capCost(cost);
}

/** Seconds between two taps of a Guard post, while an intruder is in its mine. */
export const GuardTapEvery = 1;

/** What a Guard post's tap takes from an intruder, in BP of a tap: two plain taps. */
export const GuardTapBP = 20000;
