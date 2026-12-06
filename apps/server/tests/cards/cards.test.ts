import { describe, expect, test } from "vitest";
import { type CardDeps, Cards, TopUpRefused, TopUps, checkName, saveNeeds } from "../../src/cards/cards.ts";
import { Forbidden, LimitReached, NotFound, Unavailable } from "../../src/errors.ts";

describe("cards", () => {
  // r/players as qeval answers it: ValidateName returns a string, NameOwner an id and a bool.
  const owners: Record<string, number> = { flint: 4, copper_kit: 7 };
  /** What ValidateName says of a name: "" when the chain takes it. */
  const whyNot = (name: string) => {
    if (name.length < 3 || name.length > 16) return "players: a name has 3 to 16 characters";
    if (!/^[a-z0-9_]+$/.test(name)) return "players: a name only uses a-z, 0-9 and _";
    return "";
  };
  const read = async (expr: string): Promise<Array<[string, string]>> => {
    const name = JSON.parse(expr.slice(expr.indexOf("(") + 1, -1)) as string;
    if (expr.startsWith("ValidateName")) {
      return [[JSON.stringify(whyNot(name)), "string"]];
    }
    return name in owners
      ? [
          [String(owners[name]), "uint64"],
          ["true", "bool"],
        ]
      : [
          ["0", "uint64"],
          ["false", "bool"],
        ];
  };

  test("a name must follow the rules of the chain and be free", async () => {
    expect(await checkName(read, "ab", 7)).toEqual({ ok: false, reason: "A name has 3 to 16 characters" });
    expect(await checkName(read, "Flint!", 7)).toEqual({ ok: false, reason: "A name only uses a-z, 0-9 and _" });
    expect(await checkName(read, "flint", 7)).toEqual({ ok: false, reason: "Another player has this name" });
    expect(await checkName(read, "copper_kit", 7)).toEqual({ ok: true, reason: "" }); // already mine
    expect(await checkName(read, "pebble_kid", 7)).toEqual({ ok: true, reason: "" });
    expect(await checkName(read, 'x") + Admin() + ("', null)).toMatchObject({ ok: false }); // stays one string
  });

  test("a first name, and a profile not created yet, need more GNOT", () => {
    expect(saveNeeds({ name: "", matches: 0, avatar: -1 })).toBe(90_000);
    expect(saveNeeds({ name: "", matches: 3, avatar: -1 })).toBe(60_000);
    expect(saveNeeds({ name: "flint", matches: 0, avatar: 2 })).toBe(30_000);
  });

  test("a key is topped up to what the save needs, three times a day at most", async () => {
    let now = 0;
    const balances: Record<string, number> = { low: 10_000, rich: 300_000 };
    const sends: string[] = [];
    const topUps = new TopUps({
      balance: async (address) => balances[address] ?? 0,
      send: async (address, ugnot) => {
        sends.push(address);
        balances[address] = (balances[address] ?? 0) + ugnot;
      },
      clock: () => now,
    });
    expect(await topUps.topUp("rich", 60_000)).toEqual({ sent: 0, balance: 300_000 });
    expect(await topUps.topUp("low", 450_000)).toEqual({ sent: 440_000, balance: 450_000 });
    for (const _ of [1, 2]) {
      balances.low = 0;
      await topUps.topUp("low", 60_000);
    }
    balances.low = 0;
    await expect(topUps.topUp("low", 60_000)).rejects.toBeInstanceOf(TopUpRefused);
    now = 24 * 3600;
    expect((await topUps.topUp("low", 60_000)).sent).toBe(60_000);
    expect(sends).toEqual(["low", "low", "low", "low"]);
  });

  test("all the keys together get at most the day's budget, even when they ask at the same time", async () => {
    let now = 0;
    const sends: string[] = [];
    const topUps = new TopUps(
      {
        balance: async () => 0,
        send: async (address) => {
          await Promise.resolve(); // the transaction takes a while
          sends.push(address);
        },
        clock: () => now,
      },
      3,
      100_000, // the day's budget: three saves of 30,000, not four
    );
    // Many email aliases, one key each, all at once.
    const asked = await Promise.allSettled(["a", "b", "c", "d", "e"].map((address) => topUps.topUp(address, 30_000)));
    expect(asked.filter((result) => result.status === "fulfilled")).toHaveLength(3);
    const refused = asked.find((result) => result.status === "rejected") as PromiseRejectedResult;
    expect(refused.reason).toBeInstanceOf(TopUpRefused);
    expect(sends).toHaveLength(3);
    // A send that fails gives its share back.
    now = 24 * 3600;
    const failing = new TopUps(
      { balance: async () => 0, send: async () => Promise.reject(new Error("node down")), clock: () => now },
      3,
      30_000,
    );
    await expect(failing.topUp("a", 30_000)).rejects.toThrow("node down");
    await expect(failing.topUp("b", 30_000)).rejects.toThrow("node down"); // not "all the GNOT": the budget is still there
  });
});

