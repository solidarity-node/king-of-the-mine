import { beforeEach, describe, expect, it } from "vitest";
import { GnoWallet } from "@gnolang/gno-js-client";
import {
  MemoryStorage,
  bytesToBase64,
  guestHandoverText,
  utf8,
  walletSignInPurpose,
  walletSignInText,
} from "@kingofthemine/core";
import { signedBy } from "../../src/auth/auth.ts";
import { signDataText, WalletAccounts } from "../../src/accounts/wallets.ts";
import { DomainError, Forbidden, Invalid } from "../../src/errors.ts";

/** A key that signs like a wallet or a device: its address, public key, and signatures in base64. */
async function key(fill: number) {
  const wallet = await GnoWallet.fromPrivateKey(new Uint8Array(32).fill(fill));
  const signer = wallet.getSigner();
  return {
    address: await wallet.getAddress(),
    pubKey: bytesToBase64(await signer.getPublicKey()),
    sign: async (text: string) => bytesToBase64(await signer.signData(utf8.encode(text))),
  };
}

const app = "https://play.example";

// The chain in memory: the players of addresses.
let owner: Map<string, number>;
let now: number;
let store: MemoryStorage;
const wallets = (dev = false) =>
  new WalletAccounts({
    store,
    chain: { playerIdOf: async (address) => owner.get(address) ?? null, chainId: async () => "onyx-1" },
    appUrl: app,
    dev,
    clock: () => now,
  });

/** What Adena sends back for a sign-in of `device` by `wallet`, as the device passes it on. */
async function proof(wallet: Awaited<ReturnType<typeof key>>, device: string, over: { origin?: string } = {}) {
  const origin = over.origin ?? app;
  const text = signDataText({
    chainId: "onyx-1",
    signer: wallet.address,
    data: walletSignInText(device, now),
    origin,
    purpose: walletSignInPurpose,
  });
  return { wallet: wallet.address, at: now, origin, pubKey: wallet.pubKey, signature: await wallet.sign(text) };
}

beforeEach(() => {
  owner = new Map();
  now = 1_000_000;
  store = new MemoryStorage();
});

describe("the text a wallet signs", () => {
  // tm2's sign-data vectors, as Adena's tests pin them: gnoland's test1 key, signing for https://gno.land.
  const test1 = "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5";
  const test1PubKey = "A+FhNtsXHjLfSJk1lB8FbiL4mGPjc50Kt81J7EKDnJ2y";
  const vectors = [
    {
      data: "hello",
      payload:
        '{"account_number":"0","chain_id":"gnoland-1","fee":{"amount":[],"gas":"0"},"memo":"",' +
        '"msgs":[{"type":"sign/MsgSignData","value":{"data":"hello","origin":"https://gno.land",' +
        '"purpose":"auth/SignIn","signer":"g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5"}}],"sequence":"0"}',
      signature: "/MurcSWJpSzxdBDx+lwL4Ldo/n2J7NQ7vywYD1/qj7MSZ0Ms5QJ1E/xami0mU/EETYdC5BQDGJCUf/EhHJSAdw==",
    },
    {
      data: "Sign in to Gnoland · 서명 · 🔑",
      payload:
        '{"account_number":"0","chain_id":"gnoland-1","fee":{"amount":[],"gas":"0"},"memo":"",' +
        '"msgs":[{"type":"sign/MsgSignData","value":{"data":"Sign in to Gnoland · 서명 · 🔑",' +
        '"origin":"https://gno.land","purpose":"auth/SignIn","signer":"g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5"}}],"sequence":"0"}',
      signature: "qU9OIY0id/n22g621wUo3iyrrBtrgk28AGFii7jQrUU+/YwPWcajzX12ZuyL2CUmY62606/1cT7Gs4K+tnx/Ug==",
    },
    {
      data: 'Sign in to <gno.land> & "Gnoland"\npath: C:\\gno\nnonce: 9UQVko4o',
      payload:
        '{"account_number":"0","chain_id":"gnoland-1","fee":{"amount":[],"gas":"0"},"memo":"",' +
        '"msgs":[{"type":"sign/MsgSignData","value":{"data":"Sign in to \\u003cgno.land\\u003e \\u0026 \\"Gnoland\\"\\npath: C:\\\\gno\\nnonce: 9UQVko4o",' +
        '"origin":"https://gno.land","purpose":"auth/SignIn","signer":"g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5"}}],"sequence":"0"}',
      signature: "hcquZkFbTSN9W0whGiNUA5ZRBVbpkYa+BmEUN08dpvdo7atfbCagVaNCZvZ9595xmtuM3fCntIwg+aAGBvTXFw==",
    },
  ];

  it.each(vectors)("is tm2's sign-data document, which Adena signs: $data", async ({ data, payload, signature }) => {
    const text = signDataText({
      chainId: "gnoland-1",
      signer: test1,
      data,
      origin: "https://gno.land",
      purpose: "auth/SignIn",
    });
    expect(text).toBe(payload);
    expect(await signedBy(test1, text, test1PubKey, signature)).toBe(true);
  });

  it("names the device's key on one line, and costs nothing", () => {
    const text = walletSignInText("g1device", 1_765_720_800);
    expect(text).toBe(
      "Sign in to King of the Mine: the game key g1device of this device plays for this wallet. 2025-12-14T14:00:00Z. No transaction, no fee.",
    );
    expect(text).not.toContain("\n"); // a Ledger signs no line break
  });
});

