// The shop: skins, emotes, the Lava Forge and Frost
// Cave collections, the Founder pack, and No ads, which removes the ad break
// between matches; and, for nuggets, the Moss collection, gestures, phrases
// and decorations (hats, island props, tap sounds, numbers, card
// backgrounds, a victory wiggle). The Trader's stall offers four nugget items
// a day, the same for everyone, one of them at 30% off. It changes how the
// game looks, never how it plays.
//
// Premium items cost diamonds, the premium currency, bought in four packs.
// Both live on chain, in the shop realm: a wallet buys a
// pack with BuyDiamonds, in GNOT; any other player goes through the demo
// payment page, and the server calls GrantDiamonds with the number it gave
// the payment (free during the test). An item is bought with diamonds: the
// server calls BuyFor when the player picks it. The realm says what each
// player owns, their diamonds, and what a collection costs them. Items
// bought with nuggets, and what each player wears, stay on this server: a
// change of skin costs no transaction. The server keeps the last premium
// items it read for each player, so a match knows their skins and emotes
// without asking the chain.

import { randomUUID } from "node:crypto";
import {
  decorSlots,
  emotes,
  noAdsItem,
  premiumEmotes,
  skinCategories,
  type Decorations,
  type DecorSlot,
  type DiamondPack,
  type KeyValueStorage,
  type ShopItem,
  type ShopView,
  type SkinCategory,
  type Skins,
  type TraderView,
  messageOf,
} from "@kingofthemine/core";
import { random, type Challenges } from "../progress/challenges.ts";

export class ShopError extends Error {}

