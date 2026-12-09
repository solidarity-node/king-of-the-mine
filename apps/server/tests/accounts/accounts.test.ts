import { beforeEach, describe, expect, it } from "vitest";
import { MemoryStorage } from "@kingofthemine/core";
import { EmailAccounts, maskEmail, normalizeEmail, type AccountsChain } from "../../src/accounts/accounts.ts";
import { Invalid, LimitReached, Unavailable } from "../../src/errors.ts";

// A chain in memory: addresses bound to players, and marks.
let owner: Map<string, number>;
let marks: Map<string, number>;
let nextPlayer: number;
let up: boolean;
let binds: number;
const chain: AccountsChain = {
  playerIdOf: async (address) => {
    if (!up) throw new Error("the chain cannot be reached");
    return owner.get(address) ?? null;
  },
  markOf: async (address) => marks.get(address) ?? 0,
  bind: async (id, address) => {
    if (!up) throw new Error("the chain cannot be reached");
    binds++;
    await new Promise((resolve) => setTimeout(resolve, 1)); // a transaction takes time
    if (owner.has(address)) throw new Error("address already belongs to a player");
    marks.set(address, 1);
    const playerId = id === 0 ? ++nextPlayer : id;
    owner.set(address, playerId);
    return playerId;
  },
};

let now = 1_000_000;
let sent: Array<{ email: string; link: string; isNew: boolean }>;
const accounts = () =>
  new EmailAccounts({
    store: new MemoryStorage(),
    chain,
    appUrl: "https://play.example",
    send: async (email, link, isNew) => void sent.push({ email, link, isNew }),
    clock: () => now,
  });
const tokenOf = (link: string) => new URL(link).searchParams.get("signin")!;

beforeEach(() => {
  owner = new Map();
  marks = new Map();
  nextPlayer = 0;
  binds = 0;
  up = true;
  now = 1_000_000;
  sent = [];
});

