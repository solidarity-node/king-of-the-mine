import { beforeEach, describe, expect, it } from "vitest";
import { MemoryStorage } from "@kingofthemine/core";
import { EmailAccounts, maskEmail, normalizeEmail, type AccountsChain } from "../../src/accounts/accounts.ts";
import { Invalid, LimitReached } from "../../src/errors.ts";

// A chain in memory: addresses bound to players, and marks.
let owner: Map<string, number>;
let marks: Map<string, number>;
let nextPlayer: number;
let up: boolean;
let binds: number;
const chain: AccountsChain = {
  playerIdOf: async (a) => {
    if (!up) throw new Error("the chain cannot be reached");
    return owner.get(a) ?? null;
  },
  markOf: async (a) => marks.get(a) ?? 0,
  bind: async (id, a) => {
    if (!up) throw new Error("the chain cannot be reached");
    binds++;
    await new Promise((r) => setTimeout(r, 1)); // a transaction takes time
    if (owner.has(a)) throw new Error("address already belongs to a player");
    marks.set(a, 1);
    const p = id === 0 ? ++nextPlayer : id;
    owner.set(a, p);
    return p;
  },
};

let now = 1_000_000;
let sent: Array<{ email: string; link: string }>;
const accounts = () =>
  new EmailAccounts({
    store: new MemoryStorage(),
    chain,
    appUrl: "https://play.example",
    send: async (email, link) => void sent.push({ email, link }),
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
    const a = accounts();
    owner.set("guest", 1); // the guest already played: chain player 1, marked guest
    marks.set("guest", 1);
    nextPlayer = 1;
    expect(await a.start("guest", "  Alice@Example.COM ")).toEqual({
      link: expect.stringMatching(/^https:\/\/play\.example\/\?signin=/),
    });
    expect(sent[0]!.email).toBe("alice@example.com");

    expect(await a.finish("key1", tokenOf(sent[0]!.link))).toEqual({ email: "alice@example.com" });
    expect(binds).toBe(0); // signing in costs nothing on chain
    expect(a.pendingOf("key1")).toEqual({
      email: "alice@example.com",
      chainPlayerId: 1,
      chainAddress: "guest",
      home: "guest",
    }); // the guest's player, and its progress
    await expect(a.finish("key2", tokenOf(sent[0]!.link))).rejects.toThrow(Invalid); // a link works once

    // The first action on chain binds the key, and only once.
    expect(await a.ensureBound("key1")).toBe(1);
    expect(owner.get("key1")).toBe(1);
    expect(a.pendingOf("key1")).toBeNull();
    expect(await a.ensureBound("key1")).toBeNull();
    expect(binds).toBe(1);

    // Another device: the same player.
    await a.start("other-guest", "alice@example.com");
    await a.finish("key3", tokenOf(sent[1]!.link));
    expect(a.pendingOf("key3")).toMatchObject({ chainPlayerId: 1 });
    await a.ensureBound("key3");
    expect(owner.get("key3")).toBe(1);
  });

  it("makes one player for a new account, even when two of its keys act at once", async () => {
    const a = accounts();
    await a.start("g1", "frank@example.com");
    await a.finish("phone", tokenOf(sent[0]!.link));
    await a.start("g2", "frank@example.com");
    await a.finish("laptop", tokenOf(sent[1]!.link));
    expect(a.pendingOf("phone")).toEqual({
      email: "frank@example.com",
      chainPlayerId: 0,
      chainAddress: "",
      home: "g1",
    }); // g1 never played on chain: its progress is kept
    const [p, l] = await Promise.all([a.ensureBound("phone"), a.ensureBound("laptop")]);
    expect([p, l]).toEqual([1, 1]);
    expect(nextPlayer).toBe(1);

    // A key bound with a match result (results.ts) tells the account.
    await a.start("g3", "grace@example.com");
    await a.finish("tablet", tokenOf(sent[2]!.link));
    owner.set("tablet", 7);
    a.bound("tablet", 7);
    expect(a.pendingOf("tablet")).toBeNull();
    await a.start("g4", "grace@example.com");
    await a.finish("watch", tokenOf(sent[3]!.link));
    expect(a.pendingOf("watch")).toEqual({
      email: "grace@example.com",
      chainPlayerId: 7,
      chainAddress: "tablet",
      home: "g3",
    });
  });

  it("makes a new player when the guest never played, or belongs to another email", async () => {
    const a = accounts();
    await a.start("fresh-guest", "bob@example.com");
    await a.finish("bobkey", tokenOf(sent[0]!.link));
    await a.ensureBound("bobkey");
    expect(owner.get("bobkey")).toBe(1);

    // The same device signs up a second email: bob's player is not taken over.
    owner.set("fresh-guest", 1);
    marks.set("fresh-guest", 1);
    await a.start("fresh-guest", "carol@example.com");
    await a.finish("carolkey", tokenOf(sent[1]!.link));
    await a.ensureBound("carolkey");
    expect(owner.get("carolkey")).toBe(2);
  });

  it("refuses bad emails, old links, used keys, and too many links", async () => {
    const a = accounts();
    await expect(a.start("g", "not-an-email")).rejects.toThrow(Invalid);
    await a.start("g", "dan@example.com");
    now += 16 * 60;
    await expect(a.finish("k", tokenOf(sent[0]!.link))).rejects.toThrow("this link has expired"); // expired

    await a.start("g", "dan@example.com");
    owner.set("used", 9);
    await expect(a.finish("used", tokenOf(sent[1]!.link))).rejects.toThrow("sign in from a fresh key");

    await a.start("g", "dan@example.com");
    await a.start("g", "dan@example.com"); // the third link in 15 minutes
    await expect(a.start("g", "dan@example.com")).rejects.toThrow(LimitReached);
  });

  it("keeps the link when the chain does not answer", async () => {
    const a = accounts();
    await a.start("g", "erin@example.com");
    up = false;
    await expect(a.finish("k", tokenOf(sent[0]!.link))).rejects.toThrow("cannot be reached");
    up = true;
    expect(await a.finish("k", tokenOf(sent[0]!.link))).toEqual({ email: "erin@example.com" });
  });

  it("normalizes and masks emails", () => {
    expect(normalizeEmail("A@B.co")).toBe("a@b.co");
    expect(normalizeEmail("a b@c.d")).toBeNull();
    expect(maskEmail("alice@example.com")).toBe("a***@example.com");
  });
});
