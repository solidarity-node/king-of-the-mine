import { beforeEach, describe, expect, test } from "vitest";
import { emoteOf, emotes, type KeyValueStorage } from "@clickerwars/core";
import { Challenges } from "./challenges.ts";
import { Shop, ShopError, catalogueCalls, dealOff, dealPrice, demoPerDay, shopItems, traderPicks, winterEnds, type ChainCatalog, type ShopChain } from "./shop.ts";
import { Stat, numStats } from "./game/match.ts";

let kv = new Map<string, string>();
const store: KeyValueStorage = { get: (k) => kv.get(k) ?? null, set: (k, v) => void kv.set(k, v), remove: (k) => void kv.delete(k) };
let now = 20_000 * 86_400;

/** The shop realm in memory: the same prices and the same rules for collections. */
class FakeRealm implements ShopChain {
  owned = new Map<string, Set<string>>();
  lastPayment = 0;
  up = true;
  private items = shopItems.filter((i) => i.cents !== undefined && !i.packOnly);
  private mine(address: string) {
    let s = this.owned.get(address);
    if (!s) this.owned.set(address, (s = new Set()));
    return s;
  }
  async catalog(address: string): Promise<ChainCatalog> {
    if (!this.up) throw new Error("node answered 502");
    const own = this.mine(address);
    return {
      rate: 17_000_000,
      lastPayment: this.lastPayment,
      items: this.items.map((i) => {
        const contents = i.kind === "set" ? (i.contents ?? []) : [];
        const owned = contents.length ? contents.every((c) => own.has(c)) : own.has(i.id);
        return { id: i.id, cents: i.cents!, ugnot: (i.cents! * 17_000_000) / 100, forSale: true, owned, contents };
      }),
    };
  }
  async grant(address: string, item: string, payment: number) {
    if (payment <= this.lastPayment) throw new Error("shop: this payment was already used");
    const def = this.items.find((i) => i.id === item);
    if (!def) throw new Error("shop: unknown item");
    const own = this.mine(address);
    const give = def.kind === "set" ? def.contents!.filter((c) => !own.has(c)) : own.has(item) ? [] : [item];
    if (give.length === 0) throw new Error('VM call panic: "shop: you have it already"');
    this.lastPayment = payment;
    give.forEach((g) => own.add(g));
  }
}

let realm = new FakeRealm();
let chainUp = true;
const challenges = () => new Challenges({ store, clock: () => now, levelOf: () => 1, botLevelOf: () => 0 });
const newShop = (demo = true) =>
  new Shop({ store, challenges: challenges(), chain: () => (chainUp ? realm : null), shopPath: "gno.land/r/x/shop/v1", demo, clock: () => now });
