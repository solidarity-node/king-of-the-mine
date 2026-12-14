import { describe, expect, test } from "vitest";
import type { RealmCall } from "@kingofthemine/core";
import { type CardDeps, Cards, checkName } from "../../src/cards/cards.ts";
import { Forbidden, Invalid, LimitReached, NotFound, Unavailable } from "../../src/errors.ts";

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
    expect(await checkName(read, "ab", 7)).toEqual({ ok: false, reason: "A name has 3 to 16 characters", cost: 0 });
    expect(await checkName(read, "Flint!", 7)).toEqual({
      ok: false,
      reason: "A name only uses a-z, 0-9 and _",
      cost: 0,
    });
    expect(await checkName(read, "flint", 7)).toEqual({ ok: false, reason: "Another player has this name", cost: 0 });
    expect(await checkName(read, "copper_kit", 7)).toEqual({ ok: true, reason: "", cost: 0 }); // already mine
    expect(await checkName(read, "pebble_kid", 7)).toEqual({ ok: true, reason: "", cost: 0 });
    expect(await checkName(read, 'x") + Admin() + ("', null)).toMatchObject({ ok: false }); // stays one string
  });
});

describe("the card service", () => {
  const look = { frame: "", title: "", badges: [], medals: 0, allMedals: 0 };
  /**
   * A chain where "wallet" is player 3, ranked, with `name` and at `level`;
   * the network's uses of the save limit, in order, and the calls sent.
   */
  function setup({ name = "", level = 5, ...over }: Partial<CardDeps> & { name?: string; level?: number } = {}) {
    const uses: string[] = [];
    const sent: RealmCall[][] = [];
    const deps: CardDeps = {
      chainIds: { of: async (address) => (address === "wallet" ? 3 : null) },
      rankings: {
        card: async (id) => {
          if (id === 9) throw new Error("fetch failed");
          return (id === 3 ? { ranked: true, since: 1, xp: 0, name, matches: 0, avatar: -1 } : { since: 0 }) as never;
        },
        forget: () => undefined,
        forgetCard: () => undefined,
      },
      accounts: { pendingOf: () => null, ensureBound: async () => null },
      wallets: { walletOf: () => null },
      profiles: { get: () => ({ xp: 0, level }) as never },
      challenges: { look: () => look, learn: () => undefined, addressOf: () => null },
      shop: { decorations: () => ({}), renameQuote: async () => ({ price: 400, diamonds: 500 }) },
      xpCarry: { carry: async () => undefined },
      serverKey: { connected: true },
      savesByNetwork: {
        take: () => uses.push("take") > 0,
        giveBack: () => void uses.push("giveBack"),
      },
      playerIdOnChain: async (address) => (address === "wallet" ? 3 : null),
      readPlayers: async () => [],
      send: async (calls) => {
        sent.push(calls);
        return { hash: "h", height: 42, data: "", gasUsed: 0 };
      },
      gamePath: "game",
      shopPath: "shop",
      ...over,
    };
    return { cards: new Cards(deps), uses, sent };
  }

  test("the server saves a first name from the name level, and the avatar, in one transaction it pays", async () => {
    const young = setup({ level: 4 });
    await expect(young.cards.save("wallet", "ip", { name: "flint" })).rejects.toThrow(
      new Forbidden("reach level 5 to choose your name"),
    );
    expect(young.uses).toEqual(["take", "giveBack"]);
    expect(young.sent).toEqual([]);

    const ready = setup();
    expect(await ready.cards.save("wallet", "ip", { name: "flint", avatar: 2 })).toEqual({ height: 42 });
    expect(ready.sent).toEqual([
      [
        { pkgPath: "game", func: "SetNameFor", args: ["wallet", "flint"] },
        { pkgPath: "game", func: "SetAvatarFor", args: ["wallet", "2"] },
      ],
    ]);
    expect(ready.uses).toEqual(["take"]);
  });

  test("a new name costs diamonds, which the shop takes", async () => {
    const poor = setup({
      name: "flint",
      shop: { decorations: () => ({}), renameQuote: async () => ({ price: 400, diamonds: 100 }) },
    });
    await expect(poor.cards.save("wallet", "ip", { name: "pebble" })).rejects.toThrow(
      new Forbidden("a new name costs 400 diamonds; you have 100"),
    );
    expect(poor.uses).toEqual(["take", "giveBack"]);
    const closed = setup({
      name: "flint",
      shop: { decorations: () => ({}), renameQuote: async () => ({ price: 0, diamonds: 900 }) },
    });
    await expect(closed.cards.save("wallet", "ip", { name: "pebble" })).rejects.toThrow(
      new Forbidden("new names are not for sale right now"),
    );
    const rich = setup({ name: "flint" });
    await rich.cards.save("wallet", "ip", { name: "pebble", avatar: 0 });
    expect(rich.sent).toEqual([
      [
        { pkgPath: "shop", func: "RenameFor", args: ["wallet", "pebble"] },
        { pkgPath: "game", func: "SetAvatarFor", args: ["wallet", "0"] },
      ],
    ]);
    // The same name is no change: only the avatar goes.
    const same = setup({ name: "flint" });
    await same.cards.save("wallet", "ip", { name: "flint", avatar: 1 });
    expect(same.sent).toEqual([[{ pkgPath: "game", func: "SetAvatarFor", args: ["wallet", "1"] }]]);
  });

  test("a save is checked before it costs anything, and counts against the network only when the server spent", async () => {
    await expect(setup({ serverKey: { connected: false } }).cards.save("wallet", "ip", { avatar: 1 })).rejects.toThrow(
      Unavailable,
    );
    const invalid = setup();
    await expect(invalid.cards.save("wallet", "ip", { name: "Flint!" })).rejects.toThrow(Invalid);
    await expect(invalid.cards.save("wallet", "ip", { avatar: 99 })).rejects.toThrow(Invalid);
    expect(invalid.uses).toEqual([]);
    const guest = setup();
    await expect(guest.cards.save("guest", "ip", { avatar: 1 })).rejects.toThrow(Forbidden);
    expect(guest.uses).toEqual(["take", "giveBack"]);
    const locked = setup({ level: 3 });
    await expect(locked.cards.save("wallet", "ip", { avatar: 3 })).rejects.toThrow(
      new Forbidden("reach level 5 for this avatar"),
    );
    const nothing = setup({ name: "flint" });
    await expect(nothing.cards.save("wallet", "ip", { name: "flint" })).rejects.toThrow(Invalid);
    expect(nothing.uses).toEqual(["take", "giveBack"]);
    const full = setup({ savesByNetwork: { take: () => false, giveBack: () => undefined } });
    await expect(full.cards.save("wallet", "ip", { avatar: 1 })).rejects.toThrow(LimitReached);
  });

  test("a key of a wallet signed in off chain saves under its wallet, whose player its experience makes", async () => {
    // "phone" plays for the wallet g1wallet, which the chain does not know until the server carries its experience.
    let made = false;
    const deps = (xp: boolean) =>
      ({
        wallets: { walletOf: (address: string) => (address === "phone" ? "g1wallet" : null) },
        xpCarry: {
          carry: async () => {
            made = xp;
          },
        },
        playerIdOnChain: async (address: string) => (address === "g1wallet" && made ? 3 : null),
      }) satisfies Partial<CardDeps>;

    const fresh = setup(deps(false)); // no experience yet: nothing makes the player
    await expect(fresh.cards.save("phone", "ip", { avatar: 1 })).rejects.toThrow(
      new Forbidden("finish a match first, then save your card"),
    );
    expect(fresh.uses).toEqual(["take", "giveBack"]);

    const played = setup(deps(true));
    expect(await played.cards.save("phone", "ip", { name: "flint", avatar: 2 })).toEqual({ height: 42 });
    expect(played.sent).toEqual([
      [
        { pkgPath: "game", func: "SetNameFor", args: ["g1wallet", "flint"] },
        { pkgPath: "game", func: "SetAvatarFor", args: ["g1wallet", "2"] },
      ],
    ]);
    expect(played.uses).toEqual(["take"]);

    // Before it, its card is an empty one it can fill, ranked.
    made = false;
    expect((await played.cards.card("phone", null, false)).card).toMatchObject({ ranked: true });
  });

  test("a refusal of the chain comes back in its own words", async () => {
    const taken = setup({
      send: async () => Promise.reject(new Error('VM call panic: "players: this name is taken"')),
    });
    await expect(taken.cards.save("wallet", "ip", { name: "flint" })).rejects.toThrow(
      new Forbidden("this name is taken"),
    );
    // The server paid for the refused transaction: it counts against the network.
    expect(taken.uses).toEqual(["take"]);
  });

  test("the name check says what a name needs: the level for a first one, diamonds for a new one", async () => {
    const free = [[JSON.stringify(""), "string"]] as Array<[string, string]>;
    const readPlayers = async (expression: string): Promise<Array<[string, string]>> =>
      expression.startsWith("ValidateName")
        ? free
        : [
            ["0", "uint64"],
            ["false", "bool"],
          ];
    expect(await setup({ level: 4, readPlayers }).cards.checkName("wallet", "flint")).toEqual({
      ok: false,
      reason: "Reach level 5 to choose your name",
      cost: 0,
    });
    expect(await setup({ readPlayers }).cards.checkName("wallet", "flint")).toEqual({ ok: true, reason: "", cost: 0 });
    expect(await setup({ name: "flint", readPlayers }).cards.checkName("wallet", "pebble")).toEqual({
      ok: true,
      reason: "",
      cost: 400,
    });
    const poor = setup({
      name: "flint",
      readPlayers,
      shop: { decorations: () => ({}), renameQuote: async () => ({ price: 400, diamonds: 100 }) },
    });
    expect(await poor.cards.checkName("wallet", "pebble")).toEqual({
      ok: false,
      reason: "A new name costs 400 diamonds; you have 100",
      cost: 400,
    });
  });

  test("a card the chain does not have is not found; a chain that does not answer, unavailable", async () => {
    const { cards } = setup();
    expect(await cards.card("guest", null, false)).toEqual({ card: null, look });
    expect((await cards.card("wallet", null, false)).card).toMatchObject({ ranked: true });
    await expect(cards.card("wallet", 5, false)).rejects.toThrow(NotFound);
    await expect(cards.card("wallet", 9, false)).rejects.toThrow(Unavailable);
  });
});