/** One item of the catalogue. Premium items carry a price in diamonds, the same as on chain; the others a price in nuggets. */
export interface ItemDef {
  id: string;
  name: string;
  kind: ShopItem["kind"];
  category?: SkinCategory;
  theme?: string;
  /** A decoration: its slot and its look there. */
  slot?: DecorSlot;
  look?: string;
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
  pickaxe: "The pickaxe in your miner's hands. Only a look: it mines no more than another.",
  attacks: "Your Rats, raid sacks and Ferret: they stay rats and sacks, so everyone knows what comes.",
  buildings: "Prospectors, Mine Shafts, the Forge and the Strongbox.",
  heroes: "A look for the heroes you hire; everyone still knows who is who.",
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
const mossNuggets: Record<SkinCategory, number> = {
  crystal: 500,
  burst: 300,
  island: 600,
  mascot: 400,
  pickaxe: 400,
  attacks: 500,
  buildings: 700,
  heroes: 800,
};

/** The end of the Winter season: its items leave the shop on 7 January 2027, 00:00 UTC; those who have them keep them. */
export const winterEnds = 1_799_280_000;
const propWhat = "A prop at the rim of your island. Everyone sees it; it never hides an intruder.";
const hatWhat = "A hat for your mascot, whatever your race.";
const cardWhat = "The background of your miner's card: in the ranking and for your friends.";
function decor(
  id: string,
  slot: DecorSlot,
  look: string,
  name: string,
  nuggets: number,
  what: string,
  until?: number,
): ItemDef {
  return { id, name, kind: "decor", slot, look, what, nuggets, ...(until !== undefined ? { until } : {}) };
}

/** The catalogue. Premium ids and prices must match the shop realm (ensureCatalog adds them on a local chain). */
export const shopItems: readonly ItemDef[] = [
  ...themes.flatMap((t) => [
    ...skinCategories.map(
      (c): ItemDef => ({
        id: `${t.id}-${c}`,
        name: `${t.name} ${categoryNames[c]}`,
        kind: "skin",
        category: c,
        theme: t.id,
        what: categoryWhat[c],
        diamonds: skinDiamonds[c],
      }),
    ),
    {
      id: `${t.id}-gesture`,
      name: premiumEmotes.find((e) => e.id === `${t.id}-gesture`)!.name,
      kind: "emote",
      theme: t.id,
      what: "A gesture of your mascot, on your island.",
      diamonds: 100,
    } as ItemDef,
  ]),
  ...themes.map(
    (t): ItemDef => ({
      id: `${t.id}-set`,
      name: `${t.collection} collection`,
      kind: "set",
      theme: t.id,
      what: "Every item of the theme. It costs only what you are missing.",
      diamonds: 500,
      contents: [...skinCategories.map((c) => `${t.id}-${c}`), `${t.id}-gesture`],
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
      name: premiumEmotes.find((e) => e.id === id)!.name,
      kind: "emote",
      what: id.startsWith("phrase") ? "A phrase you can say in a match." : "A gesture of your mascot, on your island.",
      diamonds: 100,
    }),
  ),
  ...skinCategories.map(
    (c): ItemDef => ({
      id: `moss-${c}`,
      name: `Moss ${categoryNames[c]}`,
      kind: "skin",
      category: c,
      theme: "moss",
      what: categoryWhat[c],
      nuggets: mossNuggets[c],
    }),
  ),
  { id: "gesture-wave", name: "Wave", kind: "emote", what: "A gesture of your mascot, on your island.", nuggets: 300 },
  {
    id: "gesture-fist",
    name: "Fist up",
    kind: "emote",
    what: "A gesture of your mascot, on your island.",
    nuggets: 400,
  },
  // Small looks for nuggets: none under minNuggets, two full days of challenges. Only the deal of the day goes under it.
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
      name: premiumEmotes.find((e) => e.id === id)!.name,
      kind: "emote",
      what: "A phrase you can say in a match.",
      nuggets,
    }),
  ),
  decor("tap-pop", "tap", "pop", "Pop taps", 300, "A pop on every tap of your crystal. Only you hear it."),
  decor("tap-coin", "tap", "coin", "Coin taps", 350, "A coin on every tap of your crystal. Only you hear it."),
  decor("tap-bell", "tap", "bell", "Bell taps", 350, "A bell on every tap of your crystal. Only you hear it."),
  decor(
    "tap-crunch",
    "tap",
    "crunch",
    "Crunch taps",
    350,
    "A crunch of rock on every tap of your crystal. Only you hear it.",
  ),
  decor(
    "numbers-comic",
    "numbers",
    "comic",
    "Comic numbers",
    300,
    "The gems that fly from your crystal, in comic letters. They say the same number.",
  ),
  decor(
    "numbers-pixel",
    "numbers",
    "pixel",
    "Pixel numbers",
    300,
    "The gems that fly from your crystal, in pixel letters. They say the same number.",
  ),
  decor(
    "numbers-gold",
    "numbers",
    "gold",
    "Gold leaf numbers",
    400,
    "The gems that fly from your crystal, in gold leaf. They say the same number.",
  ),
  decor("prop-mushrooms", "front", "mushrooms", "Mushrooms", 350, propWhat),
  decor("prop-lantern", "back", "lantern", "Lantern", 400, propWhat),
  decor("prop-banner", "back", "banner", "Race banner", 400, propWhat),
  decor("prop-minecart", "front", "minecart", "Minecart", 450, propWhat),
  decor("prop-snowman", "front", "snowman", "Snowman", 450, `${propWhat} Winter: on sale until 6 January.`, winterEnds),
  decor("hat-party", "hat", "party", "Party hat", 400, hatWhat),
  decor("hat-helmet", "hat", "helmet", "Miner's helmet", 400, hatWhat),
  decor("hat-crown", "hat", "crown", "Flower crown", 450, hatWhat),
  decor("hat-winter", "hat", "winter", "Winter hat", 500, `${hatWhat} Winter: on sale until 6 January.`, winterEnds),
  decor("card-stars", "card", "stars", "Starry card", 350, cardWhat),
  decor("card-vein", "card", "vein", "Gold vein card", 400, cardWhat),
  decor(
    "victory-wiggle",
    "victory",
    "wiggle",
    "Victory wiggle",
    600,
    "Your mascot celebrates on the results screen when you win.",
  ),
];

const itemOf = (id: string) => shopItems.find((i) => i.id === id);
/** Whether a nugget item is on sale at t: a seasonal one only until its end. */
const onSale = (i: ItemDef, t: number) => i.nuggets !== undefined && (i.until === undefined || t < i.until);

// ── The Trader's stall ──

