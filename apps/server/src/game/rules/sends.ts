// Sending gems to a teammate: the express
// send, the convoy, the interception and the fake convoy.

import { keptAfter, MG } from "@kingofthemine/core";
import { capCost, type CostSpec, priced } from "./units.ts";

/** The share of an express send that is destroyed. */
export const SendFeeBP = 2000;

/** What a teammate receives from an express send of `gems` MG. */
export const sendReceived = (gems: number) => keptAfter(gems, SendFeeBP);

/** The fewest gems a send or a convoy may carry, in MG. */
export const MinSend = MG;

/** The share of a convoy that is destroyed: it is cheaper, but slow and open to interception. */
export const ConvoyFeeBP = 800;

/** What a convoy of `gems` MG carries. */
export const convoyCarries = (gems: number) => keptAfter(gems, ConvoyFeeBP);

/** The share of a convoy an interception steals. */
export const InterceptShareBP = 5000;

/**
 * A fake convoy: it carries nothing and looks like a real one. Priced
 * a little below an interception, so that catching one costs more than
 * sending it.
 */
const decoySpec: CostSpec = { base: 30 * MG, seconds: 8 };
export const decoyCost = (rate: number) => capCost(priced(decoySpec, rate));
