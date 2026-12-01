// The shop: skins, emotes, the Lava Forge and Frost
// Cave collections, the Founder pack, and No ads, which removes the ad break
// between matches. It changes how the game looks, never how it plays.
//
// Premium items are bought on chain, in the shop realm: a wallet pays with
// Buy, in GNOT; any other player goes through the demo payment page, and the
// server calls Grant with the number it gave the payment (free during the
// test). The
// realm says what each player owns and what a collection costs them. Items
// bought with nuggets, and what each player wears, stay on this server: a
// change of skin costs no transaction. The server keeps the last premium
// items it read for each player, so a match knows their skins and emotes
// without asking the chain.

import { randomUUID } from "node:crypto";
import { emotes, noAdsItem, premiumEmotes, skinCategories, type KeyValueStorage, type ShopItem, type ShopView, type SkinCategory, type Skins } from "@clickerwars/core";
import type { Challenges } from "./challenges.ts";

export class ShopError extends Error {}

/** One item of the catalogue. Premium items carry a price in US cents, the same as on chain; the others a price in nuggets. */
export interface ItemDef {
  id: string;
  name: string;
  kind: ShopItem["kind"];
  category?: SkinCategory;
  theme?: string;
  what: string;
  cents?: number;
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
const skinCents: Record<SkinCategory, number> = { crystal: 149, burst: 99, island: 99, mascot: 99, pickaxe: 99, attacks: 99, buildings: 99, heroes: 99 };
const mossNuggets: Record<SkinCategory, number> = { crystal: 500, burst: 300, island: 600, mascot: 400, pickaxe: 400, attacks: 500, buildings: 700, heroes: 800 };

/** The catalogue. Premium ids and prices must match the shop realm (ensureCatalog adds them on a local chain). */
export const shopItems: readonly ItemDef[] = [
  ...themes.flatMap((t) => [
    ...skinCategories.map((c): ItemDef => ({ id: `${t.id}-${c}`, name: `${t.name} ${categoryNames[c]}`, kind: "skin", category: c, theme: t.id, what: categoryWhat[c], cents: skinCents[c] })),
    { id: `${t.id}-gesture`, name: premiumEmotes.find((e) => e.id === `${t.id}-gesture`)!.name, kind: "emote", theme: t.id, what: "A gesture of your mascot, on your island.", cents: 99 } as ItemDef,
  ]),
  ...themes.map((t): ItemDef => ({
    id: `${t.id}-set`,
    name: `${t.collection} collection`,
    kind: "set",
    theme: t.id,
    what: "Every item of the theme. It costs only what you are missing.",
    cents: 499,
    contents: [...skinCategories.map((c) => `${t.id}-${c}`), `${t.id}-gesture`],
  })),
  { id: "founder", name: "Founder pack", kind: "pack", what: "The title Founder, an animated frame and the Founder crystal. On sale during Season 1 only: from the mainnet launch until 3 months after.", cents: 359, contents: ["founder", "founder-frame", "founder-crystal"] },
  {
    id: noAdsItem,
    name: "No ads",
    kind: "perk",
    what: "No more video ads between matches, on every device you sign in with. It changes nothing in a match.",
    cents: 699,
  },
  { id: "founder-crystal", name: "Founder crystal", kind: "skin", category: "crystal", theme: "founder", what: "Gold and violet, from the Founder pack.", packOnly: true },
  ...["phrase-is-that-all", "phrase-gem-rain", "phrase-too-slow", "gesture-dance", "gesture-laugh"].map((id): ItemDef => ({
    id,
    name: premiumEmotes.find((e) => e.id === id)!.name,
    kind: "emote",
    what: id.startsWith("phrase") ? "A phrase you can say in a match." : "A gesture of your mascot, on your island.",
    cents: 99,
  })),
  ...skinCategories.map((c): ItemDef => ({ id: `moss-${c}`, name: `Moss ${categoryNames[c]}`, kind: "skin", category: c, theme: "moss", what: categoryWhat[c], nuggets: mossNuggets[c] })),
  { id: "gesture-wave", name: "Wave", kind: "emote", what: "A gesture of your mascot, on your island.", nuggets: 300 },
  { id: "gesture-fist", name: "Fist up", kind: "emote", what: "A gesture of your mascot, on your island.", nuggets: 400 },
];

const itemOf = (id: string) => shopItems.find((i) => i.id === id);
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
  /** Grants an item for the payment numbered `payment`, above the realm's last one. */
  grant(address: string, item: string, payment: number): Promise<void>;
}
export interface ChainCatalog {
  rate: number;
  /** The number of the last payment that gave something on chain. */
  lastPayment: number;
  items: Array<{ id: string; cents: number; ugnot: number; forSale: boolean; owned: boolean; contents: string[] }>;
}

