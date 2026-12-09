// The shop's catalogue: the packs of diamonds; for diamonds, the Lava Forge,
// Frost Cave and Moss collections, the emotes and gestures, and the
// decorations that others see (hats, island props, card backgrounds, the
// victory wiggle); for nuggets or diamonds, what only its owner sees or says
// (tap sounds, numbers, phrases) and two Moss pieces. The shop (shop.ts)
// sells them; diamond ids and prices must match the shop realm.

import {
  type DecorSlot,
  noAdsItem,
  premiumEmotes,
  type ShopItem,
  type SkinCategory,
  skinCategories,
} from "@kingofthemine/core";

/** One item of the catalogue: its price in diamonds, the same as on chain, in nuggets, or both (either pays). */
export interface ItemDef {
  id: string;
  name: string;
  kind: ShopItem["kind"];
  category?: SkinCategory;
  theme?: string;
  /** A decoration: its slot and its variant there. */
  slot?: DecorSlot;
  variant?: string;
  /** A seasonal item: on sale until then (unix seconds). */
  until?: number;
  what: string;
  diamonds?: number;
  nuggets?: number;
  contents?: string[];
  /** Given by a pack, never sold alone. */
  packOnly?: boolean;
}

const themes = [
  { id: "lava", name: "Lava", collection: "Lava Forge" },
  { id: "frost", name: "Frost", collection: "Frost Cave" },
];
const categoryNames: Record<SkinCategory, string> = {
  crystal: "crystal",
  burst: "tap burst",
  island: "island",
  mascot: "mascot",
  pickaxe: "pickaxe",
  attacks: "raiders",
  buildings: "buildings",
  heroes: "heroes",
};
const categoryWhat: Record<SkinCategory, string> = {
  crystal: "The crystal you tap.",
  burst: "What flies from the crystal when you tap it.",
  island: "The ground of your mine.",
  mascot: "Your miner, by the crystal.",
  pickaxe: "The pickaxe in your miner's hands. Only a skin: it mines no more than another.",
  attacks: "Your Rats, raid sacks and Ferret: they stay rats and sacks, so everyone knows what comes.",
  buildings: "Prospectors, Mine Shafts, the Crystal Forge and the Strongbox.",
  heroes: "A skin for the heroes you hire; everyone still knows who is who.",
};
// The prices in diamonds: 100 diamonds for $0.99.
const skinDiamonds: Record<SkinCategory, number> = {
  crystal: 150,
  burst: 100,
  island: 100,
  mascot: 100,
  pickaxe: 100,
  attacks: 100,
  buildings: 100,
  heroes: 100,
};

/**
 * The packs of diamonds: the bigger, the more diamonds per dollar.
 * Ids, diamonds and prices must match the shop realm (ensureCatalogue adds
 * them on a local chain).
 */
export const diamondPacks: ReadonlyArray<{ id: string; name: string; diamonds: number; cents: number }> = [
  { id: "pouch", name: "Pouch", diamonds: 400, cents: 390 },
  { id: "sack", name: "Sack", diamonds: 1100, cents: 890 },
  { id: "chest", name: "Chest", diamonds: 2800, cents: 2090 },
  { id: "minecart", name: "Minecart", diamonds: 6000, cents: 4090 },
];
/**
 * The Moss pieces a player can also buy with nuggets: a skin to aim for
 * without paying. The rest of the Moss collection costs diamonds only.
 */
const mossNuggets: Partial<Record<SkinCategory, number>> = { burst: 300, pickaxe: 400 };

/** The end of the Winter season: its items leave the shop on 7 January 2027, 00:00 UTC; those who have them keep them. */
export const winterEnds = 1_799_280_000;
const propWhat = "A prop at the rim of your island. Everyone sees it; it never hides an intruder.";
const hatWhat = "A hat for your mascot, whatever your race.";
const cardWhat = "The background of your miner's card: in the ranking and for your friends.";
/** A decoration: what others see costs diamonds; what only its owner sees costs nuggets, or diamonds at once. */
function decor(
  id: string,
  slot: DecorSlot,
  variant: string,
  name: string,
  price: { nuggets?: number; diamonds: number },
  what: string,
  until?: number,
): ItemDef {
  return { id, name, kind: "decor", slot, variant, what, ...price, ...(until !== undefined ? { until } : {}) };
}

