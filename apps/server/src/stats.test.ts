import { describe, expect, it } from "vitest";
import { GnoWallet } from "@gnolang/gno-js-client";
import { bytesToBase64, clickReportMessage, utf8 } from "@clickerwars/core";
import { signedBy } from "./stats.ts";

describe("click reports", () => {
  it("are accepted only when signed by the key of the address", async () => {
    const wallet = await GnoWallet.fromPrivateKey(new Uint8Array(32).fill(7));
    const address = await wallet.getAddress();
    const text = clickReportMessage(3, address, 42);
    const signer = wallet.getSigner();
    const pubKey = bytesToBase64(await signer.getPublicKey());
    const signature = bytesToBase64(await signer.signData(utf8.encode(text)));

    expect(await signedBy(address, text, pubKey, signature)).toBe(true);
    // Another count, or someone else's address, does not match the signature.
    expect(await signedBy(address, clickReportMessage(3, address, 4_200), pubKey, signature)).toBe(false);
    const other = await (await GnoWallet.fromPrivateKey(new Uint8Array(32).fill(9))).getAddress();
    expect(await signedBy(other, clickReportMessage(3, other, 42), pubKey, signature)).toBe(false);
    expect(await signedBy(address, text, pubKey, "")).toBe(false);
  });
});
