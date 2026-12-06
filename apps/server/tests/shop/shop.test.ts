import { beforeEach, describe, expect, test } from "vitest";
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
  traderPicks,
  type ChainCatalog,
  type ShopChain,
} from "../../src/shop/shop.ts";
import { Stat, NumStats } from "../../src/game/match.ts";

let kv = new Map<string, string>();
const store: KeyValueStorage = {
  get: (k) => kv.get(k) ?? null,
  set: (k, v) => void kv.set(k, v),
  remove: (k) => void kv.delete(k),
};
let now = 20_000 * 86_400;

/** The shop realm in memory: the same packs, prices and rules for collections. */
class FakeRealm implements ShopChain {
  owned = new Map<string, Set<string>>();
  balance = new Map<string, number>();
  lastPayment = 0;
  private items = shopItems.filter((i) => i.diamonds !== undefined && !i.packOnly);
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
    const price = (id: string) => this.items.find((i) => i.id === id)!.diamonds!;
    const full = def.contents!.reduce((n, c) => n + price(c), 0);
    const missing = def.contents!.filter((c) => !own.has(c)).reduce((n, c) => n + price(c), 0);
    return Math.min(def.diamonds!, Math.max(100, Math.floor((def.diamonds! * missing) / full)));
  }
  private has(address: string, def: (typeof shopItems)[number]) {
    const own = this.mine(address);
    return def.kind === "set" ? def.contents!.every((c) => own.has(c)) : own.has(def.id);
  }
  async catalog(address: string): Promise<ChainCatalog> {
    return {
      rate: 17_000_000,
      lastPayment: this.lastPayment,
      diamonds: this.balance.get(address) ?? 0,
      packs: diamondPacks.map((k) => ({
        id: k.id,
        diamonds: k.diamonds,
        cents: k.cents,
        ugnot: (k.cents * 17_000_000) / 100,
        forSale: true,
      })),
      items: this.items.map((i) => {
        const owned = this.has(address, i);
        return {
          id: i.id,
          diamonds: owned ? i.diamonds! : this.quote(address, i),
          forSale: true,
          owned,
          contents: i.kind === "set" ? i.contents! : [],
        };
      }),
    };
  }
  async grantDiamonds(address: string, pack: string, payment: number) {
    if (payment <= this.lastPayment) throw new Error("shop: this payment was already used");
    const k = diamondPacks.find((p) => p.id === pack);
    if (!k) throw new Error("shop: unknown pack");
    this.lastPayment = payment;
    this.balance.set(address, (this.balance.get(address) ?? 0) + k.diamonds);
  }
  async buyFor(address: string, item: string) {
    const def = this.items.find((i) => i.id === item);
    if (!def) throw new Error("shop: unknown item");
    if (this.has(address, def)) throw new Error('VM call panic: "shop: you have it already"');
    const price = this.quote(address, def);
    const have = this.balance.get(address) ?? 0;
    if (have < price) throw new Error(`VM call panic: "shop: it costs ${price} diamonds; you have ${have}"`);
    this.balance.set(address, have - price);
    const own = this.mine(address);
    for (const c of def.kind === "set" ? def.contents! : [item]) own.add(c);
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
/** Gives alice nuggets the way the game does: a match that earns the bronze and silver medals of Bouncer, Raider and Troll Slayer. */
function earnNuggets() {
  const tally = new Array<number>(NumStats).fill(0);
  tally[Stat.Chased] = 250;
  tally[Stat.Stolen] = 10_000_000;
  challenges().count("alice", 1, 20_000, {
    won: false,
    finished: true,
    race: 0,
    format: 0,
    length: 0,
    beatHardBot: false,
    buildings: [1, 0, 0, 0, 0],
    tally,
    trolls: 10,
  });
}

/** Sets a player's nuggets, as if earned with challenges. */
function setNuggets(address: string, nuggets: number) {
  challenges().view(address); // creates the player's entry
  const key = `challenges/${address}`;
  const p = JSON.parse(kv.get(key) ?? "{}") as { nuggets: number };
  kv.set(key, JSON.stringify({ ...p, nuggets }));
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
    const v = await newShop().view("alice");
    expect(v.chain).toBe(false);
    expect(v.items.find((i) => i.id === "moss-crystal")).toMatchObject({ nuggets: 500, forSale: true, owned: false });
    expect(v.items.find((i) => i.id === "lava-crystal")).toMatchObject({ diamonds: 150, forSale: false });
    expect(v.diamonds).toBe(0);
    expect(v.packs.every((k) => !k.forSale)).toBe(true);
    await expect(newShop().demoBuy("alice", "pouch")).rejects.toThrow("the chain cannot be reached");
    await expect(newShop().buyWithDiamonds("alice", "lava-crystal")).rejects.toThrow("the chain cannot be reached");
  });

  test("buying with nuggets, then wearing and taking off", async () => {
    earnNuggets();
    const shop = newShop();
    const before = (await shop.view("alice")).nuggets;
    await expect(shop.buyWithNuggets("alice", "moss-island")).rejects.toThrow(
      `it costs 600 nuggets; you have ${before}`,
    );
    const v = await shop.buyWithNuggets("alice", "moss-burst");
    expect(v.nuggets).toBe(before - 300);
    expect(v.wearing.burst).toBe("moss-burst"); // worn at once
    await expect(shop.buyWithNuggets("alice", "moss-burst")).rejects.toThrow("you have it already");
    expect((await shop.wear("alice", "burst", "")).wearing.burst).toBe("");
    await expect(shop.wear("alice", "crystal", "moss-crystal")).rejects.toThrow("you do not have it yet");
    await expect(shop.wear("alice", "crystal", "moss-burst")).rejects.toThrow("this is not a skin of that category");
    await expect(shop.buyWithNuggets("alice", "lava-crystal")).rejects.toThrow(ShopError);
  });

  test("four packs of diamonds, the bigger the more per dollar; the demo page grants them on chain", async () => {
    const shop = newShop();
    expect((await shop.view("alice")).packs).toEqual([
      { id: "pouch", name: "Pouch", diamonds: 400, cents: 390, ugnot: 66_300_000, bonus: 0, forSale: true },
      { id: "sack", name: "Sack", diamonds: 1100, cents: 890, ugnot: 151_300_000, bonus: 20, forSale: true },
      { id: "chest", name: "Chest", diamonds: 2800, cents: 2090, ugnot: 355_300_000, bonus: 30, forSale: true },
      { id: "minecart", name: "Minecart", diamonds: 6000, cents: 4090, ugnot: 695_300_000, bonus: 43, forSale: true },
    ]);
    const v = await shop.demoBuy("alice", "sack");
    expect(v.diamonds).toBe(1100);
    expect(realm.lastPayment).toBe(1);
    expect((await shop.demoBuy("alice", "pouch")).diamonds).toBe(1500);
    await expect(shop.demoBuy("alice", "barrel")).rejects.toThrow("unknown pack");
    await expect(newShop(false).demoBuy("alice", "pouch")).rejects.toThrow("the demo payment page is closed");
  });

  test("an item bought with diamonds is worn at once, and a collection costs only what is missing", async () => {
    const shop = newShop();
    realm.balance.set("alice", 2000);
    let v = await shop.buyWithDiamonds("alice", "lava-crystal");
    expect(v.items.find((i) => i.id === "lava-crystal")!.owned).toBe(true);
    expect(v.wearing.crystal).toBe("lava-crystal");
    expect(v.diamonds).toBe(1850);
    await expect(shop.buyWithDiamonds("alice", "lava-crystal")).rejects.toThrow(new ShopError("you have it already"));
    // 500 × 800 / 950: what is missing of the nine items.
    expect(v.items.find((i) => i.id === "lava-set")!.diamonds).toBe(421);
    v = await shop.buyWithDiamonds("alice", "lava-set");
    expect(v.diamonds).toBe(1850 - 421);
    expect(v.items.filter((i) => i.theme === "lava").every((i) => i.owned)).toBe(true);
    expect(v.wearing).toMatchObject({ island: "lava-island", heroes: "lava-heroes", crystal: "lava-crystal" });
    // The server keeps what it read: a match knows the skins and the gesture without the chain.
    chainUp = false;
    const extras = shop.seatExtras("alice");
    expect(extras.skins).toMatchObject({ crystal: "lava", island: "lava", burst: "lava" });
    expect(extras.emotesOwned!.map((n) => emoteOf(n)?.gesture)).toEqual(["stomp"]);
    chainUp = true;
    await expect(shop.buyWithDiamonds("bob", "frost-crystal")).rejects.toThrow(
      new ShopError("it costs 150 diamonds; you have 0"),
    );
    await expect(shop.buyWithDiamonds("alice", "moss-crystal")).rejects.toThrow("unknown premium item");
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
    const v = await shop.view("alice");
    expect(v.items.find((i) => i.id === "frost-island")!.owned).toBe(false);
    expect(v.wearing.island).toBe("");
    expect(shop.seatExtras("alice")).toEqual({});
  });

  test("the Founder pack gives its title, its frame and its crystal", async () => {
    const shop = newShop();
    realm.balance.set("alice", 400);
    await shop.buyWithDiamonds("alice", "founder");
    const looks = challenges().view("alice").looks;
    expect(looks.filter((l) => l.id.startsWith("founder")).map((l) => [l.id, l.owned])).toEqual([
      ["founder-frame", true],
      ["founder", true],
    ]);
    expect(
      challenges()
        .view("bob")
        .looks.find((l) => l.id === "founder"),
    ).toMatchObject({ owned: false, from: "the Founder pack" });
    const v = await shop.view("alice");
    expect(v.items.find((i) => i.id === "founder-crystal")).toMatchObject({ owned: true, forSale: false });
    expect(v.wearing.crystal).toBe("founder-crystal");
    expect(shop.seatExtras("alice").skins?.crystal).toBe("founder");
  });

  test("No ads is a premium item like the others: bought once, read on chain, nothing in a match", async () => {
    const shop = newShop();
    expect(await shop.noAds("alice")).toBe(false);
    expect((await shop.view("alice")).items.find((i) => i.id === "no-ads")).toMatchObject({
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
    const n = shop.seatExtras("bob").emotesOwned![0]!;
    expect(n).toBeGreaterThanOrEqual(emotes.length);
    expect(emoteOf(n)).toMatchObject({ text: "Gem rain!" });
  });

  test("a day's demo purchases are limited", async () => {
    const shop = newShop();
    for (let i = 0; i < demoPerDay; i++) await shop.demoBuy("alice", "pouch");
    await expect(shop.demoBuy("alice", "pouch")).rejects.toThrow(`at most ${demoPerDay} demo purchases a day`);
    now += 86_401;
    await shop.demoBuy("alice", "pouch");
  });

  test("the catalogue for the realm: the packs, then single items before the collections that hold them", () => {
    const calls = catalogueCalls(new Set());
    const at = (id: string) => calls.findIndex((c) => c.args[0] === id);
    expect(calls.slice(0, 4).map((c) => c.func)).toEqual(["AddPack", "AddPack", "AddPack", "AddPack"]);
    expect(calls[1]).toEqual({ func: "AddPack", args: ["sack", "1100", "890"] });
    expect(at("lava-set")).toBeGreaterThan(at("lava-heroes"));
    expect(calls.find((c) => c.args[0] === "lava-set")!.args[2]).toBe(
      "lava-crystal,lava-burst,lava-island,lava-mascot,lava-pickaxe,lava-attacks,lava-buildings,lava-heroes,lava-gesture",
    );
    expect(calls.find((c) => c.args[0] === "founder")).toEqual({ func: "AddItem", args: ["founder", "400", ""] });
    expect(calls.find((c) => c.args[0] === "no-ads")).toEqual({ func: "AddItem", args: ["no-ads", "700", ""] });
    expect(calls.some((c) => c.args[0]!.startsWith("moss") || c.args[0] === "founder-crystal")).toBe(false);
    expect(catalogueCalls(new Set(calls.map((c) => c.args[0]!)))).toEqual([]);
  });
});

