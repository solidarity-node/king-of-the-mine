// Sign-in by email, with a magic link. The player
// types their email; the server sends a link; opening it on any device gives
// that device a fresh key, which the server notes as a key of the email's
// account. Signing in writes nothing on chain, so it costs nothing: the key
// is bound to the account's player on chain, with BindAddress (which marks
// the player Verified: an email player is ranked), at its first action that
// needs the chain: the result of its first match, a save of the card, or a
// purchase. Until then, the server answers for the key with the account's
// player.
//
// The email stays in the server's store, never on chain. A guest who
// signs up keeps their progress: their guest player becomes the player of
// the email, and the guest's key the home of the account's progress kept on
// this server (homes.ts), even when the guest never played on chain.

import { createHash, randomBytes } from "node:crypto";
import type { KeyValueStorage } from "@kingofthemine/core";
import { DomainError, Invalid, LimitReached, Unavailable } from "../errors.ts";
import { type MailService, sendEmail } from "../mail.ts";
import { isNumber, isString, objectOf, optional, parseJson } from "../shape.ts";

/** What the accounts need from the chain. */
export interface AccountsChain {
  playerIdOf(address: string): Promise<number | null>;
  /** 0 for a wallet, 1 for a guest key, 2 for a bot key. */
  markOf(address: string): Promise<number>;
  /** Marks a fresh key as a guest key and binds it to the chain's player `chainPlayerId` (0: a new player); returns the player's id. */
  bind(chainPlayerId: number, address: string): Promise<number>;
}

export interface AccountDeps {
  store: KeyValueStorage;
  chain: AccountsChain;
  /** Sends the sign-in link to an email. */
  send: (email: string, link: string) => Promise<void>;
  /** The app's address, where the link leads. */
  appUrl: string;
  clock?: () => number;
}

interface Pending {
  email: string;
  /** The address that asked for the link: a guest whose progress the new account keeps. */
  from: string;
  expires: number;
}

interface Account {
  /** The account's player on chain; 0 until one of its keys is first bound. */
  chainPlayerId: number;
  /** An address the chain knows for that player, to read what it owns; "" until there is one. */
  chainAddress?: string;
  /** The key under which the server keeps the account's progress (homes.ts): the guest it kept, or its first key. May be absent in stored accounts. */
  home?: string;
  createdAt: number;
}

const isPending = objectOf({ email: isString, from: isString, expires: isNumber });
const isAccount = objectOf({
  chainPlayerId: isNumber,
  chainAddress: optional(isString),
  home: optional(isString),
  createdAt: isNumber,
});

/** A key of an account that the chain does not know yet: its first action binds it. */
export interface PendingKey {
  email: string;
  /** The account's player on chain, 0 when it has none yet. */
  chainPlayerId: number;
  /** An address the chain knows for that player, "" when it has none yet. */
  chainAddress: string;
  /** Where the server keeps the account's progress (homes.ts): the guest it kept or its first key, else the address the chain knows; "" when none. */
  home: string;
}

const guestMark = 1;
/** A sign-in link works for 15 minutes, once. */
const linkLife = 15 * 60;
/** At most 3 links per email in 15 minutes. */
const linksPerEmail = 3;

