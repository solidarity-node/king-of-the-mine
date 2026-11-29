import { beforeEach, describe, expect, it } from "vitest";
import { MemoryStorage } from "@clickerwars/core";
import { EmailAccounts, maskEmail, normalizeEmail, type AccountChain } from "./accounts.ts";

// A chain in memory: addresses bound to players, and marks.
let owner: Map<string, number>;
let marks: Map<string, number>;
let nextPlayer: number;
let up: boolean;
const chain: AccountChain = {
  playerIdOf: async (a) => owner.get(a) ?? null,
  markOf: async (a) => marks.get(a) ?? 0,
  bind: async (id, a) => {
    if (!up) throw new Error("the chain cannot be reached");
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
  new EmailAccounts({ store: new MemoryStorage(), chain, appUrl: "https://play.example", send: async (email, link) => void sent.push({ email, link }), clock: () => now });
const tokenOf = (link: string) => new URL(link).searchParams.get("signin")!;

beforeEach(() => {
  owner = new Map();
  marks = new Map();
  nextPlayer = 0;
  up = true;
  now = 1_000_000;
  sent = [];
});

describe("sign-in by email", () => {
  it("binds a fresh key to the player of the email, and keeps a guest's progress", async () => {
    const a = accounts();
    owner.set("guest", 1); // the guest already played: chain player 1, marked guest
    marks.set("guest", 1);
    nextPlayer = 1;
    expect(await a.start("guest", "  Alice@Example.COM ")).toEqual({ link: expect.stringMatching(/^https:\/\/play\.example\/\?signin=/) });
    expect(sent[0]!.email).toBe("alice@example.com");

    expect(await a.finish("key1", tokenOf(sent[0]!.link))).toEqual({ email: "alice@example.com" });
    expect(owner.get("key1")).toBe(1); // the guest's player, now Verified on chain
    expect(await a.finish("key2", tokenOf(sent[0]!.link))).toMatchObject({ status: 400 }); // a link works once

    // Another device: the same player.
    await a.start("other-guest", "alice@example.com");
    await a.finish("key3", tokenOf(sent[1]!.link));
    expect(owner.get("key3")).toBe(1);
  });

  it("makes a new player when the guest never played, or belongs to another email", async () => {
    const a = accounts();
    await a.start("fresh-guest", "bob@example.com");
    await a.finish("bobkey", tokenOf(sent[0]!.link));
    expect(owner.get("bobkey")).toBe(1);

    // The same device signs up a second email: bob's player is not taken over.
    owner.set("fresh-guest", 1);
    marks.set("fresh-guest", 1);
    await a.start("fresh-guest", "carol@example.com");
    await a.finish("carolkey", tokenOf(sent[1]!.link));
    expect(owner.get("carolkey")).toBe(2);
  });

  it("refuses bad emails, old links, used keys, and too many links", async () => {
    const a = accounts();
    expect(await a.start("g", "not-an-email")).toMatchObject({ status: 400 });
    await a.start("g", "dan@example.com");
    now += 16 * 60;
    expect(await a.finish("k", tokenOf(sent[0]!.link))).toMatchObject({ status: 400 }); // expired

    await a.start("g", "dan@example.com");
    owner.set("used", 9);
    expect(await a.finish("used", tokenOf(sent[1]!.link))).toMatchObject({ status: 409 });

    await a.start("g", "dan@example.com");
    await a.start("g", "dan@example.com"); // the third link in 15 minutes
    expect(await a.start("g", "dan@example.com")).toMatchObject({ status: 429 });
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
