import { beforeEach, describe, expect, test, vi } from "vitest";
import { emoteOf, emotes, type KeyValueStorage } from "@kingofthemine/core";
import { dailyPool, lookDefs } from "../../src/progress/challengeDefs.ts";
import { Challenges, chestNuggets, minNuggets } from "../../src/progress/challenges.ts";
import { diamondPacks, shopItems, winterEnds } from "../../src/shop/items.ts";
import {
  Shop,
  ShopError,
  catalogueCalls,
  dealOff,
  dealPrice,
  demoPerDay,
  nuggetPrice,
  traderPicks,
  type ChainCatalog,
  type ShopChain,
} from "../../src/shop/shop.ts";

let kv = new Map<string, string>();
const store: KeyValueStorage = {
  get: (key) => kv.get(key) ?? null,
  set: (key, value) => void kv.set(key, value),
  remove: (key) => void kv.delete(key),
};
let now = 20_000 * 86_400;

/** The shop realm in memory: the same packs, prices and rules for collections. */
class FakeRealm implements ShopChain {
  owned = new Map<string, Set<string>>();
  balance = new Map<string, number>();
  lastPayment = 0;
  private items = shopItems.filter((item) => item.diamonds !== undefined && !item.packOnly);
  private mine(address: string) {
    let owned = this.owned.get(address);
    if (!owned) {
      owned = new Set();
      this.owned.set(address, owned);
    }
    return owned;
  }
  /** What address pays for an item: a collection costs what is missing, at least 100. */
  private quote(address: string, def: (typeof shopItems)[number]): number {
    if (def.kind !== "set") return def.diamonds!;
    const own = this.mine(address);
    const price = (id: string) => this.items.find((item) => item.id === id)!.diamonds!;
    const full = def.contents!.reduce((sum, part) => sum + price(part), 0);
    const missing = def.contents!.filter((part) => !own.has(part)).reduce((sum, part) => sum + price(part), 0);
    return Math.min(def.diamonds!, Math.max(100, Math.floor((def.diamonds! * missing) / full)));
  }
  private has(address: string, def: (typeof shopItems)[number]) {
    const own = this.mine(address);
    return def.kind === "set" ? def.contents!.every((part) => own.has(part)) : own.has(def.id);
  }
  async catalog(address: string): Promise<ChainCatalog> {
    return {
      rate: 17_000_000,
      lastPayment: this.lastPayment,
      diamonds: this.balance.get(address) ?? 0,
      rename: 400,
      packs: diamondPacks.map((pack) => ({
        id: pack.id,
        diamonds: pack.diamonds,
        cents: pack.cents,
        ugnot: (pack.cents * 17_000_000) / 100,
        forSale: true,
      })),
      items: this.items.map((item) => {
        const owned = this.has(address, item);
        return {
          id: item.id,
          diamonds: owned ? item.diamonds! : this.quote(address, item),
          forSale: true,
          owned,
          contents: item.kind === "set" ? item.contents! : [],
        };
      }),
    };
  }
  async grantDiamonds(address: string, pack: string, payment: number) {
    if (payment <= this.lastPayment) throw new Error("shop: this payment was already used");
    const listed = diamondPacks.find((known) => known.id === pack);
    if (!listed) throw new Error("shop: unknown pack");
    this.lastPayment = payment;
    this.balance.set(address, (this.balance.get(address) ?? 0) + listed.diamonds);
  }
  async buyFor(address: string, item: string) {
    const def = this.items.find((candidate) => candidate.id === item);
    if (!def) throw new Error("shop: unknown item");
    if (this.has(address, def)) throw new Error('VM call panic: "shop: you have it already"');
    const price = this.quote(address, def);
    const have = this.balance.get(address) ?? 0;
    if (have < price) throw new Error(`VM call panic: "shop: it costs ${price} diamonds; you have ${have}"`);
    this.balance.set(address, have - price);
    const own = this.mine(address);
    for (const part of def.kind === "set" ? def.contents! : [item]) own.add(part);
  }
}

