// The shop: skins, emotes, the Lava Forge, Frost Cave
// and Moss collections, the Founder pack, No ads, which removes the ad break
// between matches, and the decorations others see (hats, island props, card
// backgrounds, a victory wiggle), for diamonds; and, for nuggets or diamonds,
// what only its owner hears, sees or says (tap sounds, numbers, phrases) and
// two Moss pieces. The Trader's stall offers four nugget items a day, the
// same for everyone, one of them at 30% off. It changes how the game looks,
// never how it plays.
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
import { DomainError } from "../errors.ts";
import {
  arrayOf,
  type Check,
  isBoolean,
  isNumber,
  isString,
  objectOf,
  optional,
  parseJson,
  recordOf,
} from "../shape.ts";
import { dayOf, secondsPerDay } from "../game/xp.ts";
import { random, type Challenges } from "../progress/challenges.ts";
import { diamondPacks, type ItemDef, packLooks, packSkins, shopItems } from "./items.ts";

export class ShopError extends DomainError {}

const itemOf = (id: string) => shopItems.find((item) => item.id === id);
/** Whether an item is in season at `now`: a seasonal one only until its end. */
const inSeason = (item: ItemDef, now: number) => item.until === undefined || now < item.until;
/** Whether an item is on sale for nuggets at `now`. */
const onSale = (item: ItemDef, now: number) => item.nuggets !== undefined && inSeason(item, now);

// ── The Trader's stall ──

/** The deal of the day takes this much off, in percent. */
export const dealOff = 30;
/** The shelf an item stands on: the stall takes its four items from four different shelves. */
function shelfOf(item: ItemDef): string {
  if (item.slot === "front" || item.slot === "back") return "props";
  if (item.slot !== undefined) return item.slot;
  if (item.kind === "emote") return item.id.startsWith("phrase") ? "phrases" : "moves";
  return item.theme ?? item.kind;
}

/**
 * Whether an item is for sale at `now`: never alone when it only comes in a
 * pack, nor out of season; one with a price in nuggets always; one in
 * diamonds only as the shop realm says.
 */
function forSaleNow(item: ItemDef, chain: ChainCatalog["items"][number] | undefined, now: number): boolean {
  if (item.packOnly || !inSeason(item, now)) return false;
  if (item.nuggets !== undefined) return true;
  return !!chain?.forSale;
}

/** Today's stall at `now`: four nugget items on sale, picked by the UTC day from four shelves; the first is the deal of the day. */
export function traderPicks(now: number): string[] {
  const dayNumber = dayOf(now);
  const draw = random(dayNumber * 2654435761 + 7);
  const items = shopItems.filter((item) => onSale(item, now));
  const shelves = [...new Set(items.map(shelfOf))]
    .map((shelf) => ({ shelf, key: draw() }))
    .sort((left, right) => left.key - right.key)
    .map((entry) => entry.shelf);
  return shelves.slice(0, 4).map((shelf) => {
    const on = items.filter((item) => shelfOf(item) === shelf);
    return on[Math.floor(draw() * on.length)]!.id;
  });
}

/** A price with the deal taken off, rounded to 5 nuggets. */
export const dealPrice = (nuggets: number) => Math.max(5, Math.round((nuggets * (100 - dealOff)) / 500) * 5);

/** What a nugget item costs at `now`: less when it is the deal of the day. */
export function nuggetPrice(id: string, now: number): number {
  const item = itemOf(id);
  if (item?.nuggets === undefined) return 0;
  return traderPicks(now)[0] === id ? dealPrice(item.nuggets) : item.nuggets;
}
/** The number of an emote item in a match (emoteOf in packages/core). */
const emoteNumber = (id: string) => {
  const index = premiumEmotes.findIndex((emote) => emote.id === id);
  return index < 0 ? -1 : emotes.length + index;
};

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
  /** What a new name costs, in diamonds; 0 when new names are not for sale. */
  rename: number;
  packs: Array<{ id: string; diamonds: number; cents: number; ugnot: number; forSale: boolean }>;
  items: Array<{ id: string; diamonds: number; forSale: boolean; owned: boolean; contents: string[] }>;
}

