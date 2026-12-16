// The words and numbers of the shop: prices, the stall's countdown, the
// season's last day, and what a purchase says.
import type { Look, ShopItem, ShopView } from "@kingofthemine/core";
import { count } from "../lib/names.ts";

/** US cents as dollars: "$4.99". */
export const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/** The name of the chain's coin: GNOT on the mainnet, test GNOT elsewhere. */
export const gnotName = (mainnet: boolean) => (mainnet ? "GNOT" : "test GNOT");

/** ugnot in GNOT: "1.5 GNOT" on the mainnet, "1.5 test GNOT" elsewhere. */
export const gnot = (ugnot: number, mainnet: boolean) =>
  `${(ugnot / 1_000_000).toLocaleString("en-US", { maximumFractionDigits: 2 })} ${gnotName(mainnet)}`;

/** A wait in hours, minutes and seconds: "07:05:09". */
export const countdown = (secondsLeft: number) =>
  [Math.floor(secondsLeft / 3600), Math.floor((secondsLeft % 3600) / 60), secondsLeft % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");

/** The day a season ends, in words: the day before `until`, which is a midnight UTC. */
export const lastDay = (until: number) =>
  new Date((until - 86_400) * 1000).toLocaleDateString("en-US", { day: "numeric", month: "long", timeZone: "UTC" });

/** What comes after buying an item: worn at once, or said in the next match. */
function afterBuying(item: ShopItem, decorationsWorn: boolean): string {
  if (item.kind === "skin" || (decorationsWorn && item.slot && item.slot !== "victory")) return " Wearing it.";
  if (item.kind === "emote") return " Say it in your next match.";
  return "";
}

/** The note after buying an item with nuggets. */
export function nuggetsBought(item: ShopItem): string {
  return `${item.name} is yours, for ${count(item.nuggets ?? 0)} nuggets.${afterBuying(item, true)}`;
}

/** The note after buying an item with diamonds. */
export function diamondsBought(item: ShopItem): string {
  return `${item.name} is yours, for ${count(item.diamonds ?? 0)} diamonds.${afterBuying(item, false)} Saved on chain ✓`;
}

/** Whether an item is worn now: the decoration of its slot, or the skin of its category. */
export function isWorn(shop: ShopView | null, item: ShopItem): boolean {
  if (item.slot) return shop?.decorations[item.slot] === item.id;
  if (item.category) return shop?.wearing[item.category] === item.id;
  return false;
}

/** The colour of a look's price: yours, affordable in nuggets, short of nuggets, or only earned. */
export function lookPriceTone(look: Look, nuggets: number): string {
  if (look.owned) return "yours";
  if (look.price > 0) return nuggets >= look.price ? "nug" : "need";
  return "lock";
}

/** What an item without a price of its own says once it is the player's. */
export function ownedNote(item: ShopItem): string {
  if (item.kind === "emote") return "Yours: say it in a match";
  if (item.slot === "victory") return "Yours: win to see it";
  return "Yours";
}

/** The line under the tap sample: the numbers are only seen, the sound is only heard, or it is off. */
export function tapSampleHint(hear: boolean, soundIsOn: boolean): string {
  if (!hear) return "Only you see your numbers fly";
  return soundIsOn
    ? "Tap the crystal to hear it. Only you hear it"
    : "The sound is off: turn it on in the menu to hear it";
}