/** The deal of the day takes this much off, in percent. */
export const dealOff = 30;
/** The shelf an item stands on: the stall takes its four items from four different shelves. */
function shelfOf(i: ItemDef): string {
  if (i.slot === "front" || i.slot === "back") return "props";
  if (i.slot !== undefined) return i.slot;
  if (i.kind === "emote") return i.id.startsWith("phrase") ? "phrases" : "moves";
  return i.theme ?? i.kind;
}

/**
 * Whether an item is for sale at t: never alone when it only comes in a
 * pack; a nugget item by its dates; a diamond item as the shop realm says.
 */
function forSaleNow(d: ItemDef, chain: ChainCatalog["items"][number] | undefined, t: number): boolean {
  if (d.packOnly) return false;
  if (d.nuggets !== undefined) return onSale(d, t);
  return !!chain?.forSale;
}

/** Today's stall at t: four nugget items on sale, picked by the UTC day from four shelves; the first is the deal of the day. */
export function traderPicks(t: number): string[] {
  const dayNumber = Math.floor(t / 86_400);
  const r = random(dayNumber * 2654435761 + 7);
  const items = shopItems.filter((i) => onSale(i, t));
  const shelves = [...new Set(items.map(shelfOf))]
    .map((s) => ({ s, k: r() }))
    .sort((a, b) => a.k - b.k)
    .map((o) => o.s);
  return shelves.slice(0, 4).map((s) => {
    const on = items.filter((i) => shelfOf(i) === s);
    return on[Math.floor(r() * on.length)]!.id;
  });
}

/** A price with the deal taken off, rounded to 5 nuggets. */
export const dealPrice = (nuggets: number) => Math.max(5, Math.round((nuggets * (100 - dealOff)) / 500) * 5);

/** What a nugget item costs at t: less when it is the deal of the day. */
export function nuggetPrice(id: string, t: number): number {
  const item = itemOf(id);
  if (item?.nuggets === undefined) return 0;
  return traderPicks(t)[0] === id ? dealPrice(item.nuggets) : item.nuggets;
}
/** The number of an emote item in a match (emoteOf in packages/core). */
const emoteNumber = (id: string) => {
  const i = premiumEmotes.findIndex((e) => e.id === id);
  return i < 0 ? -1 : emotes.length + i;
};
/** What a premium pack gives beyond itself: the Founder crystal. */
const packSkins: Record<string, string[]> = { founder: ["founder-crystal"] };
/** Looks of the challenges' shop that come with a pack. */
const packLooks: Record<string, string[]> = { founder: ["founder-frame", "founder"] };

/** The shop realm, seen from the server. */
export interface ShopChain {
  catalog(address: string): Promise<ChainCatalog>;
  /** Grants the diamonds of a pack for the payment numbered `payment`, above the realm's last one. */
  grantDiamonds(address: string, pack: string, payment: number): Promise<void>;
  /** Buys an item for a player with their diamonds. */
  buyFor(address: string, item: string): Promise<void>;
}
export interface ChainCatalog {
  rate: number;
  /** The number of the last payment that gave something on chain. */
  lastPayment: number;
  /** The diamonds of the address read; 0 for the empty address. */
  diamonds: number;
  packs: Array<{ id: string; diamonds: number; cents: number; ugnot: number; forSale: boolean }>;
  items: Array<{ id: string; diamonds: number; forSale: boolean; owned: boolean; contents: string[] }>;
}

interface PlayerShop {
  /** The premium items last read on chain. */
  premium: string[];
  /** Items bought with nuggets. */
  owned: string[];
  /** What is worn in each skin category and each decoration slot. */
  wearing: Partial<Record<SkinCategory | DecorSlot, string>>;
  /** The demo payments: when, the pack of diamonds, the server's id of the payment, and the number sent to the realm. */
  payments: Array<{ at: number; pack: string; id: string; n: number }>;
}

export interface ShopDeps {
  store: KeyValueStorage;
  challenges: Challenges;
  /** The shop realm, or null while the chain cannot be reached. */
  chain: () => ShopChain | null;
  shopPath: string;
  /** Test mode: the demo payment page gives diamonds for free. */
  demo: boolean;
  clock: () => number;
  /** The address under which a key's progress is kept: the same for every key of a player (homes.ts). The key itself when left out. */
  home?: (address: string) => string;
}

/** Demo payments a player can make in a day. */
export const demoPerDay = 10;