/** The catalogue. Premium ids and prices must match the shop realm (ensureCatalog adds them on a local chain). */
export const shopItems: readonly ItemDef[] = [
  ...themes.flatMap((theme) => [
    ...skinCategories.map(
      (category): ItemDef => ({
        id: `${theme.id}-${category}`,
        name: `${theme.name} ${categoryNames[category]}`,
        kind: "skin",
        category,
        theme: theme.id,
        what: categoryWhat[category],
        diamonds: skinDiamonds[category],
      }),
    ),
    {
      id: `${theme.id}-gesture`,
      name: premiumEmotes.find((emote) => emote.id === `${theme.id}-gesture`)!.name,
      kind: "emote",
      theme: theme.id,
      what: "A gesture of your mascot, on your island.",
      diamonds: 100,
    } as ItemDef,
  ]),
  ...themes.map(
    (theme): ItemDef => ({
      id: `${theme.id}-set`,
      name: `${theme.collection} collection`,
      kind: "set",
      theme: theme.id,
      what: "Every item of the theme. It costs only what you are missing.",
      diamonds: 500,
      contents: [...skinCategories.map((category) => `${theme.id}-${category}`), `${theme.id}-gesture`],
    }),
  ),
  {
    id: "founder",
    name: "Founder pack",
    kind: "pack",
    what: "The title Founder, an animated frame and the Founder crystal. On sale during Season 1 only: from the mainnet launch until 3 months after.",
    diamonds: 400,
    contents: ["founder", "founder-frame", "founder-crystal"],
  },
  {
    id: noAdsItem,
    name: "No ads",
    kind: "perk",
    what: "No more video ads between matches, on every device you sign in with. It changes nothing in a match.",
    diamonds: 700,
  },
  {
    id: "founder-crystal",
    name: "Founder crystal",
    kind: "skin",
    category: "crystal",
    theme: "founder",
    what: "Gold and violet, from the Founder pack.",
    packOnly: true,
  },
  ...["phrase-is-that-all", "phrase-gem-rain", "phrase-too-slow", "gesture-dance", "gesture-laugh"].map(
    (id): ItemDef => ({
      id,
      name: premiumEmotes.find((emote) => emote.id === id)!.name,
      kind: "emote",
      what: id.startsWith("phrase")
        ? "An emote: a line you can say in a match."
        : "A gesture of your mascot, on your island.",
      diamonds: 100,
    }),
  ),
  ...skinCategories.map(
    (category): ItemDef => ({
      id: `moss-${category}`,
      name: `Moss ${categoryNames[category]}`,
      kind: "skin",
      category,
      theme: "moss",
      what: categoryWhat[category],
      diamonds: skinDiamonds[category],
      ...(mossNuggets[category] !== undefined ? { nuggets: mossNuggets[category] } : {}),
    }),
  ),
  {
    id: "moss-set",
    name: "Moss collection",
    kind: "set",
    theme: "moss",
    what: "Every item of the theme. It costs only what you are missing.",
    diamonds: 500,
    contents: skinCategories.map((category) => `moss-${category}`),
  },
  { id: "gesture-wave", name: "Wave", kind: "emote", what: "A gesture of your mascot, on your island.", diamonds: 100 },
  {
    id: "gesture-fist",
    name: "Fist up",
    kind: "emote",
    what: "A gesture of your mascot, on your island.",
    diamonds: 100,
  },
  // What only its owner hears or sees, or a line: nuggets (none under minNuggets; only the deal of the day goes
  // under it), or diamonds at once.
  ...(
    [
      ["phrase-rematch", 300],
      ["phrase-shiny", 300],
      ["phrase-hold-my-pickaxe", 350],
      ["phrase-not-my-gems", 350],
    ] as const
  ).map(
    ([id, nuggets]): ItemDef => ({
      id,
      name: premiumEmotes.find((emote) => emote.id === id)!.name,
      kind: "emote",
      what: "An emote: a line you can say in a match.",
      nuggets,
      diamonds: 100,
    }),
  ),
  decor(
    "tap-pop",
    "tap",
    "pop",
    "Pop taps",
    { nuggets: 300, diamonds: 100 },
    "A pop on every tap of your crystal. Only you hear it.",
  ),
  decor(
    "tap-coin",
    "tap",
    "coin",
    "Coin taps",
    { nuggets: 350, diamonds: 100 },
    "A coin on every tap of your crystal. Only you hear it.",
  ),
  decor(
    "tap-bell",
    "tap",
    "bell",
    "Bell taps",
    { nuggets: 350, diamonds: 100 },
    "A bell on every tap of your crystal. Only you hear it.",
  ),
  decor(
    "tap-crunch",
    "tap",
    "crunch",
    "Crunch taps",
    { nuggets: 350, diamonds: 100 },
    "A crunch of rock on every tap of your crystal. Only you hear it.",
  ),
  decor(
    "numbers-comic",
    "numbers",
    "comic",
    "Comic numbers",
    { nuggets: 300, diamonds: 100 },
    "The gems that fly from your crystal, in comic letters. They say the same number.",
  ),
  decor(
    "numbers-pixel",
    "numbers",
    "pixel",
    "Pixel numbers",
    { nuggets: 300, diamonds: 100 },
    "The gems that fly from your crystal, in pixel letters. They say the same number.",
  ),
  decor(
    "numbers-gold",
    "numbers",
    "gold",
    "Gold leaf numbers",
    { nuggets: 400, diamonds: 100 },
    "The gems that fly from your crystal, in gold leaf. They say the same number.",
  ),
  // What others see: diamonds only.
  decor("prop-mushrooms", "front", "mushrooms", "Mushrooms", { diamonds: 100 }, propWhat),
  decor("prop-lantern", "back", "lantern", "Lantern", { diamonds: 100 }, propWhat),
  decor("prop-banner", "back", "banner", "Race banner", { diamonds: 100 }, propWhat),
  decor("prop-minecart", "front", "minecart", "Minecart", { diamonds: 100 }, propWhat),
  decor(
    "prop-snowman",
    "front",
    "snowman",
    "Snowman",
    { diamonds: 100 },
    `${propWhat} Winter: on sale until 6 January.`,
    winterEnds,
  ),
  decor("hat-party", "hat", "party", "Party hat", { diamonds: 100 }, hatWhat),
  decor("hat-helmet", "hat", "helmet", "Miner's helmet", { diamonds: 100 }, hatWhat),
  decor("hat-crown", "hat", "crown", "Flower crown", { diamonds: 100 }, hatWhat),
  decor(
    "hat-winter",
    "hat",
    "winter",
    "Winter hat",
    { diamonds: 100 },
    `${hatWhat} Winter: on sale until 6 January.`,
    winterEnds,
  ),
  decor("card-stars", "card", "stars", "Starry card", { diamonds: 100 }, cardWhat),
  decor("card-vein", "card", "vein", "Gold vein card", { diamonds: 100 }, cardWhat),
  decor(
    "victory-wiggle",
    "victory",
    "wiggle",
    "Victory wiggle",
    { diamonds: 150 },
    "Your mascot celebrates on the results screen when you win.",
  ),
];

/** What a premium pack gives beyond itself: the Founder crystal. */
export const packSkins: Record<string, string[]> = { founder: ["founder-crystal"] };
/** Looks of the challenges' shop that come with a pack. */
export const packLooks: Record<string, string[]> = { founder: ["founder-frame", "founder"] };
