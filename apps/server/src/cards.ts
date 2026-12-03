// The miner's card: a player who signed in saves
// their name (SetName in r/players) and their avatar (SetAvatar in
// clickerwars/v1) themselves, in one transaction signed by the key of their
// device. The server only helps: it says whether a name is free, and sends
// the key the little GNOT the transaction costs when it is low.

import type { NameCheck, PlayerCard } from "@clickerwars/core";

/** The longest name the server asks the chain about; names have 16 characters at most. */
const longest = 40;

/**
 * Whether a player can take a name: the rules of r/players (ValidateName),
 * then whether another player holds it (NameOwner). read evaluates an
 * expression in r/players and returns its values as [literal, type].
 */
export async function checkName(read: (expression: string) => Promise<Array<[string, string]>>, name: string, me: number | null): Promise<NameCheck> {
  const quoted = JSON.stringify(name.slice(0, longest)); // a JSON string is a valid Go string literal
  const [reason] = await read(`ValidateName(${quoted})`);
  const why = reason ? JSON.parse(reason[0]) as string : "";
  if (why) return { ok: false, reason: sentence(why.replace(/^players: /, "")) };
  const [owner, held] = await read(`NameOwner(${quoted})`);
  if (held?.[0] === "true" && Number(owner?.[0]) !== me) return { ok: false, reason: "Another player has this name" };
  return { ok: true, reason: "" };
}

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export interface TopUpDeps {
  /** The ugnot an address holds. */
  balance(address: string): Promise<number>;
  /** Sends ugnot from the server key. */
  send(address: string, ugnot: number): Promise<void>;
  clock?: () => number;
}

/**
 * What the next save of a card may need on the key, in ugnot, measured on
 * gnodev on 1 December: the fee of the 20 M gas asked (0.02 GNOT) and the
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
 * most budgetPerDay ugnot a day, whatever happens (the review of 1 December).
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
    let p = this.running.get(address);
    if (!p) {
      p = this.run(address, needs).finally(() => this.running.delete(address));
      this.running.set(address, p);
    }
    return p;
  }

  private async run(address: string, needs: number): Promise<{ sent: number; balance: number }> {
    const balance = await this.deps.balance(address).catch(() => 0);
    if (balance >= needs) return { sent: 0, balance };
    const now = (this.deps.clock ?? Date.now)();
    const recent = (this.sent.get(address) ?? []).filter((t) => now - t < 24 * 3600_000);
    if (recent.length >= this.perDay) throw new TopUpRefused("you saved your card many times today; try again tomorrow");
    const amount = needs - balance;
    // The day's budget is taken before the send, so that requests at the same time cannot all pass.
    this.given = this.given.filter((g) => now - g.at < 24 * 3600_000);
    if (this.given.reduce((n, g) => n + g.ugnot, 0) + amount > this.budgetPerDay) {
      throw new TopUpRefused("the game has sent all the GNOT it gives for cards today; try again tomorrow");
    }
    const gift = { at: now, ugnot: amount };
    this.given.push(gift);
    try {
      await this.deps.send(address, amount);
    } catch (err) {
      this.given = this.given.filter((g) => g !== gift);
      throw err;
    }
    this.sent.set(address, [...recent, now]);
    return { sent: amount, balance: needs };
  }
}

export class TopUpRefused extends Error {}