describe("the Trader's stall and the decorations", () => {
  test("nothing for nuggets costs less than two full days of challenges, but the deal of the day", () => {
    // The best day: the richest win challenge, the two richest play challenges of two families, and the chest.
    const richest = (group: "win" | "play") =>
      dailyPool.filter((d) => d.group === group).sort((a, b) => b.nuggets - a.nuggets);
    const play = richest("play");
    const second = play.find((d) => d.family !== play[0]!.family)!;
    expect(2 * (richest("win")[0]!.nuggets + play[0]!.nuggets + second.nuggets + chestNuggets)).toBeLessThanOrEqual(
      minNuggets,
    );
    for (const i of shopItems) if (i.nuggets !== undefined) expect(i.nuggets, i.id).toBeGreaterThanOrEqual(minNuggets);
    for (const l of lookDefs) if (l.price > 0) expect(l.price, l.id).toBeGreaterThanOrEqual(minNuggets);
    expect(dealPrice(minNuggets)).toBeLessThan(minNuggets);
  });

  test("four items a day, the same for everyone, from four shelves; a new stall at midnight UTC", async () => {
    const shop = newShop();
    const a = await shop.view("alice");
    const b = await shop.view("bob");
    expect(a.trader.picks).toHaveLength(4);
    expect(new Set(a.trader.picks).size).toBe(4);
    expect(b.trader).toEqual(a.trader);
    expect(a.trader.deal).toBe(a.trader.picks[0]);
    expect(a.trader.endsAt).toBe(now + 86_400);
    // Every pick is a nugget item on sale; two props never share the stall.
    const defs = a.trader.picks.map((id) => shopItems.find((i) => i.id === id)!);
    expect(defs.every((d) => d.nuggets !== undefined)).toBe(true);
    expect(defs.filter((d) => d.slot === "front" || d.slot === "back").length).toBeLessThanOrEqual(1);
    // Within the day the stall holds; the next day it changes (over a week, at least once).
    expect(traderPicks(now + 86_399)).toEqual(a.trader.picks);
    const week = Array.from({ length: 7 }, (_, d) => traderPicks(now + (d + 1) * 86_400).join());
    expect(week.some((w) => w !== a.trader.picks.join())).toBe(true);
  });

  test("the deal of the day costs 30% less, today only", async () => {
    const shop = newShop();
    const { deal } = (await shop.view("alice")).trader;
    const full = shopItems.find((i) => i.id === deal)!.nuggets!;
    const v = await shop.view("alice");
    expect(dealOff).toBe(30);
    expect(v.items.find((i) => i.id === deal)).toMatchObject({ nuggets: dealPrice(full), fullNuggets: full });
    expect(dealPrice(120)).toBe(85);
    expect(dealPrice(250)).toBe(175);
    // Another item keeps its price, without a full price beside it.
    const other = v.items.find((i) => i.nuggets !== undefined && i.id !== deal)!;
    expect(other.fullNuggets).toBeUndefined();
    setNuggets("alice", 1000);
    const after = await shop.buyWithNuggets("alice", deal);
    expect(after.nuggets).toBe(1000 - dealPrice(full));
    // The next day, the same item is back at its full price.
    now += 86_400;
    if (traderPicks(now)[0] !== deal)
      expect((await shop.view("bob")).items.find((i) => i.id === deal)!.nuggets).toBe(full);
  });

  test("a decoration is worn when bought, one per slot, and brought into a match without the card", async () => {
    // A day whose deal is none of these items, so the prices are the full ones.
    while (["hat-party", "hat-helmet", "tap-coin", "card-stars"].includes(traderPicks(now)[0]!)) now += 86_400;
    const shop = newShop();
    setNuggets("alice", 2000);
    await shop.buyWithNuggets("alice", "hat-party");
    await shop.buyWithNuggets("alice", "tap-coin");
    const v = await shop.buyWithNuggets("alice", "card-stars");
    const full = (id: string) => shopItems.find((i) => i.id === id)!.nuggets!;
    expect(v.nuggets).toBe(2000 - full("hat-party") - full("tap-coin") - full("card-stars"));
    expect(v.decorations).toMatchObject({ hat: "hat-party", tap: "tap-coin", card: "card-stars", front: "", back: "" });
    expect(shop.seatExtras("alice").decorations).toEqual({ hat: "party", tap: "coin" });
    expect(shop.decorations("alice")).toMatchObject({ card: "stars" });
    // A new hat takes the place of the old one.
    await shop.buyWithNuggets("alice", "hat-helmet");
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
    expect(owned.map((n) => emoteOf(n)?.text)).toEqual(["Rematch?"]);
    expect(owned[0]).toBeGreaterThanOrEqual(emotes.length);
  });

  test("a Winter item leaves the shop with its season, and who has it keeps it", async () => {
    now = winterEnds - 3600;
    while (["hat-winter", "prop-snowman"].includes(traderPicks(now)[0]!)) now -= 86_400;
    const shop = newShop();
    setNuggets("alice", 1000);
    await shop.buyWithNuggets("alice", "hat-winter");
    expect((await shop.view("alice")).items.find((i) => i.id === "prop-snowman")).toMatchObject({
      forSale: true,
      until: winterEnds,
    });
    now = winterEnds;
    const v = await shop.view("alice");
    expect(v.items.find((i) => i.id === "prop-snowman")!.forSale).toBe(false);
    expect(v.items.find((i) => i.id === "hat-winter")).toMatchObject({ owned: true, forSale: false });
    expect(v.trader.picks).not.toContain("prop-snowman");
    expect(shop.seatExtras("alice").decorations?.hat).toBe("winter");
    await expect(shop.buyWithNuggets("alice", "prop-snowman")).rejects.toThrow("no longer on sale");
  });
});