let realm = new FakeRealm();
let chainUp = true;
const challenges = () => new Challenges({ store, clock: () => now, levelOf: () => 1, botLevelOf: () => 0 });
const newShop = (demo = true) =>
  new Shop({
    store,
    challenges: challenges(),
    chain: () => (chainUp ? realm : null),
    shopPath: "gno.land/r/x/shop/v1",
    demo,
    clock: () => now,
  });
/** Sets a player's nuggets, as if earned with challenges. */
function setNuggets(address: string, nuggets: number) {
  challenges().view(address); // creates the player's entry
  const key = `challenges/${address}`;
  const known = JSON.parse(kv.get(key) ?? "{}") as { nuggets: number };
  kv.set(key, JSON.stringify({ ...known, nuggets }));
}

beforeEach(() => {
  kv = new Map();
  realm = new FakeRealm();
  chainUp = true;
  now = 20_000 * 86_400;
});

describe("the shop", () => {
  test("without the chain, the nugget items still sell; premium prices wait", async () => {
    chainUp = false;
    const shown = await newShop().view("alice");
    expect(shown.chain).toBe(false);
    expect(shown.items.find((item) => item.id === "moss-burst")).toMatchObject({
      nuggets: nuggetPrice("moss-burst", now),
      diamonds: 100,
      forSale: true,
      owned: false,
    });
    expect(shown.items.find((item) => item.id === "lava-crystal")).toMatchObject({ diamonds: 150, forSale: false });
    expect(shown.items.find((item) => item.id === "moss-crystal")).toMatchObject({ diamonds: 150, forSale: false });
    expect(shown.diamonds).toBe(0);
    expect(shown.packs.every((pack) => !pack.forSale)).toBe(true);
    await expect(newShop().demoBuy("alice", "pouch")).rejects.toThrow("the chain cannot be reached");
    await expect(newShop().buyWithDiamonds("alice", "lava-crystal")).rejects.toThrow("the chain cannot be reached");
  });

  test("buying with nuggets, then wearing and taking off", async () => {
    const shop = newShop();
    const price = nuggetPrice("moss-burst", now);
    setNuggets("alice", price - 1);
    await expect(shop.buyWithNuggets("alice", "moss-burst")).rejects.toThrow(
      `it costs ${price} nuggets; you have ${price - 1}`,
    );
    setNuggets("alice", price + 50);
    const shown = await shop.buyWithNuggets("alice", "moss-burst");
    expect(shown.nuggets).toBe(50);
    expect(shown.wearing.burst).toBe("moss-burst"); // worn at once
    await expect(shop.buyWithNuggets("alice", "moss-burst")).rejects.toThrow("you have it already");
    expect((await shop.wear("alice", "burst", "")).wearing.burst).toBe("");
    await expect(shop.wear("alice", "crystal", "moss-crystal")).rejects.toThrow("you do not have it yet");
    await expect(shop.wear("alice", "crystal", "moss-burst")).rejects.toThrow("this is not a skin of that category");
    await expect(shop.buyWithNuggets("alice", "lava-crystal")).rejects.toThrow(ShopError);
    await expect(shop.buyWithNuggets("alice", "moss-crystal")).rejects.toThrow("unknown item"); // diamonds only
  });

  test("four packs of diamonds, the bigger the more per dollar; the demo page grants them on chain", async () => {
    const shop = newShop();
    expect((await shop.view("alice")).packs).toEqual([
      { id: "pouch", name: "Pouch", diamonds: 400, cents: 390, ugnot: 66_300_000, bonus: 0, forSale: true },
      { id: "sack", name: "Sack", diamonds: 1100, cents: 890, ugnot: 151_300_000, bonus: 20, forSale: true },
      { id: "chest", name: "Chest", diamonds: 2800, cents: 2090, ugnot: 355_300_000, bonus: 30, forSale: true },
      { id: "minecart", name: "Minecart", diamonds: 6000, cents: 4090, ugnot: 695_300_000, bonus: 43, forSale: true },
    ]);
    const shown = await shop.demoBuy("alice", "sack");
    expect(shown.diamonds).toBe(1100);
    expect(realm.lastPayment).toBe(1);
    expect((await shop.demoBuy("alice", "pouch")).diamonds).toBe(1500);
    await expect(shop.demoBuy("alice", "barrel")).rejects.toThrow("unknown pack");
    await expect(newShop(false).demoBuy("alice", "pouch")).rejects.toThrow("the demo payment page is closed");
  });

  test("an item bought with diamonds is worn at once, and a collection costs only what is missing", async () => {
    const shop = newShop();
    realm.balance.set("alice", 2000);
    let shown = await shop.buyWithDiamonds("alice", "lava-crystal");
    expect(shown.items.find((item) => item.id === "lava-crystal")!.owned).toBe(true);
    expect(shown.wearing.crystal).toBe("lava-crystal");
    expect(shown.diamonds).toBe(1850);
    await expect(shop.buyWithDiamonds("alice", "lava-crystal")).rejects.toThrow(new ShopError("you have it already"));
    // 500 × 800 / 950: what is missing of the nine items.
    expect(shown.items.find((item) => item.id === "lava-set")!.diamonds).toBe(421);
    shown = await shop.buyWithDiamonds("alice", "lava-set");
    expect(shown.diamonds).toBe(1850 - 421);
    expect(shown.items.filter((item) => item.theme === "lava").every((item) => item.owned)).toBe(true);
    expect(shown.wearing).toMatchObject({ island: "lava-island", heroes: "lava-heroes", crystal: "lava-crystal" });
    // The server keeps what it read: a match knows the skins and the gesture without the chain.
    chainUp = false;
    const extras = shop.seatExtras("alice");
    expect(extras.skins).toMatchObject({ crystal: "lava", island: "lava", burst: "lava" });
    expect(extras.emotesOwned!.map((emote) => emoteOf(emote)?.gesture)).toEqual(["stomp"]);
    chainUp = true;
    await expect(shop.buyWithDiamonds("bob", "frost-crystal")).rejects.toThrow(
      new ShopError("it costs 150 diamonds; you have 0"),
    );
    await expect(shop.buyWithDiamonds("alice", "nope")).rejects.toThrow("unknown premium item");
    await expect(shop.buyWithDiamonds("alice", "founder-crystal")).rejects.toThrow("unknown premium item");
  });

  test("each demo payment gets the next number, above the chain's last one", async () => {
    const shop = newShop();
    await Promise.all([shop.demoBuy("alice", "pouch"), shop.demoBuy("bob", "pouch")]);
    expect(realm.lastPayment).toBe(2); // two purchases at once, two numbers
    kv.delete("shop/lastPayment"); // the server's data is lost; the chain remembers
    await shop.demoBuy("alice", "pouch");
    expect(realm.lastPayment).toBe(3);
    realm.lastPayment = 9; // another server gave numbers meanwhile
    await shop.demoBuy("alice", "pouch");
    expect(realm.lastPayment).toBe(10);
  });

  test("a skin the chain no longer lists for a player goes back to the base look", async () => {
    const shop = newShop();
    realm.balance.set("alice", 500);
    await shop.buyWithDiamonds("alice", "frost-set");
    expect(shop.seatExtras("alice").skins?.island).toBe("frost");
    realm.owned.delete("alice"); // a new shop realm, or a local chain started again
    const shown = await shop.view("alice");
    expect(shown.items.find((item) => item.id === "frost-island")!.owned).toBe(false);
    expect(shown.wearing.island).toBe("");
    expect(shop.seatExtras("alice")).toEqual({});
  });

  test("the Founder pack gives its title, its frame and its crystal", async () => {
    const shop = newShop();
    realm.balance.set("alice", 400);
    await shop.buyWithDiamonds("alice", "founder");
    const looks = challenges().view("alice").looks;
    expect(looks.filter((look) => look.id.startsWith("founder")).map((look) => [look.id, look.owned])).toEqual([
      ["founder-frame", true],
      ["founder", true],
    ]);
    expect(
      challenges()
        .view("bob")
        .looks.find((look) => look.id === "founder"),
    ).toMatchObject({ owned: false, from: "the Founder pack" });
    const shown = await shop.view("alice");
    expect(shown.items.find((item) => item.id === "founder-crystal")).toMatchObject({ owned: true, forSale: false });
    expect(shown.wearing.crystal).toBe("founder-crystal");
    expect(shop.seatExtras("alice").skins?.crystal).toBe("founder");
  });

  test("No ads is a premium item like the others: bought once, read on chain, nothing in a match", async () => {
    const shop = newShop();
    expect(await shop.noAds("alice")).toBe(false);
    expect((await shop.view("alice")).items.find((item) => item.id === "no-ads")).toMatchObject({
      kind: "perk",
      diamonds: 700,
      owned: false,
      forSale: true,
    });
    realm.balance.set("alice", 1000);
    await shop.buyWithDiamonds("alice", "no-ads");
    expect(await shop.noAds("alice")).toBe(true);
    expect(await shop.noAds("bob")).toBe(false);
    await expect(shop.buyWithDiamonds("alice", "no-ads")).rejects.toThrow(new ShopError("you have it already"));
    expect(shop.seatExtras("alice")).toEqual({});
    // While the chain does not answer, the server keeps what it last read.
    chainUp = false;
    expect(await shop.noAds("alice")).toBe(true);
  });

  test("a player in the base look brings nothing into a match; emotes are counted after the six free ones", async () => {
    const shop = newShop();
    expect(shop.seatExtras("bob")).toEqual({});
    realm.balance.set("bob", 100);
    await shop.buyWithDiamonds("bob", "phrase-gem-rain");
    const emote = shop.seatExtras("bob").emotesOwned![0]!;
    expect(emote).toBeGreaterThanOrEqual(emotes.length);
    expect(emoteOf(emote)).toMatchObject({ text: "Gem rain!" });
  });

  test("a day's demo purchases are limited", async () => {
    const shop = newShop();
    for (let i = 0; i < demoPerDay; i++) await shop.demoBuy("alice", "pouch");
    await expect(shop.demoBuy("alice", "pouch")).rejects.toThrow(`at most ${demoPerDay} demo purchases a day`);
    now += 86_401;
    await shop.demoBuy("alice", "pouch");
  });

  test("a demo purchase waiting for the chain keeps what is bought meanwhile, and takes its place in the day's limit", async () => {
    setNuggets("alice", 1000);
    const shop = newShop();
    for (let i = 0; i < demoPerDay - 1; i++) await shop.demoBuy("alice", "pouch");
    let release: (() => void) | undefined;
    const grant = realm.grantDiamonds.bind(realm);
    realm.grantDiamonds = async (address, pack, payment) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return grant(address, pack, payment);
    };
    const waiting = shop.demoBuy("alice", "sack");
    // The last purchase of the day is waiting: another one sent now is refused.
    await expect(shop.demoBuy("alice", "pouch")).rejects.toThrow(`at most ${demoPerDay} demo purchases a day`);
    await shop.buyWithNuggets("alice", "moss-burst");
    await vi.waitFor(() => expect(release).toBeDefined());
    release!();
    const view = await waiting;
    expect(view.items.find((item) => item.id === "moss-burst")!.owned).toBe(true);
    expect(view.wearing.burst).toBe("moss-burst");
    expect(view.diamonds).toBe((demoPerDay - 1) * 400 + 1100);
  });

  test("a demo purchase the chain refuses gives back its place in the day's limit", async () => {
    const shop = newShop();
    for (let i = 0; i < demoPerDay - 1; i++) await shop.demoBuy("alice", "pouch");
    const grant = realm.grantDiamonds.bind(realm);
    realm.grantDiamonds = async () => {
      throw new Error('VM call panic: "shop: the pack is not for sale"');
    };
    await expect(shop.demoBuy("alice", "pouch")).rejects.toThrow(new ShopError("the pack is not for sale"));
    realm.grantDiamonds = grant;
    await shop.demoBuy("alice", "pouch");
    await expect(shop.demoBuy("alice", "pouch")).rejects.toThrow(`at most ${demoPerDay} demo purchases a day`);
  });

  test("the catalogue for the realm: the packs, then single items before the collections that hold them", () => {
    const calls = catalogueCalls(new Set());
    const at = (id: string) => calls.findIndex((call) => call.args[0] === id);
    expect(calls.slice(0, 4).map((call) => call.func)).toEqual(["AddPack", "AddPack", "AddPack", "AddPack"]);
    expect(calls[1]).toEqual({ func: "AddPack", args: ["sack", "1100", "890"] });
    expect(at("lava-set")).toBeGreaterThan(at("lava-heroes"));
    expect(calls.find((call) => call.args[0] === "lava-set")!.args[2]).toBe(
      "lava-crystal,lava-burst,lava-island,lava-mascot,lava-pickaxe,lava-attacks,lava-buildings,lava-heroes,lava-gesture",
    );
    expect(calls.find((call) => call.args[0] === "founder")).toEqual({ func: "AddItem", args: ["founder", "400", ""] });
    expect(calls.find((call) => call.args[0] === "no-ads")).toEqual({ func: "AddItem", args: ["no-ads", "700", ""] });
    expect(at("moss-set")).toBeGreaterThan(at("moss-heroes"));
    expect(calls.find((call) => call.args[0] === "moss-set")!.args.slice(1)).toEqual([
      "500",
      "moss-crystal,moss-burst,moss-island,moss-mascot,moss-pickaxe,moss-attacks,moss-buildings,moss-heroes",
    ]);
    // An item that nuggets buy too is on chain, for those who pay it in diamonds.
    expect(calls.find((call) => call.args[0] === "tap-pop")).toEqual({ func: "AddItem", args: ["tap-pop", "100", ""] });
    expect(calls.some((call) => call.args[0] === "founder-crystal")).toBe(false);
    expect(catalogueCalls(new Set(calls.map((call) => call.args[0]!)))).toEqual([]);
  });

  test("the catalogue fits the shop realm, which holds 64 items", () => {
    expect(catalogueCalls(new Set()).filter((call) => call.func === "AddItem").length).toBeLessThanOrEqual(64);
  });

  test("what others see costs diamonds only; what only its owner sees or says, nuggets or diamonds", () => {
    const seen = shopItems.filter(
      (item) =>
        (item.kind === "skin" && !["moss-burst", "moss-pickaxe"].includes(item.id)) ||
        ["hat", "front", "back", "card", "victory"].includes(item.slot ?? "") ||
        item.id.startsWith("gesture"),
    );
    for (const item of seen) expect(item.nuggets, item.id).toBeUndefined();
    const both = shopItems.filter((item) => item.nuggets !== undefined).map((item) => item.id);
    expect(both).toEqual([
      "moss-burst",
      "moss-pickaxe",
      "phrase-rematch",
      "phrase-shiny",
      "phrase-hold-my-pickaxe",
      "phrase-not-my-gems",
      "tap-pop",
      "tap-coin",
      "tap-bell",
      "tap-crunch",
      "numbers-comic",
      "numbers-pixel",
      "numbers-gold",
    ]);
    for (const id of both) expect(shopItems.find((item) => item.id === id)!.diamonds, id).toBe(100);
  });

  test("an item with both prices is bought once, with nuggets or with diamonds", async () => {
    const shop = newShop();
    realm.balance.set("alice", 300);
    const shown = await shop.buyWithDiamonds("alice", "tap-pop");
    expect(shown.diamonds).toBe(200);
    expect(shown.decorations.tap).toBe("tap-pop");
    setNuggets("alice", 1000);
    await expect(shop.buyWithNuggets("alice", "tap-pop")).rejects.toThrow("you have it already");
    // Bought with nuggets, the chain does not know it: the server refuses to take diamonds for it.
    setNuggets("bob", 1000);
    realm.balance.set("bob", 300);
    await shop.buyWithNuggets("bob", "tap-coin");
    await expect(shop.buyWithDiamonds("bob", "tap-coin")).rejects.toThrow(new ShopError("you have it already"));
    expect(realm.balance.get("bob")).toBe(300);
  });

  test("an item bought with nuggets before it cost diamonds stays its owner's", async () => {
    kv.set("shop/alice", JSON.stringify({ owned: ["hat-party", "moss-crystal"], wearing: { hat: "hat-party" } }));
    realm.balance.set("alice", 1000);
    const shop = newShop();
    const shown = await shop.view("alice");
    expect(shown.items.find((item) => item.id === "hat-party")!.owned).toBe(true);
    expect(shown.items.find((item) => item.id === "moss-crystal")!.owned).toBe(true);
    expect(shown.decorations.hat).toBe("hat-party");
    expect((await shop.wear("alice", "crystal", "moss-crystal")).wearing.crystal).toBe("moss-crystal");
    await expect(shop.buyWithDiamonds("alice", "hat-party")).rejects.toThrow(new ShopError("you have it already"));
    expect(realm.balance.get("alice")).toBe(1000);
  });
});