/** The shop realm's CatalogJSON, as ChainCatalog. */
export const isChainCatalog: Check<ChainCatalog> = objectOf({
  rate: isNumber,
  lastPayment: isNumber,
  diamonds: isNumber,
  rename: isNumber,
  packs: arrayOf(objectOf({ id: isString, diamonds: isNumber, cents: isNumber, ugnot: isNumber, forSale: isBoolean })),
  items: arrayOf(
    objectOf({ id: isString, diamonds: isNumber, forSale: isBoolean, owned: isBoolean, contents: arrayOf(isString) }),
  ),
});

interface PlayerShop {
  /** The premium items last read on chain. */
  premium: string[];
  /** Items bought with nuggets. */
  owned: string[];
  /** What is worn in each skin category and each decoration slot. */
  wearing: Partial<Record<SkinCategory | DecorSlot, string>>;
  /**
   * The demo payments: when, the pack of diamonds, the server's id of the
   * payment, and the number sent to the realm; an older payment has a
   * fingerprint instead of a number.
   */
  payments: Array<{ at: number; pack: string; id: string; n?: number; hash?: string }>;
}

/** A player's shop as stored; a field missing in an older save is empty. */
const isStoredShop = objectOf({
  premium: optional(arrayOf(isString)),
  owned: optional(arrayOf(isString)),
  wearing: optional(recordOf(isString)),
  payments: optional(
    arrayOf(objectOf({ at: isNumber, pack: isString, id: isString, n: optional(isNumber), hash: optional(isString) })),
  ),
});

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

/** Matches a player finishes between two ad breaks. */
export const adEvery = 2;

/** Demo payments a player can make in a day. */
export const demoPerDay = 10;

/** The demo payments kept in a player's shop; the table of payments keeps them all (db/kv.ts). */
const paymentsKept = 50;

/** Where the number of the last payment the server gave is kept. */
const lastPaymentKey = "shop/lastPayment";