describe("sign-in with a wallet", () => {
  it("is free and off chain: the key that sends the wallet's signature plays for the wallet", async () => {
    const service = wallets();
    const alice = await key(1);
    const phone = await key(2);
    expect(await service.connect(phone.address, await proof(alice, phone.address))).toEqual({ wallet: alice.address });
    expect(service.walletOf(phone.address)).toBe(alice.address);
    expect(service.chainAddressOf(phone.address)).toBe(alice.address); // on chain, the wallet itself
    expect(service.chainAddressOf("g1guest")).toBe("g1guest");
    expect(service.homeOf(phone.address)).toBe(phone.address); // its first key keeps its progress

    // Another device of the same wallet shares that home.
    const laptop = await key(3);
    await service.connect(laptop.address, await proof(alice, laptop.address));
    expect(service.homeOf(laptop.address)).toBe(phone.address);
    // Signing in again changes nothing.
    await service.connect(laptop.address, await proof(alice, laptop.address));
    expect(service.walletOf(laptop.address)).toBe(alice.address);
  });

  it("refuses what the wallet did not sign for this key, this page and this time", async () => {
    const service = wallets();
    const alice = await key(1);
    const mallory = await key(4);
    const phone = await key(2);
    const signed = await proof(alice, phone.address);

    // A signature for another key, by another wallet, or for another page.
    const other = await key(3);
    await expect(service.connect(other.address, signed)).rejects.toThrow(Forbidden);
    await expect(service.connect(phone.address, { ...signed, wallet: mallory.address })).rejects.toThrow(Forbidden);
    await expect(
      service.connect(phone.address, await proof(alice, phone.address, { origin: "https://evil.example" })),
    ).rejects.toThrow(new Forbidden(`sign in from ${app}`));
    // In development the page may be elsewhere, but the wallet signs for it all the same.
    const tablet = await key(5);
    const dev = await proof(alice, tablet.address, { origin: "http://localhost:5174" });
    await expect(wallets(true).connect(tablet.address, { ...dev, origin: app })).rejects.toThrow(Forbidden);
    expect(await wallets(true).connect(tablet.address, dev)).toEqual({ wallet: alice.address });

    // An old signature, or not a wallet.
    now += 3600;
    await expect(service.connect(phone.address, signed)).rejects.toThrow(Invalid);
    await expect(service.connect(phone.address, { ...signed, wallet: "nope" })).rejects.toThrow(Invalid);
    expect(store.get(`wallet-key/${phone.address}`)).toBeNull();
  });

  it("needs a fresh key: not an email account's, another wallet's, or one the chain knows", async () => {
    const service = wallets();
    const alice = await key(1);
    const bob = await key(4);
    const phone = await key(2);
    await service.connect(phone.address, await proof(alice, phone.address));
    await expect(service.connect(phone.address, await proof(bob, phone.address))).rejects.toThrow(DomainError);

    const emailKey = await key(5);
    store.set(`key/${emailKey.address}`, "e@example.com");
    await expect(service.connect(emailKey.address, await proof(alice, emailKey.address))).rejects.toThrow(DomainError);

    const old = await key(6);
    owner.set(old.address, 8); // a key bound on chain before
    await expect(service.connect(old.address, await proof(alice, old.address))).rejects.toThrow(DomainError);
  });

  it("keeps the progress of the guest who signs in, once; a wallet that played on chain keeps its player's", async () => {
    const service = wallets();
    const guest = await key(7);
    const handover = async (device: string) => ({
      address: guest.address,
      pubKey: guest.pubKey,
      signature: await guest.sign(guestHandoverText(guest.address, device, now)),
    });
    const alice = await key(1);
    const phone = await key(2);
    await service.connect(phone.address, {
      ...(await proof(alice, phone.address)),
      guest: await handover(phone.address),
    });
    expect(service.homeOf(phone.address)).toBe(guest.address);

    // The same guest is no second account's home.
    const bob = await key(4);
    const tablet = await key(3);
    await service.connect(tablet.address, {
      ...(await proof(bob, tablet.address)),
      guest: await handover(tablet.address),
    });
    expect(service.homeOf(tablet.address)).toBe(tablet.address);

    // A handover the guest did not sign is refused.
    const carol = await key(5);
    const laptop = await key(6);
    const forged = { ...(await handover(phone.address)) }; // signed for another key
    await expect(
      service.connect(laptop.address, { ...(await proof(carol, laptop.address)), guest: forged }),
    ).rejects.toThrow(Forbidden);

    // A wallet with a player on chain (signed in with a transaction before): Homes finds its home there.
    const dave = await key(8);
    owner.set(dave.address, 12);
    const desk = await key(9);
    await service.connect(desk.address, await proof(dave, desk.address));
    expect(service.homeOf(desk.address)).toBe("");
    expect(service.chainAddressOf(desk.address)).toBe(dave.address);
  });
});
