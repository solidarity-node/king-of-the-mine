// The miner's card: who a player is on chain,
// their level and their look. A player who signed in chooses their name and
// their avatar in the app, and the server saves them on chain in one
// transaction it signs and pays: their first name (SetNameFor in game/v1),
// from nameLevel, then a new name only for diamonds (RenameFor in shop/v1),
// and their avatar (SetAvatarFor in game/v1). The player's key sends nothing,
// so the server never sends it GNOT. A key of a wallet signed in off chain
// saves under its wallet's address.

import {
  type CallResult,
  type CardSave,
  messageOf,
  type NameCheck,
  type PlayerCard,
  type PlayerLook,
  type RealmCall,
} from "@kingofthemine/core";
import type { EmailAccounts } from "../accounts/accounts.ts";
import type { ChainIds } from "../accounts/chainIds.ts";
import type { WalletAccounts } from "../accounts/wallets.ts";
import type { ServerKey } from "../chain/serverKey.ts";
import { DomainError, Forbidden, Invalid, LimitReached, NotFound, Unavailable } from "../errors.ts";
import { avatarLevels, nameLevel } from "../game/unlocks.ts";
import type { RateLimit } from "../http/limits.ts";
import { nameRule, validName } from "../players/names.ts";
import type { Profiles } from "../players/profiles.ts";
import type { Rankings } from "../players/ranking.ts";
import type { XpCarry } from "../players/xpCarry.ts";
import type { Challenges } from "../progress/challenges.ts";
import { isString, parseJson } from "../shape.ts";
import type { Shop } from "../shop/shop.ts";

/** The longest name the server asks the chain about; names have 16 characters at most. */
const longest = 40;

/**
 * Whether a player can take a name: the rules of r/players (ValidateName),
 * then whether another player holds it (NameOwner). read evaluates an
 * expression in r/players and returns its values as [literal, type].
 */
export async function checkName(
  read: (expression: string) => Promise<Array<[string, string]>>,
  name: string,
  me: number | null,
): Promise<NameCheck> {
  const quoted = JSON.stringify(name.slice(0, longest)); // a JSON string is a valid Go string literal
  const [reason] = await read(`ValidateName(${quoted})`);
  // The reason comes as a Go string literal, which reads as JSON.
  const why = reason ? parseJson(reason[0], isString, "ValidateName") : "";
  if (why) return { ok: false, reason: sentence(why.replace(/^players: /, "")), cost: 0 };
  const [owner, held] = await read(`NameOwner(${quoted})`);
  if (held?.[0] === "true" && Number(owner?.[0]) !== me) {
    return { ok: false, reason: "Another player has this name", cost: 0 };
  }
  return { ok: true, reason: "", cost: 0 };
}

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export interface CardDeps {
  chainIds: Pick<ChainIds, "of">;
  rankings: Pick<Rankings, "card" | "forget" | "forgetCard">;
  accounts: Pick<EmailAccounts, "pendingOf" | "ensureBound">;
  wallets: Pick<WalletAccounts, "walletOf">;
  profiles: Pick<Profiles, "get">;
  challenges: Pick<Challenges, "look" | "learn" | "addressOf">;
  shop: Pick<Shop, "decorations" | "renameQuote">;
  xpCarry: Pick<XpCarry, "carry">;
  serverKey: Pick<ServerKey, "connected">;
  /** What costs the server GNOT here (a key bound, a card saved) happens a few times a day per network. */
  savesByNetwork: Pick<RateLimit, "take" | "giveBack">;
  /** The player of a key on chain, without the email accounts (ChainReader.playerIdOf). */
  playerIdOnChain(address: string): Promise<number | null>;
  /** Evaluates an expression in r/players; returns its values as [literal, type]. */
  readPlayers(expression: string): Promise<Array<[string, string]>>;
  /** Sends calls in one transaction signed and paid by the server key; each call names its realm. */
  send(calls: RealmCall[]): Promise<CallResult>;
  /** The realms of the calls: game/v1 and shop/v1. */
  gamePath: string;
  shopPath: string;
}

/** A card as the app shows it, with the look of its player; card null for a guest the chain has not seen yet. */
export interface CardView {
  card: PlayerCard | null;
  look: PlayerLook | null;
}

export class Cards {
  constructor(private readonly deps: CardDeps) {}

  /**
   * The card of the player on chain `of`, or the caller's own when null. The
   * caller's card shows the level the server counted, and an email account
   * as ranked before its key is bound. Fresh reads the chain again.
   */
  async card(me: string, of: number | null, fresh: boolean): Promise<CardView> {
    const { accounts, challenges, chainIds, profiles, rankings, wallets } = this.deps;
    const mine = of === null;
    try {
      const id = mine ? await chainIds.of(me) : of;
      if (id === null) {
        // A new email or wallet account has no player on chain until its first action: an empty card it can fill.
        if (accounts.pendingOf(me) || wallets.walletOf(me)) {
          return { card: { ...(await rankings.card(0)), ranked: true }, look: this.look(me) };
        }
        return { card: null, look: this.look(me) }; // a guest the chain has not seen yet
      }
      if (mine) challenges.learn(id, me);
      if (fresh) rankings.forgetCard(id);
      let card = await rankings.card(id);
      // An email account is ranked once its key is bound, at its first action on chain.
      if (mine && accounts.pendingOf(me)) card = { ...card, ranked: true };
      // The chain gets the experience of the unranked matches later: a player sees on their card the level the server counted.
      const counted = mine ? profiles.get(me) : null;
      if (counted && counted.xp > card.xp) card = { ...card, ...counted };
      if (!mine && card.since === 0) throw new NotFound("no such player");
      const owner = mine ? me : challenges.addressOf(id);
      return { card, look: owner ? this.look(owner) : null };
    } catch (err) {
      if (err instanceof DomainError) throw err;
      console.warn("card:", messageOf(err));
      throw new Unavailable("the card cannot be read right now; try again in a moment");
    }
  }