describe("the Trader's stall and the decorations", () => {
  test("nothing for nuggets costs less than three full days of challenges, but the deal of the day", () => {
    // The best day: the richest win challenge, the two richest play challenges of two families, and the chest.
    const richest = (group: "win" | "play") =>
      dailyPool.filter((challenge) => challenge.group === group).sort((left, right) => right.nuggets - left.nuggets);
    const play = richest("play");
    const second = play.find((challenge) => challenge.family !== play[0]!.family)!;
    expect(3 * (richest("win")[0]!.nuggets + play[0]!.nuggets + second.nuggets + chestNuggets)).toBeLessThanOrEqual(
      minNuggets,
    );
    for (const item of shopItems) {
      if (item.nuggets !== undefined) expect(item.nuggets, item.id).toBeGreaterThanOrEqual(minNuggets);
    }
    for (const look of lookDefs) {
      if (look.price > 0) expect(look.price, look.id).toBeGreaterThanOrEqual(minNuggets);
    }
    expect(dealPrice(minNuggets)).toBeLessThan(minNuggets);
  });

  test("four items a day, the same for everyone, from four shelves; a new stall at midnight UTC", async () => {
    const shop = newShop();
    const alice = await shop.view("alice");
    const bob = await shop.view("bob");
    expect(alice.trader.picks).toHaveLength(4);
    expect(new Set(alice.trader.picks).size).toBe(4);
    expect(bob.trader).toEqual(alice.trader);
    expect(alice.trader.deal).toBe(alice.trader.picks[0]);
    expect(alice.trader.endsAt).toBe(now + 86_400);
    // Every pick is a nugget item on sale; two props never share the stall.
    const defs = alice.trader.picks.map((id) => shopItems.find((item) => item.id === id)!);
    expect(defs.every((challenge) => challenge.nuggets !== undefined)).toBe(true);
    expect(
      defs.filter((challenge) => challenge.slot === "front" || challenge.slot === "back").length,
    ).toBeLessThanOrEqual(1);
    // Within the day the stall holds; the next day it changes (over a week, at least once).
    expect(traderPicks(now + 86_399)).toEqual(alice.trader.picks);
    const week = Array.from({ length: 7 }, (_, dayIndex) => traderPicks(now + (dayIndex + 1) * 86_400).join());
    expect(week.some((picks) => picks !== alice.trader.picks.join())).toBe(true);
  });

  test("the deal of the day costs 30% less, today only", async () => {
    const shop = newShop();
    const { deal } = (await shop.view("alice")).trader;
    const full = shopItems.find((item) => item.id === deal)!.nuggets!;
    const shown = await shop.view("alice");
    expect(dealOff).toBe(30);
    expect(shown.items.find((item) => item.id === deal)).toMatchObject({ nuggets: dealPrice(full), fullNuggets: full });
    expect(dealPrice(120)).toBe(85);
    expect(dealPrice(250)).toBe(175);
    // Another item keeps its price, without a full price beside it.
    const other = shown.items.find((item) => item.nuggets !== undefined && item.id !== deal)!;
    expect(other.fullNuggets).toBeUndefined();
    setNuggets("alice", 1000);
    const after = await shop.buyWithNuggets("alice", deal);
    expect(after.nuggets).toBe(1000 - dealPrice(full));
    // The next day, the same item is back at its full price.
    now += 86_400;
    if (traderPicks(now)[0] !== deal) {
      expect((await shop.view("bob")).items.find((item) => item.id === deal)!.nuggets).toBe(full);
    }
  });

  test("a decoration is worn when bought, one per slot, and brought into a match without the card", async () => {
    // A day whose deal is not the tap, so its price is the full one.
    while (traderPicks(now)[0] === "tap-coin") now += 86_400;
    const shop = newShop();
    setNuggets("alice", 2000);
    realm.balance.set("alice", 1000);
    await shop.buyWithDiamonds("alice", "hat-party");
    const bought = await shop.buyWithNuggets("alice", "tap-coin");
    expect(bought.nuggets).toBe(2000 - shopItems.find((item) => item.id === "tap-coin")!.nuggets!);
    const shown = await shop.buyWithDiamonds("alice", "card-stars");
    expect(shown.diamonds).toBe(800);
    expect(shown.decorations).toMatchObject({
      hat: "hat-party",
      tap: "tap-coin",
      card: "card-stars",
      front: "",
      back: "",
    });
    expect(shop.seatExtras("alice").decorations).toEqual({ hat: "party", tap: "coin" });
    expect(shop.decorations("alice")).toMatchObject({ card: "stars" });
    // A new hat takes the place of the old one.
    await shop.buyWithDiamonds("alice", "hat-helmet");
    expect(shop.seatExtras("alice").decorations?.hat).toBe("helmet");
    await shop.wear("alice", "hat", "hat-party");
    expect(shop.seatExtras("alice").decorations?.hat).toBe("party");
    // Taking it off; wearing what one lacks, or in the wrong slot, is refused.
    await shop.wear("alice", "hat", "");
    expect(shop.seatExtras("alice").decorations?.hat).toBeUndefined();
    await expect(shop.wear("alice", "hat", "hat-crown")).rejects.toThrow("you do not have it yet");
    await expect(shop.wear("alice", "front", "hat-party")).rejects.toThrow("not a decoration of that slot");
    await expect(shop.wear("alice", "crystal", "hat-party")).rejects.toThrow("not a skin of that category");
  });

  test("a phrase bought with nuggets can be said in a match", async () => {
    while (traderPicks(now)[0] === "phrase-rematch") now += 86_400;
    const shop = newShop();
    setNuggets("alice", 300);
    await shop.buyWithNuggets("alice", "phrase-rematch");
    const owned = shop.seatExtras("alice").emotesOwned ?? [];
    expect(owned.map((emote) => emoteOf(emote)?.text)).toEqual(["Rematch?"]);
    expect(owned[0]).toBeGreaterThanOrEqual(emotes.length);
  });

  test("a Winter item leaves the shop with its season, and who has it keeps it", async () => {
    now = winterEnds - 3600;
    const shop = newShop();
    realm.balance.set("alice", 1000);
    await shop.buyWithDiamonds("alice", "hat-winter");
    expect((await shop.view("alice")).items.find((item) => item.id === "prop-snowman")).toMatchObject({
      forSale: true,
      until: winterEnds,
    });
    now = winterEnds;
    const shown = await shop.view("alice");
    expect(shown.items.find((item) => item.id === "prop-snowman")!.forSale).toBe(false);
    expect(shown.items.find((item) => item.id === "hat-winter")).toMatchObject({ owned: true, forSale: false });
    expect(shown.trader.picks).not.toContain("prop-snowman");
    expect(shop.seatExtras("alice").decorations?.hat).toBe("winter");
    await expect(shop.buyWithDiamonds("alice", "prop-snowman")).rejects.toThrow("no longer on sale");
  });
});