describe("sign-in by email", () => {
  it("signs in without the chain, and keeps a guest's progress", async () => {
    const service = accounts();
    owner.set("guest", 1); // the guest already played: chain player 1, marked guest
    marks.set("guest", 1);
    nextPlayer = 1;
    expect(await service.start("guest", "  Alice@Example.COM ")).toEqual({
      link: expect.stringMatching(/^https:\/\/play\.example\/\?signin=/),
    });
    expect(sent[0]!.email).toBe("alice@example.com");

    expect(await service.finish("key1", tokenOf(sent[0]!.link))).toEqual({ email: "alice@example.com" });
    expect(binds).toBe(0); // signing in costs nothing on chain
    expect(service.pendingOf("key1")).toEqual({
      email: "alice@example.com",
      chainPlayerId: 1,
      chainAddress: "guest",
      home: "guest",
    }); // the guest's player, and its progress
    await expect(service.finish("key2", tokenOf(sent[0]!.link))).rejects.toThrow(Invalid); // a link works once

    // The first action on chain binds the key, and only once.
    expect(await service.ensureBound("key1")).toBe(1);
    expect(owner.get("key1")).toBe(1);
    expect(service.pendingOf("key1")).toBeNull();
    expect(await service.ensureBound("key1")).toBeNull();
    expect(binds).toBe(1);

    // Another device: the same player.
    await service.start("other-guest", "alice@example.com");
    await service.finish("key3", tokenOf(sent[1]!.link));
    expect(service.pendingOf("key3")).toMatchObject({ chainPlayerId: 1 });
    await service.ensureBound("key3");
    expect(owner.get("key3")).toBe(1);
  });

  it("makes one player for a new account, even when two of its keys act at once", async () => {
    const service = accounts();
    await service.start("g1", "frank@example.com");
    await service.finish("phone", tokenOf(sent[0]!.link));
    await service.start("g2", "frank@example.com");
    await service.finish("laptop", tokenOf(sent[1]!.link));
    expect(service.pendingOf("phone")).toEqual({
      email: "frank@example.com",
      chainPlayerId: 0,
      chainAddress: "",
      home: "g1",
    }); // g1 never played on chain: its progress is kept
    const [phone, laptop] = await Promise.all([service.ensureBound("phone"), service.ensureBound("laptop")]);
    expect([phone, laptop]).toEqual([1, 1]);
    expect(nextPlayer).toBe(1);

    // A key bound with a match result (results.ts) tells the account.
    await service.start("g3", "grace@example.com");
    await service.finish("tablet", tokenOf(sent[2]!.link));
    owner.set("tablet", 7);
    service.bound("tablet", 7);
    expect(service.pendingOf("tablet")).toBeNull();
    await service.start("g4", "grace@example.com");
    await service.finish("watch", tokenOf(sent[3]!.link));
    expect(service.pendingOf("watch")).toEqual({
      email: "grace@example.com",
      chainPlayerId: 7,
      chainAddress: "tablet",
      home: "g3",
    });
  });

  it("makes a new player when the guest never played, or belongs to another email", async () => {
    const service = accounts();
    await service.start("fresh-guest", "bob@example.com");
    await service.finish("bobkey", tokenOf(sent[0]!.link));
    await service.ensureBound("bobkey");
    expect(owner.get("bobkey")).toBe(1);

    // The same device signs up a second email: bob's player is not taken over.
    owner.set("fresh-guest", 1);
    marks.set("fresh-guest", 1);
    await service.start("fresh-guest", "carol@example.com");
    await service.finish("carolkey", tokenOf(sent[1]!.link));
    await service.ensureBound("carolkey");
    expect(owner.get("carolkey")).toBe(2);
  });

  it("refuses bad emails, old links, used keys, and too many links", async () => {
    const service = accounts();
    await expect(service.start("g", "not-an-email")).rejects.toThrow(Invalid);
    await service.start("g", "dan@example.com");
    now += 16 * 60;
    await expect(service.finish("k", tokenOf(sent[0]!.link))).rejects.toThrow("this link has expired"); // expired

    await service.start("g", "dan@example.com");
    owner.set("used", 9);
    await expect(service.finish("used", tokenOf(sent[1]!.link))).rejects.toThrow("sign in from a fresh key");

    await service.start("g", "dan@example.com");
    await service.start("g", "dan@example.com"); // the third link in 15 minutes
    await expect(service.start("g", "dan@example.com")).rejects.toThrow(LimitReached);
  });

  it("keeps the link when the chain does not answer", async () => {
    const service = accounts();
    await service.start("g", "erin@example.com");
    up = false;
    await expect(service.finish("k", tokenOf(sent[0]!.link))).rejects.toThrow("cannot be reached");
    up = true;
    expect(await service.finish("k", tokenOf(sent[0]!.link))).toEqual({ email: "erin@example.com" });
  });

  it("says in plain words when the email service refuses the link, and does not count it", async () => {
    let refuse = true;
    const service = new EmailAccounts({
      store: new MemoryStorage(),
      chain,
      appUrl: "https://play.example",
      send: async (email, link, isNew) => {
        if (refuse) throw new Error("the email could not be sent (Mailjet answered 401)");
        sent.push({ email, link, isNew });
      },
      clock: () => now,
    });
    for (let i = 0; i < 4; i++) {
      const refused = service.start("g", "fay@example.com");
      await expect(refused).rejects.toThrow(Unavailable);
      await expect(refused).rejects.toThrow("we could not send the email right now; try again in a few minutes");
    }
    refuse = false;
    await service.start("g", "fay@example.com"); // the refused links were not counted against the limit
    expect(sent).toHaveLength(1);
  });

  it("welcomes an email without an account, and only signs in one that has an account", async () => {
    const service = accounts();
    await service.start("g", "gus@example.com");
    await service.start("g", "gus@example.com"); // a link not opened yet: still no account
    expect(sent.map((s) => s.isNew)).toEqual([true, true]);
    await service.finish("key1", tokenOf(sent[0]!.link));
    await service.start("key1", "gus@example.com");
    expect(sent[2]!.isNew).toBe(false);
  });

  it("normalizes and masks emails", () => {
    expect(normalizeEmail("A@B.co")).toBe("a@b.co");
    expect(normalizeEmail("a b@c.d")).toBeNull();
    expect(maskEmail("alice@example.com")).toBe("a***@example.com");
  });
});
