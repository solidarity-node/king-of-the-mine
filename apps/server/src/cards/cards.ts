// The miner's card: who a player is on chain,
// their level and their look. A player who signed in saves their name
// (SetName in r/players) and their avatar (SetAvatar in game/v1)
// themselves, in one transaction signed by the key of their device. The
// server only helps: it says whether a name is free, and sends the key the
// little GNOT the transaction costs when it is low.

import { messageOf, type NameCheck, type PlayerCard, type PlayerLook } from "@kingofthemine/core";
import type { EmailAccounts } from "../accounts/accounts.ts";
import type { ChainIds } from "../accounts/chainIds.ts";
import type { ServerKey } from "../chain/serverKey.ts";
import { DomainError, Forbidden, LimitReached, NotFound, Unavailable } from "../errors.ts";
import type { RateLimit } from "../http/limits.ts";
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
  if (why) return { ok: false, reason: sentence(why.replace(/^players: /, "")) };
  const [owner, held] = await read(`NameOwner(${quoted})`);
  if (held?.[0] === "true" && Number(owner?.[0]) !== me) return { ok: false, reason: "Another player has this name" };
  return { ok: true, reason: "" };
}

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export interface TopUpDeps {
  /** The ugnot an address holds. */
  balance(address: string): Promise<number>;
  /** Sends ugnot from the server key. */
  send(address: string, ugnot: number): Promise<void>;
  /** The time, in seconds. */
  clock?: () => number;
}

/** A day, in seconds: the window of the top-ups' limits. */
const day = 24 * 3600;

/**
 * What the next save of a card may need on the key, in ugnot, measured on
 * gnodev: the fee of the 20 M gas asked (0.02 GNOT) and the
 * storage deposit, 100 ugnot a byte. A first name stores ~100 bytes in
 * r/players, packed (0.01 GNOT); a first avatar of a player who never
 * finished a match makes their profile, ~200 bytes (0.02 GNOT). A later
 * change stores almost nothing. The margin covers a page of the registry
 * that splits in two.
 */
export function saveNeeds(card: Pick<PlayerCard, "name" | "matches" | "avatar">): number {
  let needs = 30_000;
  if (card.name === "") needs += 30_000;
  if (card.matches === 0 && card.avatar < 0) needs += 30_000;
  return needs;
}

/**
 * Sends the keys of signed-in players the GNOT a save costs: up to what the
 * save needs, when they hold less, a few times a day at most. Requests for
 * the same key share one send. A key may move what it got elsewhere, and
 * every email alias makes a new account: so all the keys together get at
 * most budgetPerDay ugnot a day, whatever happens.
 */
export class TopUps {
  private sent = new Map<string, number[]>();
  private running = new Map<string, Promise<{ sent: number; balance: number }>>();
  /** Every send of the last day, all keys together: when, and how much. */
  private given: Array<{ at: number; ugnot: number }> = [];

  constructor(
    private readonly deps: TopUpDeps,
    private readonly perDay = 3,
    private readonly budgetPerDay = Number.POSITIVE_INFINITY,
  ) {}

  /** Brings the key of address up to needs ugnot. */
  topUp(address: string, needs: number): Promise<{ sent: number; balance: number }> {
    let topping = this.running.get(address);
    if (!topping) {
      topping = this.run(address, needs).finally(() => this.running.delete(address));
      this.running.set(address, topping);
    }
    return topping;
  }

  private async run(address: string, needs: number): Promise<{ sent: number; balance: number }> {
    const balance = await this.deps.balance(address).catch(() => 0);
    if (balance >= needs) return { sent: 0, balance };
    const now = this.deps.clock?.() ?? Math.floor(Date.now() / 1000);
    const recent = (this.sent.get(address) ?? []).filter((sentAt) => now - sentAt < day);
    if (recent.length >= this.perDay) {
      throw new TopUpRefused("you saved your card many times today; try again tomorrow");
    }
    const amount = needs - balance;
    // The day's budget is taken before the send, so that requests at the same time cannot all pass.
    this.given = this.given.filter((given) => now - given.at < day);
    if (this.given.reduce((sum, given) => sum + given.ugnot, 0) + amount > this.budgetPerDay) {
      throw new TopUpRefused("the game has sent all the GNOT it gives for cards today; try again tomorrow");
    }
    const gift = { at: now, ugnot: amount };
    this.given.push(gift);
    try {
      await this.deps.send(address, amount);
    } catch (err) {
      this.given = this.given.filter((given) => given !== gift);
      throw err;
    }
    this.sent.set(address, [...recent, now]);
    return { sent: amount, balance: needs };
  }
}

/** A top-up over the limits of the day (429). */
export class TopUpRefused extends LimitReached {}

export interface CardDeps {
  chainIds: Pick<ChainIds, "of">;
  rankings: Pick<Rankings, "card" | "forget" | "forgetCard">;
  accounts: Pick<EmailAccounts, "pendingOf" | "ensureBound">;
  profiles: Pick<Profiles, "get">;
  challenges: Pick<Challenges, "look" | "learn" | "addressOf">;
  shop: Pick<Shop, "decorations">;
  xpCarry: Pick<XpCarry, "carry">;
  topUps: Pick<TopUps, "topUp">;
  serverKey: Pick<ServerKey, "connected">;
  /** What costs the server GNOT here (a key bound, GNOT sent) happens a few times a day per network. */
  savesByNetwork: Pick<RateLimit, "take" | "giveBack">;
  /** The player of a key on chain, without the email accounts (ChainReader.playerIdOf). */
  playerIdOnChain(address: string): Promise<number | null>;
  /** Evaluates an expression in r/players; returns its values as [literal, type]. */
  readPlayers(expression: string): Promise<Array<[string, string]>>;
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
    const { accounts, challenges, chainIds, profiles, rankings } = this.deps;
    const mine = of === null;
    try {
      const id = mine ? await chainIds.of(me) : of;
      if (id === null) {
        // A new email account has no player on chain until its first action: an empty card it can fill.
        if (accounts.pendingOf(me)) return { card: { ...(await rankings.card(0)), ranked: true }, look: this.look(me) };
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

  /** Whether the caller can take a name. */
  async checkName(me: string, name: string): Promise<NameCheck> {
    return checkName((expression) => this.deps.readPlayers(expression), name, await this.deps.chainIds.of(me));
  }

  /**
   * Readies the caller's key, from the network `ip`, to save their card:
   * binds the key of an email account to its player, carries the
   * experience gained off chain, which SetAvatar checks, and sends
   * the GNOT the save costs.
   */
  async readySave(me: string, ip: string): Promise<{ sent: number; balance: number }> {
    const { accounts, rankings, savesByNetwork, serverKey, topUps, xpCarry } = this.deps;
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
      const id = await this.deps.playerIdOnChain(me);
      const card = id === null ? null : await rankings.card(id);
      if (id === null || !card?.ranked) throw new Forbidden("sign in to choose a name and an avatar");
      await xpCarry.carry(me);
      rankings.forgetCard(id);
      const out = await topUps.topUp(me, saveNeeds(card));
      if (out.sent > 0) spent = true;
      return out;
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