  /**
   * Whether the caller can take a name: the rules of the chain, then their
   * level for a first name, or the diamonds a new one costs.
   */
  async checkName(me: string, name: string): Promise<NameCheck> {
    const id = await this.deps.chainIds.of(me);
    const check = await checkName((expression) => this.deps.readPlayers(expression), name, id);
    if (!check.ok) return check;
    const current = id === null ? "" : (await this.deps.rankings.card(id).catch(() => null))?.name;
    if (current === undefined) return { ok: false, reason: "The name cannot be checked right now", cost: 0 };
    if (current === "") {
      return this.deps.profiles.get(me).level < nameLevel
        ? { ok: false, reason: `Reach level ${nameLevel} to choose your name`, cost: 0 }
        : check;
    }
    if (name === current) return check;
    const quote = await this.deps.shop.renameQuote(me);
    if (!quote) return { ok: false, reason: "The price of a new name cannot be read right now", cost: 0 };
    if (quote.price === 0) return { ok: false, reason: "New names are not for sale right now", cost: 0 };
    if (quote.diamonds < quote.price) {
      return {
        ok: false,
        reason: `A new name costs ${quote.price} diamonds; you have ${quote.diamonds}`,
        cost: quote.price,
      };
    }
    return { ...check, cost: quote.price };
  }

  /**
   * Saves the caller's name and avatar on chain, from the network `ip`: binds
   * the key of an email account to its player, carries the experience gained
   * off chain, which game/v1 checks (and which makes the player of a wallet
   * signed in off chain), then sends what changed in one transaction the
   * server signs and pays. A first name needs nameLevel; a new name costs
   * the player's diamonds, which shop/v1 takes.
   */
  async save(me: string, ip: string, change: { name?: string; avatar?: number }): Promise<CardSave> {
    const { accounts, gamePath, rankings, savesByNetwork, serverKey, shop, shopPath, wallets, xpCarry } = this.deps;
    if (change.name !== undefined && !validName(change.name)) throw new Invalid(nameRule);
    if (
      change.avatar !== undefined &&
      !(Number.isInteger(change.avatar) && avatarLevels[change.avatar] !== undefined)
    ) {
      throw new Invalid("unknown avatar");
    }
    if (!serverKey.connected) throw new Unavailable("the chain cannot be reached right now");
    if (!savesByNetwork.take(ip)) {
      throw new LimitReached("many cards were saved from this network today; try again tomorrow");
    }
    let spent = false;
    try {
      if (accounts.pendingOf(me)) {
        await accounts.ensureBound(me);
        spent = true;
        rankings.forget();
      }
      // A key of a wallet signed in off chain saves under its wallet.
      const at = wallets.walletOf(me) ?? me;
      let id = await this.deps.playerIdOnChain(at);
      if (id === null && at !== me) {
        // The chain makes a wallet's player with its first experience carried there.
        await xpCarry.carry(me);
        id = await this.deps.playerIdOnChain(at);
        if (id === null) throw new Forbidden("finish a match first, then save your card");
        spent = true;
        rankings.forget();
      }
      const card = id === null ? null : await rankings.card(id);
      if (id === null || !card?.ranked) throw new Forbidden("sign in to choose a name and an avatar");
      const level = this.deps.profiles.get(me).level;
      const calls: RealmCall[] = [];
      if (change.name !== undefined && change.name !== card.name) {
        if (card.name === "") {
          if (level < nameLevel) throw new Forbidden(`reach level ${nameLevel} to choose your name`);
          calls.push({ pkgPath: gamePath, func: "SetNameFor", args: [at, change.name] });
        } else {
          const quote = await shop.renameQuote(me);
          if (!quote) throw new Unavailable("the price of a new name cannot be read right now");
          if (quote.price === 0) throw new Forbidden("new names are not for sale right now");
          if (quote.diamonds < quote.price) {
            throw new Forbidden(`a new name costs ${quote.price} diamonds; you have ${quote.diamonds}`);
          }
          calls.push({ pkgPath: shopPath, func: "RenameFor", args: [at, change.name] });
        }
      }
      if (change.avatar !== undefined && change.avatar !== card.avatar) {
        const need = avatarLevels[change.avatar] ?? 1;
        if (level < need) throw new Forbidden(`reach level ${need} for this avatar`);
        calls.push({ pkgPath: gamePath, func: "SetAvatarFor", args: [at, String(change.avatar)] });
      }
      if (calls.length === 0) throw new Invalid("nothing to save: the card is the same");
      // game/v1 checks the level of a first name and of an avatar on chain.
      await xpCarry.carry(me);
      rankings.forgetCard(id);
      spent = true;
      const res = await refused(this.deps.send(calls));
      rankings.forgetCard(id);
      return { height: res.height };
    } finally {
      // A save that cost the server nothing does not count.
      if (!spent) savesByNetwork.giveBack(ip);
    }
  }

  /** A player's frame, title and medals, with the card's background from the shop. */
  private look(address: string): PlayerLook {
    const background = this.deps.shop.decorations(address).card;
    return { ...this.deps.challenges.look(address), ...(background ? { background } : {}) };
  }
}

/** Sends a card's transaction; a refusal of a realm comes back in its own words, as a 403. */
async function refused(call: Promise<CallResult>): Promise<CallResult> {
  try {
    return await call;
  } catch (err) {
    const refusal = messageOf(err).match(/(?:players|game|shop): ([^"\n]+)/);
    if (refusal) throw new Forbidden(refusal[1]!.trim());
    throw err;
  }
}