/** The email as the server keeps it, or null when it is not one. */
export function normalizeEmail(raw: unknown): string | null {
  const email = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

/** An email shown in the server's logs: "a***@example.com". */
export const maskEmail = (email: string) => email.replace(/^(.)[^@]*/, "$1***");

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export class EmailAccounts {
  private sentAt = new Map<string, number[]>();
  /** The binds under way, by email: two keys of a new account must not make two players. */
  private binding = new Map<string, Promise<unknown>>();

  constructor(private readonly deps: AccountDeps) {}

  private now() {
    return this.deps.clock?.() ?? Math.floor(Date.now() / 1000);
  }

  /** Sends a sign-in link to an email, asked by the device at `from`. */
  async start(from: string, rawEmail: unknown): Promise<{ link: string }> {
    const email = normalizeEmail(rawEmail);
    if (!email) throw new Invalid("this is not an email address");
    const now = this.now();
    const recent = (this.sentAt.get(email) ?? []).filter((sentAt) => sentAt > now - linkLife);
    if (recent.length >= linksPerEmail) {
      throw new LimitReached("too many links for this email; try again in a few minutes");
    }
    const token = randomBytes(24).toString("base64url");
    const pending: Pending = { email, from, expires: now + linkLife };
    this.deps.store.set(`signin/${hash(token)}`, JSON.stringify(pending));
    const link = `${this.deps.appUrl}/?signin=${token}`;
    try {
      await this.deps.send(email, link);
    } catch (err) {
      // The player sees why in plain words; the log keeps the mail service's own answer.
      console.error(`sign-in: the link for ${maskEmail(email)} could not be sent:`, err);
      throw new Unavailable("we could not send the email right now; try again in a few minutes");
    }
    this.sentAt.set(email, [...recent, now]);
    return { link };
  }

  /**
   * Finishes a sign-in: the device's fresh key `address` becomes a key of the
   * email's account, created on the first sign-in. Nothing goes on chain.
   * Returns the email.
   */
  async finish(address: string, token: unknown): Promise<{ email: string }> {
    const key = `signin/${hash(String(token ?? ""))}`;
    const raw = this.deps.store.get(key);
    const pending: Pending | null = raw ? parseJson(raw, isPending, "sign-in link") : null;
    if (!pending || pending.expires < this.now()) {
      if (raw) this.deps.store.remove(key);
      throw new Invalid("this link has expired or was already used; ask for a new one");
    }
    const { chain, store } = this.deps;
    if ((await chain.playerIdOf(address)) !== null) throw new DomainError("sign in from a fresh key");

    const accountKey = `account/${pending.email}`;
    if (!store.get(accountKey)) {
      // A guest who signs up keeps their progress, unless their player already belongs to an email.
      const account: Account = { chainPlayerId: 0, chainAddress: "", home: address, createdAt: this.now() };
      const guest = await chain.playerIdOf(pending.from);
      if (guest !== null && (await chain.markOf(pending.from)) === guestMark && !store.get(`player-email/${guest}`)) {
        account.chainPlayerId = guest;
        account.chainAddress = pending.from;
        account.home = pending.from;
        store.set(`player-email/${guest}`, pending.email);
      } else if (guest === null && !store.get(`key/${pending.from}`) && !store.get(`guest-email/${pending.from}`)) {
        // A guest who never played on chain (only the story, say) keeps the progress the server holds.
        account.home = pending.from;
      }
      if (account.home === pending.from) store.set(`guest-email/${pending.from}`, pending.email);
      store.set(accountKey, JSON.stringify(account));
    }
    store.set(`key/${address}`, pending.email);
    // The link is used up only once the sign-in is done: a chain that does not answer leaves it valid.
    store.remove(key);
    return { email: pending.email };
  }

  /** The account of a key the chain does not know yet, or null: a guest's key, or a key already bound. */
  pendingOf(address: string): PendingKey | null {
    const email = this.deps.store.get(`key/${address}`);
    if (!email) return null;
    const account = this.account(email);
    return {
      email,
      chainPlayerId: account?.chainPlayerId ?? 0,
      chainAddress: account?.chainAddress ?? "",
      home: account?.home || account?.chainAddress || "",
    };
  }

  /**
   * The email of the account a key belongs to, or null for a guest or a
   * wallet: a key not bound yet names it, a bound one through its player on
   * chain. For the support page, where the team answers.
   */
  emailOf(address: string, chainPlayerId: number | null): string | null {
    const pending = this.deps.store.get(`key/${address}`);
    if (pending) return pending;
    return chainPlayerId ? this.deps.store.get(`player-email/${chainPlayerId}`) : null;
  }

  /** Notes that the chain bound `address` to its player `chainPlayerId`: the key is no longer pending. */
  bound(address: string, chainPlayerId: number) {
    const email = this.deps.store.get(`key/${address}`);
    if (!email) return;
    const account = this.account(email);
    if (account) {
      if (account.chainPlayerId === 0) {
        account.chainPlayerId = chainPlayerId;
        this.deps.store.set(`player-email/${chainPlayerId}`, email);
      }
      if (!account.chainAddress) account.chainAddress = address;
      this.deps.store.set(`account/${email}`, JSON.stringify(account));
    }
    this.deps.store.remove(`key/${address}`);
  }

  /**
   * Binds a pending key to its account's player on chain, before an action
   * that needs it there (a save of the card, a purchase). Does nothing for a
   * key that is not pending. Returns the player's id, or null.
   */
  async ensureBound(address: string): Promise<number | null> {
    const first = this.pendingOf(address);
    if (!first) return null;
    // One bind at a time per account: the second key of a new account joins
    // the player the first one made.
    const before = this.binding.get(first.email) ?? Promise.resolve();
    const run = before
      .catch(() => undefined)
      .then(async () => {
        const pending = this.pendingOf(address);
        if (!pending) return (await this.deps.chain.playerIdOf(address)) ?? null;
        const id = await this.deps.chain.bind(pending.chainPlayerId, address);
        this.bound(address, id);
        return id;
      });
    this.binding.set(first.email, run);
    try {
      return await run;
    } finally {
      if (this.binding.get(first.email) === run) this.binding.delete(first.email);
    }
  }

  private account(email: string): Account | null {
    const raw = this.deps.store.get(`account/${email}`);
    return raw ? parseJson(raw, isAccount, "account") : null;
  }
}

/**
 * Sends sign-in links with the email service when there is one;
 * otherwise only writes them to the server's log, for local development.
 */
export function mailer(cfg: { service?: MailService; from?: string }): (email: string, link: string) => Promise<void> {
  return async (email, link) => {
    if (!cfg.service) {
      console.log(`sign-in link for ${maskEmail(email)}: ${link}`);
      return;
    }
    await sendEmail(cfg.service, cfg.from, {
      to: email,
      subject: "Your King of the Mine sign-in link",
      text: `Open this link to sign in to King of the Mine. It works for 15 minutes, once.\n\n${link}\n\nIf you did not ask for it, ignore this email.`,
      html: `<p>Open this link to sign in to King of the Mine. It works for 15 minutes, once.</p><p><a href="${link}">Sign in to King of the Mine</a></p><p>If you did not ask for it, ignore this email.</p>`,
    });
  };
}
