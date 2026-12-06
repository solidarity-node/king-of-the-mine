// The tunnel trolls: when they come out, how long
// they stay, their health, their chest and what one still standing takes.

import { type Length, MG } from "@kingofthemine/core";
import { applyBP, BP, div, fail, type Pace, secondsOf } from "./units.ts";

/** When the trolls come out, in seconds after the start: at a quarter and three quarters of the match. */
export const trollOffsets = (length: Length) => [div(secondsOf(length), 4), div(secondsOf(length) * 3, 4)];

const trollDurations = [30, 30, 60, 40]; // by Length, then StoryPace

/** How long a troll stays in the tunnel, in seconds. */
export const trollDuration = (pace: Pace) => trollDurations[pace] ?? fail("unknown length");

/** Its health: 90 hits per player, 15 s of tapping each at the full rate. */
export const trollHp = (players: number) => 90 * players;

/** Its chest, shared by the hits when it falls: 100 gems and 30 s of everyone's production. */
export const trollChest = (totalRate: number) => 100 * MG + 30 * totalRate;

/** The share of what Strongboxes do not protect that a troll still standing takes from the player who hit it least. */
export const TrollLootBP = 1500;

/** What a troll that survives takes from the player who hit it least: TrollLootBP of what Strongboxes do not protect. */
export const trollLoot = (stock: number, protectionBP: number) =>
  stock <= 0 ? 0 : applyBP(applyBP(stock, BP - protectionBP), TrollLootBP);