export class Shop {
  /** Demo purchases waiting for the chain, by home: they count in the day's limit. */
  private readonly demoWaiting = new Map<string, number>();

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
          catalog.items.filter((item) => item.owned && item.contents.length === 0).map((item) => item.id),
        );
      } catch (err) {
        console.warn(`shop: could not read the catalogue (${messageOf(err)})`);
      }
    }
    return this.build(address, catalog);
  }

  /**
   * What a new name costs a player, in diamonds (0: new names are not for
   * sale), and the diamonds they have, read on chain; null while the chain
   * does not answer.
   */
  async renameQuote(address: string): Promise<{ price: number; diamonds: number } | null> {
    const chain = this.deps.chain();
    if (!chain) return null;
    try {
      const catalog = await chain.catalog(address);
      return { price: catalog.rename, diamonds: catalog.diamonds };
    } catch (err) {
      console.warn(`shop: could not read the price of a new name (${messageOf(err)})`);
      return null;
    }
  }

  /** Whether a player owns No ads, read on chain when it answers, else as last read. */
  async noAds(address: string): Promise<boolean> {
    return (await this.view(address)).items.some((item) => item.id === noAdsItem && item.owned);
  }

  /**
   * Gets a pack of diamonds from the demo payment page: the server grants it on
   * chain. The day's limit takes its place before the wait, so purchases sent
   * together cannot all pass; the payment is written after the wait on the
   * player's shop as it is then, so nothing bought meanwhile is lost.
   */
  async demoBuy(address: string, pack: string): Promise<ShopView> {
    if (!this.deps.demo) throw new ShopError("the demo payment page is closed");
    if (!diamondPacks.some((listed) => listed.id === pack)) throw new ShopError("unknown pack");
    const now = this.deps.clock();
    const home = this.homeOf(address);
    const waiting = this.demoWaiting.get(home) ?? 0;
    const today = this.load(address).payments.filter((payment) => payment.at > now - secondsPerDay).length;
    if (today + waiting >= demoPerDay) throw new ShopError(`at most ${demoPerDay} demo purchases a day`);
    const chain = this.deps.chain();
    if (!chain) throw new ShopError("the chain cannot be reached; try again in a minute");
    this.demoWaiting.set(home, waiting + 1);
    try {
      // Each payment gets the next number, above the last one the realm saw and
      // the last one given here, with no wait in between: two purchases at once
      // get two numbers, and are granted in that order.
      const onChain = (await chain.catalog("")).lastPayment;
      const number = Math.max(onChain, Number(this.deps.store.get(lastPaymentKey) ?? 0)) + 1;
      this.deps.store.set(lastPaymentKey, String(number));
      await refused(chain.grantDiamonds(address, pack, number));
      const shop = this.load(address);
      shop.payments.push({ at: now, pack, id: `demo-${randomUUID()}`, n: number });
      shop.payments = shop.payments.slice(-paymentsKept);
      this.save(address, shop);
    } finally {
      const left = (this.demoWaiting.get(home) ?? 1) - 1;
      if (left > 0) this.demoWaiting.set(home, left);
      else this.demoWaiting.delete(home);
    }
    return this.view(address);
  }

  /**
   * Buys an item with the player's diamonds: the server buys it for them on
   * chain. The chain does not know what nuggets bought, so the server refuses
   * an item the player has that way.
   */
  async buyWithDiamonds(address: string, id: string): Promise<ShopView> {
    const item = itemOf(id);
    if (!item || item.diamonds === undefined || item.packOnly) throw new ShopError("unknown premium item");
    if (!inSeason(item, this.deps.clock())) throw new ShopError("this item is no longer on sale");
    if (this.ownsItem(this.load(address), item)) throw new ShopError("you have it already");
    const chain = this.deps.chain();
    if (!chain) throw new ShopError("the chain cannot be reached; try again in a minute");
    await refused(chain.buyFor(address, id));
    const view = await this.view(address);
    this.wearNew(address, item);
    return { ...view, wearing: this.wearing(address), decorations: this.wornDecorations(this.load(address)) };
  }

  /** Buys an item with nuggets, at today's price: less when it is the deal of the day. */
  async buyWithNuggets(address: string, id: string): Promise<ShopView> {
    const item = itemOf(id);
    if (!item || item.nuggets === undefined) throw new ShopError("unknown item");
    const now = this.deps.clock();
    if (!onSale(item, now)) throw new ShopError("this item is no longer on sale");
    const player = this.load(address);
    if (this.owns(player, id)) throw new ShopError("you have it already");
    this.deps.challenges.spendNuggets(address, nuggetPrice(id, now));
    player.owned.push(id);
    this.save(address, player);
    this.wearNew(address, item);
    return this.build(address, null);
  }

  /** Wears an item in its category, or a decoration in its slot; "" goes back to the base look. */
  async wear(address: string, category: string, id: string): Promise<ShopView> {
    const isSlot = (decorSlots as readonly string[]).includes(category);
    if (!isSlot && !(skinCategories as readonly string[]).includes(category)) throw new ShopError("unknown category");
    const player = this.load(address);
    if (id !== "") {
      const item = itemOf(id);
      if (
        isSlot ? item?.kind !== "decor" || item.slot !== category : item?.kind !== "skin" || item.category !== category
      ) {
        throw new ShopError(isSlot ? "this is not a decoration of that slot" : "this is not a skin of that category");
      }
      if (!this.owns(player, id)) throw new ShopError("you do not have it yet");
    }
    player.wearing[category as SkinCategory | DecorSlot] = id;
    this.save(address, player);
    return this.build(address, null);
  }

  /** What a player brings into a match: the theme of each category they wear, their decorations, and the emotes they own. */
  seatExtras(address: string): { skins?: Skins; decorations?: Decorations; emotesOwned?: number[] } {
    const player = this.load(address);
    const worn = this.worn(player);
    const skins = Object.fromEntries(
      skinCategories.map((category) => [category, itemOf(worn[category])?.theme ?? "base"]),
    ) as Skins;
    // The card's background stays out of a match.
    const { card: _card, ...decorations } = this.variants(player);
    const emotesOwned = shopItems
      .filter((item) => item.kind === "emote" && this.owns(player, item.id))
      .map((item) => emoteNumber(item.id))
      .filter((number) => number >= 0);
    return {
      ...(Object.values(skins).some((theme) => theme !== "base") ? { skins } : {}),
      ...(Object.keys(decorations).length ? { decorations } : {}),
      ...(emotesOwned.length ? { emotesOwned } : {}),
    };
  }

  /** The decorations a player wears, by variant: for the card's background. */
  decorations(address: string): Decorations {
    return this.variants(this.load(address));
  }

  /** The variant worn in each decoration slot, among what the player owns. */
  private variants(player: PlayerShop): Decorations {
    const worn = this.wornDecorations(player);
    return Object.fromEntries(
      decorSlots.flatMap((slot) => (worn[slot] ? [[slot, itemOf(worn[slot])!.variant!]] : [])),
    ) as Decorations;
  }

  /** Keeps the premium items read on chain, and gives the looks that come with a pack. */
  private learn(address: string, premium: string[]) {
    const player = this.load(address);
    const before = player.premium.join(",");
    player.premium = [...premium].sort();
    if (player.premium.join(",") !== before) this.save(address, player);
    for (const [pack, looks] of Object.entries(packLooks)) {
      if (premium.includes(pack)) this.deps.challenges.giveLooks(address, looks);
    }
  }

  /** After a purchase, a new skin is worn at once. */
  private wearNew(address: string, item: ItemDef) {
    const player = this.load(address);
    const skins =
      item.kind === "skin"
        ? [item]
        : (item.contents ?? []).map(itemOf).filter((contained): contained is ItemDef => contained?.kind === "skin");
    for (const skin of skins) {
      if (skin.category && this.owns(player, skin.id)) player.wearing[skin.category] = skin.id;
    }
    if (item.kind === "decor" && item.slot && this.owns(player, item.id)) player.wearing[item.slot] = item.id;
    this.save(address, player);
  }

  /** Whether a player has an item: a collection when they have all it gives. */
  private ownsItem(player: PlayerShop, item: ItemDef): boolean {
    return item.kind === "set"
      ? (item.contents ?? []).every((part) => this.owns(player, part))
      : this.owns(player, item.id);
  }

  private owns(player: PlayerShop, id: string): boolean {
    if (player.owned.includes(id) || player.premium.includes(id)) return true;
    return Object.entries(packSkins).some(([pack, skins]) => skins.includes(id) && player.premium.includes(pack));
  }

  private wearing(address: string): Record<SkinCategory, string> {
    return this.worn(this.load(address));
  }

  /** The decoration worn in each slot, by item id, among what the player owns; "" for none. */
  private wornDecorations(player: PlayerShop): Record<DecorSlot, string> {
    return Object.fromEntries(
      decorSlots.map((slot) => {
        const id = player.wearing[slot] ?? "";
        const item = itemOf(id);
        return [slot, item?.kind === "decor" && item.slot === slot && this.owns(player, id) ? id : ""];
      }),
    ) as Record<DecorSlot, string>;
  }

  /** What a player wears, among what they own: a skin the chain no longer lists for them goes back to the base look. */
  private worn(player: PlayerShop): Record<SkinCategory, string> {
    return Object.fromEntries(
      skinCategories.map((category) => {
        const id = player.wearing[category] ?? "";
        return [category, id !== "" && this.owns(player, id) ? id : ""];
      }),
    ) as Record<SkinCategory, string>;
  }

  private build(address: string, catalog: ChainCatalog | null): ShopView {
    const player = this.load(address);
    const now = this.deps.clock();
    const picks = traderPicks(now);
    const trader: TraderView = { picks, deal: picks[0]!, dealOff, endsAt: (Math.floor(now / 86_400) + 1) * 86_400 };
    const onChain = new Map((catalog?.items ?? []).map((item) => [item.id, item]));
    const items: ShopItem[] = shopItems.map((item) => {
      const chain = onChain.get(item.id);
      const base: ShopItem = {
        id: item.id,
        name: item.name,
        kind: item.kind,
        what: item.what,
        owned: this.ownsItem(player, item),
        forSale: forSaleNow(item, chain, now),
        ...(item.category ? { category: item.category } : {}),
        ...(item.theme ? { theme: item.theme } : {}),
        ...(item.slot ? { slot: item.slot, variant: item.variant! } : {}),
        ...(item.until !== undefined ? { until: item.until } : {}),
        ...(item.contents ? { contents: item.contents } : {}),
      };
      const price = item.nuggets !== undefined ? nuggetPrice(item.id, now) : undefined;
      return {
        ...base,
        ...(price !== undefined ? { nuggets: price } : {}),
        ...(price !== undefined && price !== item.nuggets ? { fullNuggets: item.nuggets } : {}),
        ...(item.diamonds !== undefined ? { diamonds: chain?.diamonds ?? item.diamonds } : {}),
      };
    });
    const packsOnChain = new Map((catalog?.packs ?? []).map((pack) => [pack.id, pack]));
    const first = diamondPacks[0]!;
    const packs: DiamondPack[] = diamondPacks.map((pack) => {
      const chainPack = packsOnChain.get(pack.id);
      const diamonds = chainPack?.diamonds ?? pack.diamonds;
      const cents = chainPack?.cents ?? pack.cents;
      // How many more diamonds per dollar than the smallest pack, in percent, rounded down: never more than it is.
      const bonus = cents > 0 ? Math.floor((diamonds * first.cents * 100) / (cents * first.diamonds)) - 100 : 0;
      return {
        id: pack.id,
        name: pack.name,
        diamonds,
        cents,
        ugnot: chainPack?.ugnot ?? 0,
        bonus,
        forSale: !!chainPack?.forSale,
      };
    });
    return {
      items,
      wearing: this.wearing(address),
      decorations: this.wornDecorations(player),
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

  /** A player's latest demo payments, newest first: what a support ticket about a purchase may name. */
  payments(address: string, count: number): Array<{ id: string; pack: string; at: number }> {
    return this.load(address)
      .payments.slice(-count)
      .reverse()
      .map(({ id, pack, at }) => ({ id, pack, at }));
  }

  /** The address under which a player's shop is kept. */
  private homeOf(address: string): string {
    return this.deps.home?.(address) ?? address;
  }

  private load(address: string): PlayerShop {
    const key = `shop/${this.homeOf(address)}`;
    const raw = this.deps.store.get(key);
    const stored = raw ? parseJson(raw, isStoredShop, key) : null;
    return {
      premium: stored?.premium ?? [],
      owned: stored?.owned ?? [],
      wearing: stored?.wearing ?? {},
      payments: stored?.payments ?? [],
    };
  }

  private save(address: string, player: PlayerShop) {
    this.deps.store.set(`shop/${this.homeOf(address)}`, JSON.stringify(player));
  }
}

/**
 * What the shop realm lacks, as calls: the packs of diamonds (AddPack), then
 * the premium items (AddItem), singles before the collections that hold them.
 * `existing` holds the ids of the packs and items it has.
 */
export function catalogueCalls(existing: Set<string>): Array<{ func: string; args: string[] }> {
  const packs = diamondPacks
    .filter((pack) => !existing.has(pack.id))
    .map((pack) => ({ func: "AddPack", args: [pack.id, String(pack.diamonds), String(pack.cents)] }));
  const premium = shopItems.filter((item) => item.diamonds !== undefined && !existing.has(item.id));
  const singles = premium
    .filter((item) => item.kind !== "set")
    .map((item) => ({ func: "AddItem", args: [item.id, String(item.diamonds), ""] }));
  const sets = premium
    .filter((item) => item.kind === "set")
    .map((item) => ({ func: "AddItem", args: [item.id, String(item.diamonds), (item.contents ?? []).join(",")] }));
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