/** Gives alice nuggets the way the game does: a match that earns the bronze and silver medals of Bouncer, Raider and Troll Slayer. */
function earnNuggets() {
  const tally = Array.from({ length: numStats }, (_, i) => (i === Stat.Chased ? 250 : i === Stat.Stolen ? 10_000_000 : 0));
  challenges().count("alice", 1, 20_000, { won: false, finished: true, race: 0, format: 0, length: 0, beatHardBot: false, buildings: [1, 0, 0, 0, 0], tally, trolls: 10 });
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
    expect(v.items.find((i) => i.id === "lava-crystal")).toMatchObject({ cents: 149, forSale: false });
    await expect(newShop().demoBuy("alice", "lava-crystal")).rejects.toThrow("the chain cannot be reached");
  });

  test("buying with nuggets, then wearing and taking off", async () => {
    earnNuggets();
    const shop = newShop();
    const before = (await shop.view("alice")).nuggets;
    await expect(shop.buyWithNuggets("alice", "moss-island")).rejects.toThrow(`it costs 600 nuggets; you have ${before}`);
    const v = await shop.buyWithNuggets("alice", "moss-burst");
    expect(v.nuggets).toBe(before - 300);
    expect(v.wearing.burst).toBe("moss-burst"); // worn at once
    await expect(shop.buyWithNuggets("alice", "moss-burst")).rejects.toThrow("you have it already");
    expect((await shop.wear("alice", "burst", "")).wearing.burst).toBe("");
    await expect(shop.wear("alice", "crystal", "moss-crystal")).rejects.toThrow("you do not have it yet");
    await expect(shop.wear("alice", "crystal", "moss-burst")).rejects.toThrow("this is not a skin of that category");
    await expect(shop.buyWithNuggets("alice", "lava-crystal")).rejects.toThrow(ShopError);
  });

  test("the demo page grants on chain, once per payment, and a collection gives what is missing", async () => {
    const shop = newShop();
    let v = await shop.demoBuy("alice", "lava-crystal");
    expect(v.items.find((i) => i.id === "lava-crystal")!.owned).toBe(true);
    expect(v.wearing.crystal).toBe("lava-crystal");
    expect(realm.lastPayment).toBe(1);
    await expect(shop.demoBuy("alice", "lava-crystal")).rejects.toThrow("you have it already");
    v = await shop.demoBuy("alice", "lava-set");
    expect(v.items.filter((i) => i.theme === "lava").every((i) => i.owned)).toBe(true);
    expect(v.wearing).toMatchObject({ island: "lava-island", heroes: "lava-heroes", crystal: "lava-crystal" });
    // The server keeps what it read: a match knows the skins and the gesture without the chain.
    chainUp = false;
    const extras = shop.seatExtras("alice");
    expect(extras.skins).toMatchObject({ crystal: "lava", island: "lava", burst: "lava" });
    expect(extras.emotesOwned!.map((n) => emoteOf(n)?.gesture)).toEqual(["stomp"]);
    await expect(newShop(false).demoBuy("alice", "frost-crystal")).rejects.toThrow("the demo payment page is closed");
    await expect(shop.demoBuy("alice", "moss-crystal")).rejects.toThrow("unknown premium item");
    await expect(shop.demoBuy("alice", "founder-crystal")).rejects.toThrow("unknown premium item");
  });

  test("each demo payment gets the next number, above the chain's last one", async () => {
    const shop = newShop();
    await Promise.all([shop.demoBuy("alice", "lava-crystal"), shop.demoBuy("bob", "lava-crystal")]);
    expect(realm.lastPayment).toBe(2); // two purchases at once, two numbers
    kv.delete("shop/lastPayment"); // the server's data is lost; the chain remembers
    await shop.demoBuy("alice", "frost-crystal");
    expect(realm.lastPayment).toBe(3);
    await expect(shop.demoBuy("alice", "frost-crystal")).rejects.toThrow("you have it already");
    await shop.demoBuy("alice", "frost-burst"); // a refused payment leaves a gap, not a block
    expect(realm.lastPayment).toBe(5);
  });

  test("a skin the chain no longer lists for a player goes back to the base look", async () => {
    const shop = newShop();
    await shop.demoBuy("alice", "frost-set");
    expect(shop.seatExtras("alice").skins?.island).toBe("frost");
    realm.owned.delete("alice"); // a new shop realm, or a local chain started again
    const v = await shop.view("alice");
    expect(v.items.find((i) => i.id === "frost-island")!.owned).toBe(false);
    expect(v.wearing.island).toBe("");
    expect(shop.seatExtras("alice")).toEqual({});
  });

  test("the Founder pack gives its title, its frame and its crystal", async () => {
    const shop = newShop();
    await shop.demoBuy("alice", "founder");
    const looks = challenges().view("alice").looks;
    expect(looks.filter((l) => l.id.startsWith("founder")).map((l) => [l.id, l.owned])).toEqual([["founder-frame", true], ["founder", true]]);
    expect(challenges().view("bob").looks.find((l) => l.id === "founder")).toMatchObject({ owned: false, from: "the Founder pack" });
    const v = await shop.view("alice");
    expect(v.items.find((i) => i.id === "founder-crystal")).toMatchObject({ owned: true, forSale: false });
    expect(v.wearing.crystal).toBe("founder-crystal");
    expect(shop.seatExtras("alice").skins?.crystal).toBe("founder");
  });

  test("No ads is a premium item like the others: bought once, read on chain, nothing in a match", async () => {
    const shop = newShop();
    expect(await shop.noAds("alice")).toBe(false);
    expect((await shop.view("alice")).items.find((i) => i.id === "no-ads")).toMatchObject({ kind: "perk", cents: 699, owned: false, forSale: true });
    await shop.demoBuy("alice", "no-ads");
    expect(await shop.noAds("alice")).toBe(true);
    expect(await shop.noAds("bob")).toBe(false);
    await expect(shop.demoBuy("alice", "no-ads")).rejects.toThrow(new ShopError("you have it already"));
    expect(shop.seatExtras("alice")).toEqual({});
    // While the chain does not answer, the server keeps what it last read.
    chainUp = false;
    expect(await shop.noAds("alice")).toBe(true);
  });

  test("a player in the base look brings nothing into a match; emotes are counted after the six free ones", async () => {
    const shop = newShop();
    expect(shop.seatExtras("bob")).toEqual({});
    await shop.demoBuy("bob", "phrase-gem-rain");
    const n = shop.seatExtras("bob").emotesOwned![0]!;
    expect(n).toBeGreaterThanOrEqual(emotes.length);
    expect(emoteOf(n)).toMatchObject({ text: "Gem rain!" });
  });

  test("a day's demo purchases are limited", async () => {
    const shop = newShop();
    const premium = shopItems.filter((i) => i.cents !== undefined && !i.packOnly && i.kind !== "set").slice(0, demoPerDay);
    for (const i of premium) await shop.demoBuy("alice", i.id);
    await expect(shop.demoBuy("alice", "frost-set")).rejects.toThrow(`at most ${demoPerDay} demo purchases a day`);
    now += 86_401;
    await shop.demoBuy("alice", "frost-set");
  });

  test("the catalogue for the realm: single items before the collections that hold them", () => {
    const calls = catalogueCalls(new Set());
    const at = (id: string) => calls.findIndex((c) => c[0] === id);
    expect(at("lava-set")).toBeGreaterThan(at("lava-heroes"));
    expect(calls.find((c) => c[0] === "lava-set")![2]).toBe("lava-crystal,lava-burst,lava-island,lava-mascot,lava-pickaxe,lava-attacks,lava-buildings,lava-heroes,lava-gesture");
    expect(calls.find((c) => c[0] === "founder")).toEqual(["founder", "359", ""]);
    expect(calls.find((c) => c[0] === "no-ads")).toEqual(["no-ads", "699", ""]);
    expect(calls.some((c) => c[0].startsWith("moss") || c[0] === "founder-crystal")).toBe(false);
    expect(catalogueCalls(new Set(calls.map((c) => c[0])))).toEqual([]);
  });
});