interface PlayerShop {
  /** The premium items last read on chain. */
  premium: string[];
  /** Items bought with nuggets. */
  owned: string[];
  wearing: Partial<Record<SkinCategory, string>>;
  /** The demo payments: when, what, the server's id of the payment, and the number sent to the realm. */
  payments: Array<{ at: number; item: string; id: string; n: number }>;
}

export interface ShopDeps {
  store: KeyValueStorage;
  challenges: Challenges;
  /** The shop realm, or null while the chain cannot be reached. */
  chain: () => ShopChain | null;
  shopPath: string;
  /** Test mode: the demo payment page gives premium items for free. */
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
        this.learn(address, catalog.items.filter((i) => i.owned && i.contents.length === 0).map((i) => i.id));
      } catch (err) {
        console.warn(`shop: could not read the catalogue (${err instanceof Error ? err.message : String(err)})`);
      }
    }
    return this.build(address, catalog);
  }

  /** Whether a player owns No ads, read on chain when it answers, else as last read. */
  async noAds(address: string): Promise<boolean> {
    return (await this.view(address)).items.some((i) => i.id === noAdsItem && i.owned);
  }

  /** Gets a premium item from the demo payment page: the server grants it on chain. */
  async demoBuy(address: string, id: string): Promise<ShopView> {
    if (!this.deps.demo) throw new ShopError("the demo payment page is closed");
    const item = itemOf(id);
    if (!item || item.cents === undefined || item.packOnly) throw new ShopError("unknown premium item");
    const p = this.load(address);
    const now = this.deps.clock();
    if (p.payments.filter((x) => x.at > now - 86_400).length >= demoPerDay) throw new ShopError(`at most ${demoPerDay} demo purchases a day`);
    const chain = this.deps.chain();
    if (!chain) throw new ShopError("the chain cannot be reached; try again in a minute");
    const paymentId = `demo-${randomUUID()}`;
    // Each payment gets the next number, above the last one the realm saw and
    // the last one given here, with no wait in between: two purchases at once
    // get two numbers, and are granted in that order.
    const onChain = (await chain.catalog("")).lastPayment;
    const n = Math.max(onChain, Number(this.deps.store.get(lastPaymentKey) ?? 0)) + 1;
    this.deps.store.set(lastPaymentKey, String(n));
    try {
      await chain.grant(address, id, n);
    } catch (err) {
      // The realm's refusal, such as "you have it already", goes back to the player.
      const refusal = (err instanceof Error ? err.message : String(err)).match(/shop: ([^"\n]+)/);
      if (refusal) throw new ShopError(refusal[1]!.trim());
      throw err;
    }
    p.payments.push({ at: now, item: id, id: paymentId, n });
    p.payments = p.payments.slice(-50);
    this.save(address, p);
    const view = await this.view(address);
    this.wearNew(address, item);
    return { ...view, wearing: this.wearing(address) };
  }

  /** Buys an item with nuggets. */
  async buyWithNuggets(address: string, id: string): Promise<ShopView> {
    const item = itemOf(id);
    if (!item || item.nuggets === undefined) throw new ShopError("unknown item");
    const p = this.load(address);
    if (this.owns(p, id)) throw new ShopError("you have it already");
    this.deps.challenges.spendNuggets(address, item.nuggets);
    p.owned.push(id);
    this.save(address, p);
    this.wearNew(address, item);
    return this.build(address, null);
  }

  /** Wears an item in its category; "" goes back to the base look. */
  async wear(address: string, category: string, id: string): Promise<ShopView> {
    if (!(skinCategories as readonly string[]).includes(category)) throw new ShopError("unknown category");
    const p = this.load(address);
    if (id !== "") {
      const item = itemOf(id);
      if (!item || item.kind !== "skin" || item.category !== category) throw new ShopError("this is not a skin of that category");
      if (!this.owns(p, id)) throw new ShopError("you do not have it yet");
    }
    p.wearing[category as SkinCategory] = id;
    this.save(address, p);
    return this.build(address, null);
  }

  /** What a player brings into a match: the theme of each category they wear, and the emotes they own. */
  seatExtras(address: string): { skins?: Skins; emotesOwned?: number[] } {
    const p = this.load(address);
    const worn = this.worn(p);
    const skins = Object.fromEntries(skinCategories.map((c) => [c, itemOf(worn[c])?.theme ?? "base"])) as Skins;
    const emotesOwned = shopItems.filter((i) => i.kind === "emote" && this.owns(p, i.id)).map((i) => emoteNumber(i.id)).filter((n) => n >= 0);
    return {
      ...(Object.values(skins).some((t) => t !== "base") ? { skins } : {}),
      ...(emotesOwned.length ? { emotesOwned } : {}),
    };
  }

  /** Keeps the premium items read on chain, and gives the looks that come with a pack. */
  private learn(address: string, premium: string[]) {
    const p = this.load(address);
    const before = p.premium.join(",");
    p.premium = [...premium].sort();
    if (p.premium.join(",") !== before) this.save(address, p);
    for (const [pack, looks] of Object.entries(packLooks)) if (premium.includes(pack)) this.deps.challenges.giveLooks(address, looks);
  }

  /** After a purchase, a new skin is worn at once. */
  private wearNew(address: string, item: ItemDef) {
    const p = this.load(address);
    const skins = item.kind === "skin" ? [item] : (item.contents ?? []).map(itemOf).filter((i): i is ItemDef => i?.kind === "skin");
    for (const s of skins) if (s.category && this.owns(p, s.id)) p.wearing[s.category] = s.id;
    this.save(address, p);
  }

  private owns(p: PlayerShop, id: string): boolean {
    if (p.owned.includes(id) || p.premium.includes(id)) return true;
    return Object.entries(packSkins).some(([pack, skins]) => skins.includes(id) && p.premium.includes(pack));
  }

  private wearing(address: string): Record<SkinCategory, string> {
    return this.worn(this.load(address));
  }

  /** What a player wears, among what they own: a skin the chain no longer lists for them goes back to the base look. */
  private worn(p: PlayerShop): Record<SkinCategory, string> {
    return Object.fromEntries(skinCategories.map((c) => {
      const id = p.wearing[c] ?? "";
      return [c, id !== "" && this.owns(p, id) ? id : ""];
    })) as Record<SkinCategory, string>;
  }

  private build(address: string, catalog: ChainCatalog | null): ShopView {
    const p = this.load(address);
    const onChain = new Map((catalog?.items ?? []).map((i) => [i.id, i]));
    const items: ShopItem[] = shopItems.map((d) => {
      const chain = onChain.get(d.id);
      const base: ShopItem = {
        id: d.id,
        name: d.name,
        kind: d.kind,
        what: d.what,
        owned: d.kind === "set" ? (d.contents ?? []).every((c) => this.owns(p, c)) : this.owns(p, d.id),
        forSale: d.packOnly ? false : d.nuggets !== undefined || !!chain?.forSale,
        ...(d.category ? { category: d.category } : {}),
        ...(d.theme ? { theme: d.theme } : {}),
        ...(d.contents ? { contents: d.contents } : {}),
      };
      if (d.nuggets !== undefined) return { ...base, nuggets: d.nuggets };
      if (d.cents !== undefined) return { ...base, cents: chain?.cents ?? d.cents, ugnot: chain?.ugnot ?? 0 };
      return base;
    });
    return {
      items,
      wearing: this.wearing(address),
      nuggets: this.deps.challenges.view(address).nuggets,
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

/** The premium items to add to the shop realm, singles before the collections that hold them, as AddItem arguments. */
export function catalogueCalls(existing: Set<string>): Array<[string, string, string]> {
  const premium = shopItems.filter((i) => i.cents !== undefined && !existing.has(i.id));
  const singles = premium.filter((i) => i.kind !== "set").map((i): [string, string, string] => [i.id, String(i.cents), ""]);
  const sets = premium.filter((i) => i.kind === "set").map((i): [string, string, string] => [i.id, String(i.cents), (i.contents ?? []).join(",")]);
  return [...singles, ...sets];
}