/** Where the number of the last payment the server gave is kept. */
const lastPaymentKey = "shop/lastPayment";

export class Shop {
  constructor(private readonly deps: ShopDeps) {}

  /** The shop for a player, with the prices and what they own read on chain when it answers. */
  async view(address: string): Promise<ShopView> {
    let catalog: ChainCatalog | null = null;
    const chain = this.deps.chain();
    if (chain) {
      try {
        catalog = await chain.catalog(address);
        this.learn(
          address,
          catalog.items.filter((i) => i.owned && i.contents.length === 0).map((i) => i.id),
        );
      } catch (err) {
        console.warn(`shop: could not read the catalogue (${messageOf(err)})`);
      }
    }
    return this.build(address, catalog);
  }

  /** Whether a player owns No ads, read on chain when it answers, else as last read. */
  async noAds(address: string): Promise<boolean> {
    return (await this.view(address)).items.some((i) => i.id === noAdsItem && i.owned);
  }

  /** Gets a pack of diamonds from the demo payment page: the server grants it on chain. */
  async demoBuy(address: string, pack: string): Promise<ShopView> {
    if (!this.deps.demo) throw new ShopError("the demo payment page is closed");
    if (!diamondPacks.some((d) => d.id === pack)) throw new ShopError("unknown pack");
    const p = this.load(address);
    const now = this.deps.clock();
    if (p.payments.filter((x) => x.at > now - 86_400).length >= demoPerDay)
      throw new ShopError(`at most ${demoPerDay} demo purchases a day`);
    const chain = this.deps.chain();
    if (!chain) throw new ShopError("the chain cannot be reached; try again in a minute");
    const paymentId = `demo-${randomUUID()}`;
    // Each payment gets the next number, above the last one the realm saw and
    // the last one given here, with no wait in between: two purchases at once
    // get two numbers, and are granted in that order.
    const onChain = (await chain.catalog("")).lastPayment;
    const n = Math.max(onChain, Number(this.deps.store.get(lastPaymentKey) ?? 0)) + 1;
    this.deps.store.set(lastPaymentKey, String(n));
    await refused(chain.grantDiamonds(address, pack, n));
    p.payments.push({ at: now, pack, id: paymentId, n });
    p.payments = p.payments.slice(-50);
    this.save(address, p);
    return this.view(address);
  }

  /** Buys a premium item with the player's diamonds: the server buys it for them on chain. */
  async buyWithDiamonds(address: string, id: string): Promise<ShopView> {
    const item = itemOf(id);
    if (!item || item.diamonds === undefined || item.packOnly) throw new ShopError("unknown premium item");
    const chain = this.deps.chain();
    if (!chain) throw new ShopError("the chain cannot be reached; try again in a minute");
    await refused(chain.buyFor(address, id));
    const view = await this.view(address);
    this.wearNew(address, item);
    return { ...view, wearing: this.wearing(address) };
  }

  /** Buys an item with nuggets, at today's price: less when it is the deal of the day. */
  async buyWithNuggets(address: string, id: string): Promise<ShopView> {
    const item = itemOf(id);
    if (!item || item.nuggets === undefined) throw new ShopError("unknown item");
    const now = this.deps.clock();
    if (!onSale(item, now)) throw new ShopError("this item is no longer on sale");
    const p = this.load(address);
    if (this.owns(p, id)) throw new ShopError("you have it already");
    this.deps.challenges.spendNuggets(address, nuggetPrice(id, now));
    p.owned.push(id);
    this.save(address, p);
    this.wearNew(address, item);
    return this.build(address, null);
  }

  /** Wears an item in its category, or a decoration in its slot; "" goes back to the base look. */
  async wear(address: string, category: string, id: string): Promise<ShopView> {
    const isSlot = (decorSlots as readonly string[]).includes(category);
    if (!isSlot && !(skinCategories as readonly string[]).includes(category)) throw new ShopError("unknown category");
    const p = this.load(address);
    if (id !== "") {
      const item = itemOf(id);
      if (
        isSlot ? item?.kind !== "decor" || item.slot !== category : item?.kind !== "skin" || item.category !== category
      )
        throw new ShopError(isSlot ? "this is not a decoration of that slot" : "this is not a skin of that category");
      if (!this.owns(p, id)) throw new ShopError("you do not have it yet");
    }
    p.wearing[category as SkinCategory | DecorSlot] = id;
    this.save(address, p);
    return this.build(address, null);
  }

