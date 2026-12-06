import { describe, expect, it } from "vitest";
import { GnoWallet } from "@gnolang/gno-js-client";
import { MemoryStorage, bytesToBase64, sessionMessage, utf8 } from "@kingofthemine/core";
import { Sessions, signedBy } from "../../src/auth/auth.ts";
import { Unauthenticated } from "../../src/errors.ts";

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
    expect(sessions.addressOf(`Bearer ${out.token}`)).toBe(me.address);
    expect(sessions.addressOf("Bearer nope-nope-nope-nope")).toBeNull();
    expect(sessions.addressOf(undefined)).toBeNull();

    // Someone else's address, another time, or an old text do not open a session.
    const other = await key(9);
    await expect(sessions.open({ address: other.address, at, pubKey: me.pubKey, signature })).rejects.toThrow(
      "not signed by this address",
    );
    await expect(sessions.open({ address: me.address, at: at + 1, pubKey: me.pubKey, signature })).rejects.toThrow(
      Unauthenticated,
    );
    now += 3600;
    await expect(sessions.open({ address: me.address, at, pubKey: me.pubKey, signature })).rejects.toThrow(
      "the device clock is off",
    );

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
