import { describe, expect, it } from "vitest";
import { GnoWallet } from "@gnolang/gno-js-client";
import { MemoryStorage, bytesToBase64, sessionMessage, utf8 } from "@clickerwars/core";
import { Sessions, signedBy } from "./auth.ts";
import { ClickStats } from "./stats.ts";

async function key(fill: number) {
  const wallet = await GnoWallet.fromPrivateKey(new Uint8Array(32).fill(fill));
  const signer = wallet.getSigner();
  return {
    address: await wallet.getAddress(),
    pubKey: bytesToBase64(await signer.getPublicKey()),
    sign: async (text: string) => bytesToBase64(await signer.signData(utf8.encode(text))),
  };
}

describe("sessions", () => {
  it("open only for a recent text signed by the key of the address", async () => {
    let now = 1_000_000;
    const sessions = new Sessions(new MemoryStorage(), () => now);
    const me = await key(7);
    const at = now;
    const signature = await me.sign(sessionMessage(me.address, at));

    const out = await sessions.open({ address: me.address, at, pubKey: me.pubKey, signature });
    if (!("token" in out)) throw new Error(out.error);
    expect(sessions.addressOf(`Bearer ${out.token}`)).toBe(me.address);
    expect(sessions.addressOf("Bearer nope-nope-nope-nope")).toBeNull();
    expect(sessions.addressOf(undefined)).toBeNull();

    // Someone else's address, another time, or an old text do not open a session.
    const other = await key(9);
    expect(await sessions.open({ address: other.address, at, pubKey: me.pubKey, signature })).toHaveProperty("error");
    expect(await sessions.open({ address: me.address, at: at + 1, pubKey: me.pubKey, signature })).toHaveProperty("error");
    now += 3600;
    expect(await sessions.open({ address: me.address, at, pubKey: me.pubKey, signature })).toHaveProperty("error");

    now += 31 * 24 * 3600; // sessions expire
    expect(sessions.addressOf(`Bearer ${out.token}`)).toBeNull();
  });

  it("checks signatures", async () => {
    const me = await key(7);
    const text = sessionMessage(me.address, 5);
    expect(await signedBy(me.address, text, me.pubKey, await me.sign(text))).toBe(true);
    expect(await signedBy(me.address, sessionMessage(me.address, 6), me.pubKey, await me.sign(text))).toBe(false);
    expect(await signedBy(me.address, text, me.pubKey, "")).toBe(false);
  });
});

describe("click statistics", () => {
  it("keep the highest count of each player of a match", () => {
    const stats = new ClickStats(new MemoryStorage(), (id, address) => id === 1 && address === "g1me");
    expect(stats.record("g1me", { matchId: 1, clicks: 40 }).status).toBe(200);
    stats.record("g1me", { matchId: 1, clicks: 12 });
    expect(stats.forMatch(1)).toEqual({ g1me: 40 });
    expect(stats.record("g1other", { matchId: 1, clicks: 5 }).status).toBe(403);
    expect(stats.record("g1me", { matchId: 1, clicks: 1e9 }).status).toBe(400);
  });
});