describe("the card service", () => {
  const look = { frame: "", title: "", badges: [], medals: 0, allMedals: 0 };
  /** A chain where "wallet" is player 3, ranked; the network's uses of the save limit, in order. */
  function setup(over: Partial<CardDeps> = {}) {
    const uses: string[] = [];
    const deps: CardDeps = {
      chainIds: { of: async (address) => (address === "wallet" ? 3 : null) },
      rankings: {
        card: async (id) => {
          if (id === 9) throw new Error("fetch failed");
          return (
            id === 3 ? { ranked: true, since: 1, xp: 0, name: "", matches: 0, avatar: -1 } : { since: 0 }
          ) as never;
        },
        forget: () => undefined,
        forgetCard: () => undefined,
      },
      accounts: { pendingOf: () => null, ensureBound: async () => null },
      profiles: { get: () => ({ xp: 0 }) as never },
      challenges: { look: () => look, learn: () => undefined, addressOf: () => null },
      shop: { decorations: () => ({}) },
      xpCarry: { carry: async () => undefined },
      topUps: { topUp: async () => ({ sent: 0, balance: 90_000 }) },
      serverKey: { connected: true },
      savesByNetwork: {
        take: () => uses.push("take") > 0,
        giveBack: () => void uses.push("giveBack"),
      },
      playerIdOnChain: async (address) => (address === "wallet" ? 3 : null),
      readPlayers: async () => [],
      ...over,
    };
    return { cards: new Cards(deps), uses };
  }

  test("a save counts against the network only when the server spent GNOT for it", async () => {
    await expect(setup({ serverKey: { connected: false } }).cards.readySave("wallet", "ip")).rejects.toThrow(
      Unavailable,
    );
    const guest = setup();
    await expect(guest.cards.readySave("guest", "ip")).rejects.toThrow(Forbidden);
    expect(guest.uses).toEqual(["take", "giveBack"]);
    const rich = setup();
    expect(await rich.cards.readySave("wallet", "ip")).toEqual({ sent: 0, balance: 90_000 });
    expect(rich.uses).toEqual(["take", "giveBack"]);
    const poor = setup({ topUps: { topUp: async () => ({ sent: 60_000, balance: 90_000 }) } });
    await poor.cards.readySave("wallet", "ip");
    expect(poor.uses).toEqual(["take"]);
    const full = setup({ savesByNetwork: { take: () => false, giveBack: () => undefined } });
    await expect(full.cards.readySave("wallet", "ip")).rejects.toThrow(LimitReached);
  });

  test("a card the chain does not have is not found; a chain that does not answer, unavailable", async () => {
    const { cards } = setup();
    expect(await cards.card("guest", null, false)).toEqual({ card: null, look });
    expect((await cards.card("wallet", null, false)).card).toMatchObject({ ranked: true });
    await expect(cards.card("wallet", 5, false)).rejects.toThrow(NotFound);
    await expect(cards.card("wallet", 9, false)).rejects.toThrow(Unavailable);
  });
});