  /** What a player brings into a match: the theme of each category they wear, their decorations, and the emotes they own. */
  seatExtras(address: string): { skins?: Skins; decorations?: Decorations; emotesOwned?: number[] } {
    const p = this.load(address);
    const worn = this.worn(p);
    const skins = Object.fromEntries(skinCategories.map((c) => [c, itemOf(worn[c])?.theme ?? "base"])) as Skins;
    // The card's background stays out of a match.
    const { card: _card, ...decorations } = this.looks(p);
    const emotesOwned = shopItems
      .filter((i) => i.kind === "emote" && this.owns(p, i.id))
      .map((i) => emoteNumber(i.id))
      .filter((n) => n >= 0);
    return {
      ...(Object.values(skins).some((t) => t !== "base") ? { skins } : {}),
      ...(Object.keys(decorations).length ? { decorations } : {}),
      ...(emotesOwned.length ? { emotesOwned } : {}),
    };
  }

  /** The decorations a player wears, by look: for the card's background. */
  decorations(address: string): Decorations {
    return this.looks(this.load(address));
  }

  /** The look worn in each decoration slot, among what the player owns. */
  private looks(p: PlayerShop): Decorations {
    const worn = this.wornDecorations(p);
    return Object.fromEntries(decorSlots.flatMap((s) => (worn[s] ? [[s, itemOf(worn[s])!.look!]] : []))) as Decorations;
  }

  /** Keeps the premium items read on chain, and gives the looks that come with a pack. */
  private learn(address: string, premium: string[]) {
    const p = this.load(address);
    const before = p.premium.join(",");
    p.premium = [...premium].sort();
    if (p.premium.join(",") !== before) this.save(address, p);
    for (const [pack, looks] of Object.entries(packLooks))
      if (premium.includes(pack)) this.deps.challenges.giveLooks(address, looks);
  }

  /** After a purchase, a new skin is worn at once. */
  private wearNew(address: string, item: ItemDef) {
    const p = this.load(address);
    const skins =
      item.kind === "skin" ? [item] : (item.contents ?? []).map(itemOf).filter((i): i is ItemDef => i?.kind === "skin");
    for (const s of skins) if (s.category && this.owns(p, s.id)) p.wearing[s.category] = s.id;
    if (item.kind === "decor" && item.slot && this.owns(p, item.id)) p.wearing[item.slot] = item.id;
    this.save(address, p);
  }

  private owns(p: PlayerShop, id: string): boolean {
    if (p.owned.includes(id) || p.premium.includes(id)) return true;
    return Object.entries(packSkins).some(([pack, skins]) => skins.includes(id) && p.premium.includes(pack));
  }

  private wearing(address: string): Record<SkinCategory, string> {
    return this.worn(this.load(address));
  }

  /** The decoration worn in each slot, by item id, among what the player owns; "" for none. */
  private wornDecorations(p: PlayerShop): Record<DecorSlot, string> {
    return Object.fromEntries(
      decorSlots.map((s) => {
        const id = p.wearing[s] ?? "";
        const item = itemOf(id);
        return [s, item?.kind === "decor" && item.slot === s && this.owns(p, id) ? id : ""];
      }),
    ) as Record<DecorSlot, string>;
  }

  /** What a player wears, among what they own: a skin the chain no longer lists for them goes back to the base look. */
  private worn(p: PlayerShop): Record<SkinCategory, string> {
    return Object.fromEntries(
      skinCategories.map((c) => {
        const id = p.wearing[c] ?? "";
        return [c, id !== "" && this.owns(p, id) ? id : ""];
      }),
    ) as Record<SkinCategory, string>;
  }