describe("the Trader's stall and the decorations", () => {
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
    if (traderPicks(now)[0] !== deal) expect((await shop.view("bob")).items.find((i) => i.id === deal)!.nuggets).toBe(full);
  });

  test("a decoration is worn when bought, one per slot, and brought into a match without the card", async () => {
    // A day whose deal is none of these items, so the prices are the full ones.
    while (["hat-party", "hat-helmet", "tap-coin", "card-stars"].includes(traderPicks(now)[0]!)) now += 86_400;
    const shop = newShop();
    setNuggets("alice", 2000);
    await shop.buyWithNuggets("alice", "hat-party");
    await shop.buyWithNuggets("alice", "tap-coin");
    const v = await shop.buyWithNuggets("alice", "card-stars");
    expect(v.nuggets).toBe(2000 - 150 - 80 - 120);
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
    setNuggets("alice", 100);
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
    expect((await shop.view("alice")).items.find((i) => i.id === "prop-snowman")).toMatchObject({ forSale: true, until: winterEnds });
    now = winterEnds;
    const v = await shop.view("alice");
    expect(v.items.find((i) => i.id === "prop-snowman")!.forSale).toBe(false);
    expect(v.items.find((i) => i.id === "hat-winter")).toMatchObject({ owned: true, forSale: false });
    expect(v.trader.picks).not.toContain("prop-snowman");
    expect(shop.seatExtras("alice").decorations?.hat).toBe("winter");
    await expect(shop.buyWithNuggets("alice", "prop-snowman")).rejects.toThrow("no longer on sale");
  });
});
