// Sessions on the game server. A device proves once which address its key
// holds, by signing sessionMessage(address, at); the server hands back a
// random token that its moves carry after that. Tokens live in the server's
// store, never on chain.

import { encodeSecp256k1Pubkey, pubkeyToAddress } from "@cosmjs/amino";
import { Secp256k1, Secp256k1Signature, sha256 } from "@cosmjs/crypto";
import { randomBytes } from "node:crypto";
import { base64ToBytes, sessionMessage, utf8, type KeyValueStorage } from "@kingofthemine/core";
import { Unauthenticated } from "../errors.ts";
import { isNumber, isString, objectOf, parseJson } from "../shape.ts";

/** A gno.land address: g1, then 38 letters and digits of bech32 (no 1, b, i or o). */
export const addressPattern = /^g1[02-9ac-hj-np-z]{38}$/;

/** A signed session text is accepted this long, in seconds, either side of the server's clock. */
export const maxSkew = 300;
/** A session lasts 30 days; the device opens a new one when it expires. */
const sessionLength = 30 * 24 * 3600;

const isStored = objectOf({ address: isString, expires: isNumber });
type Stored = { address: string; expires: number };

export class Sessions {
  constructor(
    private readonly store: KeyValueStorage,
    private readonly clock: () => number = () => Math.floor(Date.now() / 1000),
  ) {}

  /** Opens a session for a signed request; returns its token and address. Throws Unauthenticated with the reason it is refused. */
  async open(body: Record<string, unknown>): Promise<{ token: string; address: string }> {
    const address = String(body.address ?? "");
    const at = Number(body.at);
    if (!addressPattern.test(address)) throw new Unauthenticated("invalid address");
    if (!Number.isInteger(at) || Math.abs(this.clock() - at) > maxSkew) {
      throw new Unauthenticated("the device clock is off: set it to the right time and reload");
    }
    if (!(await signedBy(address, sessionMessage(address, at), body.pubKey, body.signature))) {
      throw new Unauthenticated("the session is not signed by this address");
    }
    const token = randomBytes(24).toString("base64url");
    const stored: Stored = { address, expires: this.clock() + sessionLength };
    this.store.set(`session/${token}`, JSON.stringify(stored));
    return { token, address };
  }

  /** The address behind a bearer token, or null when it is unknown or expired. */
  addressOf(authorization: string | undefined): string | null {
    const token = authorization?.match(/^Bearer ([A-Za-z0-9_-]{16,64})$/)?.[1];
    if (!token) return null;
    const raw = this.store.get(`session/${token}`);
    if (!raw) return null;
    const stored = parseJson(raw, isStored, "session");
    if (stored.expires < this.clock()) {
      this.store.remove(`session/${token}`);
      return null;
    }
    return stored.address;
  }
}

/** Whether `signature` (base64 r ‖ s) signs `text` with the key behind `address`. */
export async function signedBy(address: string, text: string, pubKey: unknown, signature: unknown): Promise<boolean> {
  try {
    const pub = base64ToBytes(String(pubKey ?? ""));
    const sig = base64ToBytes(String(signature ?? ""));
    if (sig.length !== 64) return false;
    const compressed = pub.length === 65 ? Secp256k1.compressPubkey(pub) : pub;
    if (pubkeyToAddress(encodeSecp256k1Pubkey(compressed), "g") !== address) return false;
    return await Secp256k1.verifySignature(Secp256k1Signature.fromFixedLength(sig), sha256(utf8.encode(text)), pub);
  } catch {
    return false;
  }
}
