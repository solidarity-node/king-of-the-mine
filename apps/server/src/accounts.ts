// Sign-in by email, with a magic link. The player
// types their email; the server sends a link; opening it on any device binds
// a fresh key of that device to the player of the email, on chain, with
// BindAddress, which marks the player Verified: an email player is ranked.
//
// The email stays in the server's store, never on chain. A guest who
// signs up keeps their progress: their guest player becomes the player of
// the email.

import { createHash, randomBytes } from "node:crypto";
import type { KeyValueStorage } from "@clickerwars/core";

/** What the accounts need from the chain. */
export interface AccountChain {
  playerIdOf(address: string): Promise<number | null>;
  /** 0 for a wallet, 1 for a guest key, 2 for a bot key. */
  markOf(address: string): Promise<number>;
  /** Marks a fresh key as a guest key and binds it to chain player `playerId` (0: a new player); returns the player's id. */
  bind(playerId: number, address: string): Promise<number>;
}

export interface AccountDeps {
  store: KeyValueStorage;
  chain: AccountChain;
  /** Sends the sign-in link to an email. */
  send: (email: string, link: string) => Promise<void>;
  /** The app's address, where the link leads. */
  appUrl: string;
  clock?: () => number;
}

type Result<T> = T | { error: string; status: number };

interface Pending {
  email: string;
  /** The address that asked for the link: a guest whose progress the new account keeps. */
  from: string;
  expires: number;
}

interface Account {
  chainPlayerId: number;
  createdAt: number;
}

const guestMark = 1;
/** A sign-in link works for 15 minutes, once. */
const linkLife = 15 * 60;
/** At most 3 links per email in 15 minutes. */
const linksPerEmail = 3;

/** The email as the server keeps it, or null when it is not one. */
export function normalizeEmail(raw: unknown): string | null {
  const email = String(raw ?? "").trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

/** An email shown in the server's logs: "a***@example.com". */
export const maskEmail = (email: string) => email.replace(/^(.)[^@]*/, "$1***");

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export class EmailAccounts {
  private sentAt = new Map<string, number[]>();

  constructor(private readonly deps: AccountDeps) {}

  private now() {
    return this.deps.clock?.() ?? Math.floor(Date.now() / 1000);
  }

  /** Sends a sign-in link to an email, asked by the device at `from`. */
  async start(from: string, rawEmail: unknown): Promise<Result<{ link: string }>> {
    const email = normalizeEmail(rawEmail);
    if (!email) return { error: "this is not an email address", status: 400 };
    const t = this.now();
    const recent = (this.sentAt.get(email) ?? []).filter((x) => x > t - linkLife);
    if (recent.length >= linksPerEmail) return { error: "too many links for this email; try again in a few minutes", status: 429 };
    const token = randomBytes(24).toString("base64url");
    const pending: Pending = { email, from, expires: t + linkLife };
    this.deps.store.set(`signin/${hash(token)}`, JSON.stringify(pending));
    const link = `${this.deps.appUrl}/?signin=${token}`;
    await this.deps.send(email, link);
    this.sentAt.set(email, [...recent, t]);
    return { link };
  }

  /**
   * Finishes a sign-in: the device's fresh key `address` joins the player of
   * the email, created on the first sign-in. Returns the email.
   */
  async finish(address: string, token: unknown): Promise<Result<{ email: string }>> {
    const key = `signin/${hash(String(token ?? ""))}`;
    const raw = this.deps.store.get(key);
    const pending = raw ? (JSON.parse(raw) as Pending) : null;
    if (!pending || pending.expires < this.now()) {
      if (raw) this.deps.store.remove(key);
      return { error: "this link has expired or was already used; ask for a new one", status: 400 };
    }
    const { chain, store } = this.deps;
    if ((await chain.playerIdOf(address)) !== null) return { error: "sign in from a fresh key", status: 409 };

    const accountKey = `account/${pending.email}`;
    const saved = store.get(accountKey);
    let playerId = saved ? (JSON.parse(saved) as Account).chainPlayerId : 0;
    if (!saved) {
      // A guest who signs up keeps their progress, unless their player already belongs to an email.
      const guest = await chain.playerIdOf(pending.from);
      if (guest !== null && (await chain.markOf(pending.from)) === guestMark && !store.get(`player-email/${guest}`)) playerId = guest;
    }
    playerId = await chain.bind(playerId, address);
    // The link is used up only once the key is bound: a chain that does not answer leaves it valid.
    store.remove(key);
    if (!saved) {
      const account: Account = { chainPlayerId: playerId, createdAt: this.now() };
      store.set(accountKey, JSON.stringify(account));
      store.set(`player-email/${playerId}`, pending.email);
    }
    return { email: pending.email };
  }
}

/**
 * Sends sign-in links with Brevo when BREVO_API_KEY is set;
 * otherwise only writes them to the server's log, for local development.
 */
export function mailer(cfg: { apiKey?: string; from?: string }): (email: string, link: string) => Promise<void> {
  return async (email, link) => {
    if (!cfg.apiKey) {
      console.log(`sign-in link for ${maskEmail(email)}: ${link}`);
      return;
    }
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", "api-key": cfg.apiKey },
      body: JSON.stringify({
        sender: { name: "Clicker Wars", email: cfg.from },
        to: [{ email }],
        subject: "Your Clicker Wars sign-in link",
        textContent: `Open this link to sign in to Clicker Wars. It works for 15 minutes, once.\n\n${link}\n\nIf you did not ask for it, ignore this email.`,
        htmlContent: `<p>Open this link to sign in to Clicker Wars. It works for 15 minutes, once.</p><p><a href="${link}">Sign in to Clicker Wars</a></p><p>If you did not ask for it, ignore this email.</p>`,
      }),
    });
    if (!res.ok) throw new Error(`the email could not be sent (Brevo answered ${res.status})`);
  };
}