  private build(address: string, catalog: ChainCatalog | null): ShopView {
    const p = this.load(address);
    const now = this.deps.clock();
    const picks = traderPicks(now);
    const trader: TraderView = { picks, deal: picks[0]!, dealOff, endsAt: (Math.floor(now / 86_400) + 1) * 86_400 };
    const onChain = new Map((catalog?.items ?? []).map((i) => [i.id, i]));
    const items: ShopItem[] = shopItems.map((d) => {
      const chain = onChain.get(d.id);
      const base: ShopItem = {
        id: d.id,
        name: d.name,
        kind: d.kind,
        what: d.what,
        owned: d.kind === "set" ? (d.contents ?? []).every((c) => this.owns(p, c)) : this.owns(p, d.id),
        forSale: forSaleNow(d, chain, now),
        ...(d.category ? { category: d.category } : {}),
        ...(d.theme ? { theme: d.theme } : {}),
        ...(d.slot ? { slot: d.slot, look: d.look! } : {}),
        ...(d.until !== undefined ? { until: d.until } : {}),
        ...(d.contents ? { contents: d.contents } : {}),
      };
      if (d.nuggets !== undefined) {
        const price = nuggetPrice(d.id, now);
        return { ...base, nuggets: price, ...(price !== d.nuggets ? { fullNuggets: d.nuggets } : {}) };
      }
      if (d.diamonds !== undefined) return { ...base, diamonds: chain?.diamonds ?? d.diamonds };
      return base;
    });
    const packsOnChain = new Map((catalog?.packs ?? []).map((k) => [k.id, k]));
    const first = diamondPacks[0]!;
    const packs: DiamondPack[] = diamondPacks.map((d) => {
      const k = packsOnChain.get(d.id);
      const diamonds = k?.diamonds ?? d.diamonds;
      const cents = k?.cents ?? d.cents;
      // How many more diamonds per dollar than the smallest pack, in percent, rounded down: never more than it is.
      const bonus = cents > 0 ? Math.floor((diamonds * first.cents * 100) / (cents * first.diamonds)) - 100 : 0;
      return { id: d.id, name: d.name, diamonds, cents, ugnot: k?.ugnot ?? 0, bonus, forSale: !!k?.forSale };
    });
    return {
      items,
      wearing: this.wearing(address),
      decorations: this.wornDecorations(p),
      trader,
      nuggets: this.deps.challenges.view(address).nuggets,
      diamonds: catalog?.diamonds ?? 0,
      packs,
      shopPath: this.deps.shopPath,
      rate: catalog?.rate ?? 0,
      demo: this.deps.demo,
      chain: catalog !== null,
    };
  }

  private load(address: string): PlayerShop {
    const raw = this.deps.store.get(`shop/${this.deps.home?.(address) ?? address}`);
    const p = raw ? (JSON.parse(raw) as Partial<PlayerShop>) : {};
    return { premium: p.premium ?? [], owned: p.owned ?? [], wearing: p.wearing ?? {}, payments: p.payments ?? [] };
  }

  private save(address: string, p: PlayerShop) {
    this.deps.store.set(`shop/${this.deps.home?.(address) ?? address}`, JSON.stringify(p));
  }
}

/**
 * What the shop realm lacks, as calls: the packs of diamonds (AddPack), then
 * the premium items (AddItem), singles before the collections that hold them.
 * `existing` holds the ids of the packs and items it has.
 */
export function catalogueCalls(existing: Set<string>): Array<{ func: string; args: string[] }> {
  const packs = diamondPacks
    .filter((k) => !existing.has(k.id))
    .map((k) => ({ func: "AddPack", args: [k.id, String(k.diamonds), String(k.cents)] }));
  const premium = shopItems.filter((i) => i.diamonds !== undefined && !existing.has(i.id));
  const singles = premium
    .filter((i) => i.kind !== "set")
    .map((i) => ({ func: "AddItem", args: [i.id, String(i.diamonds), ""] }));
  const sets = premium
    .filter((i) => i.kind === "set")
    .map((i) => ({ func: "AddItem", args: [i.id, String(i.diamonds), (i.contents ?? []).join(",")] }));
  return [...packs, ...singles, ...sets];
}

/** Waits for a call to the shop realm; its refusal, such as "you have it already", goes back to the player. */
async function refused(call: Promise<void>): Promise<void> {
  try {
    await call;
  } catch (err) {
    const refusal = messageOf(err).match(/shop: ([^"\n]+)/);
    if (refusal) throw new ShopError(refusal[1]!.trim());
    throw err;
  }
}
