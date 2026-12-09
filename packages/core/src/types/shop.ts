// The shop: skins, decorations, packs and what the
// game server says a player owns and wears.

/** What a skin dresses: each category is worn on its own, and themes mix. */
export const skinCategories = [
  "crystal",
  "burst",
  "island",
  "mascot",
  "pickaxe",
  "attacks",
  "buildings",
  "heroes",
] as const;

export type SkinCategory = (typeof skinCategories)[number];

/** The theme each category wears: "base" for the look of the game, or "lava", "frost", "moss", "founder". */
export type Skins = Record<SkinCategory, string>;

/**
 * The decorations of the shop: small looks, one worn per slot; what others
 * see costs diamonds, what only its owner sees nuggets or diamonds. "hat" sits on the mascot; "front" and "back"
 * are props at the rim of the island, away from intruders; "tap" is the sound
 * of a tap on the crystal and "numbers" the style of the gain that flies
 * from it (both only for their owner); "card" is the background of the
 * miner's card; "victory" plays on the results screen after a win.
 */
export const decorSlots = ["hat", "front", "back", "tap", "numbers", "card", "victory"] as const;

export type DecorSlot = (typeof decorSlots)[number];

/**
 * What a player wears in each slot, by variant: hat "party", "helmet", "crown",
 * "winter"; front "mushrooms", "minecart", "snowman"; back "lantern",
 * "banner"; tap "pop", "coin", "bell", "crunch"; numbers "comic", "pixel",
 * "gold"; card "stars", "vein"; victory "wiggle". A slot left out wears nothing.
 */
export type Decorations = Partial<Record<DecorSlot, string>>;

/** An item of the shop: a skin, an emote, a collection, the Founder pack, No ads (a perk), or a decoration. */
export interface ShopItem {
  id: string;
  name: string;
  kind: "skin" | "emote" | "set" | "pack" | "perk" | "decor";
  category?: SkinCategory;
  /** A decoration: the slot it is worn in, and its variant there (see Decorations). */
  slot?: DecorSlot;
  variant?: string;
  /** The theme of a skin, or of the skins of a collection. */
  theme?: string;
  /** What a collection or a pack gives. */
  contents?: string[];
  what: string;
  owned: boolean;
  /** Its price for this player in diamonds, when diamonds buy it (a collection costs only what is missing). */
  diamonds?: number;
  /** Its price today in nuggets, when nuggets buy it, lower when it is the deal of the day. With both prices, either pays. */
  nuggets?: number;
  /** The deal of the day: the price before the deal. */
  fullNuggets?: number;
  /** A seasonal item: on sale until then (unix seconds); kept by those who have it. */
  until?: number;
  forSale: boolean;
}

/**
 * The Trader's stall: four nugget items a day, the same for everyone,
 * picked by the UTC date like the challenges; the first is the deal of the
 * day, at a lower price. A new stall at midnight UTC.
 */
export interface TraderView {
  /** Today's four items, by id; the deal first. */
  picks: string[];
  deal: string;
  /** How much the deal takes off, in percent. */
  dealOff: number;
  /** When the stall changes (unix seconds): the next midnight UTC. */
  endsAt: number;
}

/**
 * A pack of diamonds, the premium currency: the bigger, the more
 * diamonds per dollar. Bought in GNOT with a wallet, or on the payment page.
 */
export interface DiamondPack {
  id: string;
  name: string;
  diamonds: number;
  /** Its price in US cents, and in ugnot at the shop's rate (0 until the chain is read). */
  cents: number;
  ugnot: number;
  /** How many more diamonds per dollar than the smallest pack, in percent. */
  bonus: number;
  forSale: boolean;
}

/** The shop as one player sees it. */
export interface ShopView {
  items: ShopItem[];
  /** The item worn in each category; "" for the base look. */
  wearing: Record<SkinCategory, string>;
  /** The decoration worn in each slot, by item id; "" for the base look. */
  decorations: Record<DecorSlot, string>;
  trader: TraderView;
  nuggets: number;
  /** The player's diamonds, read on chain (0 while it does not answer), and the packs that sell them. */
  diamonds: number;
  packs: DiamondPack[];
  /** Where wallets buy: the shop realm, and the price of one dollar in ugnot. */
  shopPath: string;
  rate: number;
  /** Test mode: diamonds come free from the demo payment page. */
  demo: boolean;
  /** False when the chain could not be read: premium prices and purchases wait. */
  chain: boolean;
}

/** The premium item that removes the ad break. */
export const noAdsItem = "no-ads";

/**
 * The ad break for one player: which ads the server plays ("off":
 * none; "demo": a placeholder during the test, standing in for the ad
 * network's video), whether the player owns No ads, and how often a break
 * comes.
 */
export interface AdsView {
  mode: "off" | "demo";
  noAds: boolean;
  /** Matches a player finishes between two ad breaks. */
  every: number;
}
