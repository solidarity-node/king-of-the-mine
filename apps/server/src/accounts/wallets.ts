// Sign-in with a wallet (Adena), free. The wallet signs a short text off
// chain (SignArbitrary) that names the device's new game key; the key sends
// it to the server from its own session, and the server notes the key as a
// key of the wallet. Nothing goes on chain, so the player pays nothing and
// needs no GNOT.
//
// On chain, the wallet's player is the wallet's own address: the server
// writes the results, the experience and the card of its keys under that
// address (chainAddressOf), and the chain makes the player with the first of
// them (RecordMatch, CarryXP), paid by the server. The game keys stay on this
// server.
//
// A guest who signs in keeps their progress, as with an email: the guest key
// signs that it hands its progress over, and becomes the home of the
// wallet's progress kept on this server (homes.ts).

import { encodeCharacterSet, sortedJsonStringify } from "@gnolang/tm2-js-client";
import { guestHandoverText, type KeyValueStorage, walletSignInPurpose, walletSignInText } from "@kingofthemine/core";
import { addressPattern, maxSkew, signedBy } from "../auth/auth.ts";
import { DomainError, Forbidden, Invalid } from "../errors.ts";
import { isNumber, isString, objectOf, parseJson } from "../shape.ts";

/** What the wallet accounts need from the chain. */
export interface WalletsChain {
  playerIdOf(address: string): Promise<number | null>;
  /** The chain's id, which a wallet signs with. */
  chainId(): Promise<string>;
}

export interface WalletDeps {
  store: KeyValueStorage;
  chain: WalletsChain;
  /** The app's address: a wallet signs for the page it is on, and only a signature for this one counts. */
  appUrl: string;
  /** In development the app may run at another address than appUrl. */
  dev?: boolean;
  clock?: () => number;
}

interface Wallet {
  /** The key under which the server keeps the wallet's progress (homes.ts); "" when its player was on chain already, where Homes finds it. */
  home: string;
  createdAt: number;
}

const isWallet = objectOf({ home: isString, createdAt: isNumber });

/**
 * The text a wallet signs, as tm2 lays out a sign-data document
 * (std.SignDataPayload: ADR-036, with the page's origin and the use), which
 * Adena's SignArbitrary signs since Adena 1.24. The server rebuilds it from
 * what it expects, then checks the signature against it.
 */
export function signDataText(doc: { chainId: string; signer: string; data: string; origin: string; purpose: string }) {
  return encodeCharacterSet(
    sortedJsonStringify({
      chain_id: doc.chainId,
      account_number: "0",
      sequence: "0",
      fee: { amount: [], gas: "0" },
      msgs: [
        {
          type: "sign/MsgSignData",
          value: { signer: doc.signer, data: doc.data, origin: doc.origin, purpose: doc.purpose },
        },
      ],
      memo: "",
    }),
  );
}

export class WalletAccounts {
  constructor(private readonly deps: WalletDeps) {}

  private now() {
    return this.deps.clock?.() ?? Math.floor(Date.now() / 1000);
  }

  /**
   * Signs in with a wallet: the session's fresh key `key` becomes a key of
   * the wallet that signed walletSignInText for it. Nothing goes on chain.
   * Returns the wallet's address.
   */
  async connect(key: string, body: Record<string, unknown>): Promise<{ wallet: string }> {
    const wallet = String(body.wallet ?? "");
    const at = Number(body.at);
    const origin = String(body.origin ?? "");
    if (!addressPattern.test(wallet)) throw new Invalid("this is not a wallet address");
    if (!Number.isInteger(at) || Math.abs(this.now() - at) > maxSkew) {
      throw new Invalid("the device clock is off: set it to the right time and try again");
    }
    const app = new URL(this.deps.appUrl).origin;
    if (origin !== app && !(this.deps.dev && /^https?:\/\/[^/]+$/.test(origin))) {
      throw new Forbidden(`sign in from ${app}`);
    }
    const { chain, store } = this.deps;
    const before = store.get(`wallet-key/${key}`);
    if ((before && before !== wallet) || store.get(`key/${key}`) || (await chain.playerIdOf(key)) !== null) {
      throw new DomainError("sign in from a fresh key");
    }
    const text = signDataText({
      chainId: await chain.chainId(),
      signer: wallet,
      data: walletSignInText(key, at),
      origin,
      purpose: walletSignInPurpose,
    });
    if (!(await signedBy(wallet, text, body.pubKey, body.signature))) {
      throw new Forbidden("the wallet's signature does not match this sign-in; update Adena and try again");
    }

    if (!store.get(`wallet/${wallet}`)) {
      const account: Wallet = { home: key, createdAt: this.now() };
      const guest = await this.guestOf(key, at, body.guest);
      if ((await chain.playerIdOf(wallet)) !== null) {
        account.home = ""; // a wallet that played on chain before: its home is its player's
      } else if (guest) {
        account.home = guest;
        store.set(`guest-wallet/${guest}`, wallet);
      }
      store.set(`wallet/${wallet}`, JSON.stringify(account));
    }
    store.set(`wallet-key/${key}`, wallet);
    return { wallet };
  }

  /**
   * The guest whose progress a new wallet keeps: one that signed the
   * handover to `key`, has no account, and is no other account's home yet;
   * null otherwise.
   */
  private async guestOf(key: string, at: number, raw: unknown): Promise<string | null> {
    if (typeof raw !== "object" || raw === null) return null;
    const { address, pubKey, signature } = raw as Record<string, unknown>;
    const guest = String(address ?? "");
    if (!(await signedBy(guest, guestHandoverText(guest, key, at), pubKey, signature))) {
      throw new Forbidden("the guest's signature does not match this sign-in");
    }
    const { store } = this.deps;
    const taken = [`key/${guest}`, `wallet-key/${guest}`, `guest-email/${guest}`, `guest-wallet/${guest}`];
    if (taken.some((name) => store.get(name)) || (await this.deps.chain.playerIdOf(guest)) !== null) return null;
    return guest;
  }

  /** The wallet a key plays for, or null for a key of no wallet signed in this way. */
  walletOf(key: string): string | null {
    return this.deps.store.get(`wallet-key/${key}`);
  }

  /** The address the chain knows a key by: its wallet's, for a key of a wallet; the key's own otherwise. */
  chainAddressOf(key: string): string {
    return this.walletOf(key) ?? key;
  }

  /** The home a wallet keeps for a key of it; "" otherwise. */
  homeOf(key: string): string {
    const wallet = this.walletOf(key);
    const raw = wallet ? this.deps.store.get(`wallet/${wallet}`) : null;
    return raw ? parseJson(raw, isWallet, "wallet").home : "";
  }
}
