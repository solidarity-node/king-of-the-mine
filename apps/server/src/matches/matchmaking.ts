// "Find a player": a queue that pairs players who
// asked for the same format and length. For the first seconds, players who
// can play a ranked match (signed in, level 5 or more) meet only each
// other, so that the ranking moves; then any player meets any other; at the
// end of the wait, bots fill the empty seats. Only a match of ranked players
// without a bot goes on chain and changes the ratings; every other
// match stays on the server. The queue lives in memory: a restart empties
// it, and the app asks again.

import { messageOf } from "@kingofthemine/core";
import type { Format, Length, Race } from "@kingofthemine/core";
import { Invalid } from "../errors.ts";
import { GameError } from "../game/match.ts";
import { offeredLengths, seatsOf } from "../game/rules.ts";
import { raceLocked, rankedLevel } from "../game/unlocks.ts";

export interface QueueRules {
  /** Seconds during which ranked players meet only ranked players. */
  rankedOnlyFor: number;
  /** Seconds after which bots fill the empty seats. */
  botsAfter: number;
  /** Seconds a found match stays known to its players, for the app to read it. */
  keepFound: number;
}

export const queueRules: QueueRules = { rankedOnlyFor: 15, botsAfter: 30, keepFound: 120 };

interface Waiting {
  address: string;
  format: Format;
  length: Length;
  race: Race;
  canPlayRanked: boolean;
  since: number;
}

export type QueueStatus =
  | { status: "none" }
  | { status: "waiting"; since: number; botsAt: number; format: Format; length: Length }
  | { status: "found"; matchId: number };

export interface MatchMaker {
  /** Creates a match for the first player; returns its id. */
  create(address: string, format: Format, length: Length, race: Race): number;
  /** Seats a player in a team of a match. */
  join(id: number, address: string, race: Race, team: number): void;
  /** Fills the empty seats of a match with bots. */
  fillWithBots(id: number): Promise<unknown>;
  /** Notes that a match seats only ranked players: its result goes on chain, with the ratings. */
  markOnChain(id: number): void;
  /** Whether a player plays a match already: they leave the queue (one match at a time). */
  busy(address: string): boolean;
  /** A player's level: it opens the races and the ranked matches. */
  levelOf(address: string): number;
  /** Seconds before "Find a player" takes a player again after they surrendered a ranked match; 0 when it may. */
  queueWait(address: string): number;
  /** Whether a player signed in: only they play ranked matches. */
  signedIn(address: string): Promise<boolean>;
}

export class Matchmaking {
  private waiting: Waiting[] = [];
  private found = new Map<string, { matchId: number; at: number }>();

  constructor(
    private readonly maker: MatchMaker,
    private readonly clock: () => number,
    private readonly rules: QueueRules = queueRules,
  ) {}

  /**
   * Puts a player in the queue once they may play the match they ask for: a
   * length offered, a race their level opened, no match of theirs under way,
   * no ranked match given up lately. Players signed in and at the ranked
   * level can play a ranked match: they meet each other first.
   */
  async enter(address: string, choice: { format: Format; length: Length; race: Race }): Promise<QueueStatus> {
    const { format, length, race } = choice;
    if (!offeredLengths.includes(length)) throw new Invalid("matches last 3 or 5 minutes for now");
    const level = this.maker.levelOf(address);
    const locked = raceLocked(level, race);
    if (locked) throw new GameError(locked);
    if (this.maker.busy(address)) throw new GameError("you are playing a match already: finish it first");
    const wait = this.maker.queueWait(address);
    if (wait > 0) {
      throw new GameError(`you left a ranked match: Find a player opens again in ${Math.ceil(wait / 60)} min`);
    }
    const canPlayRanked = level >= rankedLevel && (await this.maker.signedIn(address));
    return this.join(address, format, length, race, canPlayRanked);
  }

  /** Puts a player in the queue, or keeps them there with their new choice. */
  join(address: string, format: Format, length: Length, race: Race, canPlayRanked: boolean): QueueStatus {
    this.found.delete(address);
    const now = this.clock();
    const old = this.waiting.find((waiter) => waiter.address === address);
    this.waiting = this.waiting.filter((waiter) => waiter.address !== address);
    this.waiting.push({
      address,
      format,
      length,
      race,
      canPlayRanked,
      since: old && old.format === format && old.length === length ? old.since : now,
    });
    this.pair();
    return this.status(address);
  }

  leave(address: string): void {
    this.waiting = this.waiting.filter((waiter) => waiter.address !== address);
  }

  status(address: string): QueueStatus {
    const found = this.found.get(address);
    if (found) return { status: "found", matchId: found.matchId };
    const waiter = this.waiting.find((entry) => entry.address === address);
    if (!waiter) return { status: "none" };
    return {
      status: "waiting",
      since: waiter.since,
      botsAt: waiter.since + this.rules.botsAfter,
      format: waiter.format,
      length: waiter.length,
    };
  }

  /** Pairs the players who can play together, and fills with bots the seats of those who waited long enough. */
  async tick(): Promise<void> {
    // A player who started a match elsewhere leaves the queue: one match at a time.
    this.waiting = this.waiting.filter((waiter) => !this.maker.busy(waiter.address));
    this.pair();
    const now = this.clock();
    for (const [address, found] of this.found) {
      if (now - found.at > this.rules.keepFound) this.found.delete(address);
    }
    const due = this.waiting.filter((waiter) => now - waiter.since >= this.rules.botsAfter);
    const groups = new Map<string, Waiting[]>();
    for (const waiter of due) {
      const key = `${waiter.format}/${waiter.length}`;
      groups.set(key, [...(groups.get(key) ?? []), waiter]);
    }
    for (const group of groups.values()) {
      const size = seatsOf(group[0]!.format);
      for (let i = 0; i < group.length; i += size) await this.start(group.slice(i, i + size), true);
    }
  }

  /** Makes a match for every set of players who can play together now. */
  private pair() {
    const now = this.clock();
    let paired = true;
    while (paired) {
      paired = false;
      for (const waiter of this.waiting) {
        const size = seatsOf(waiter.format);
        const late = now - waiter.since >= this.rules.rankedOnlyFor;
        const mates = this.waiting.filter(
          (other) =>
            other.format === waiter.format &&
            other.length === waiter.length &&
            (other.canPlayRanked === waiter.canPlayRanked || (late && now - other.since >= this.rules.rankedOnlyFor)),
        );
        if (mates.length >= size) {
          void this.start(mates.slice(0, size), false);
          paired = true;
          break;
        }
      }
    }
  }

  /** Seats a set of waiting players in a new match: half in each team; bots fill what is left. */
  private async start(players: Waiting[], withBots: boolean) {
    this.waiting = this.waiting.filter((waiter) => !players.includes(waiter));
    const [first, ...others] = players;
    if (!first) return;
    try {
      const id = this.maker.create(first.address, first.format, first.length, first.race);
      const perTeam = seatsOf(first.format) / 2;
      for (const [i, player] of others.entries()) {
        this.maker.join(id, player.address, player.race, i + 1 < perTeam ? 0 : 1);
      }
      const full = players.length === seatsOf(first.format);
      // Only a match of ranked players, without a bot, counts for the ratings and goes on chain.
      if (full && players.every((player) => player.canPlayRanked)) this.maker.markOnChain(id);
      const now = this.clock();
      for (const player of players) this.found.set(player.address, { matchId: id, at: now });
      if (withBots && !full) await this.maker.fillWithBots(id);
    } catch (err) {
      // A seat the rules refused (a race locked since): the app asks again.
      console.warn("queue:", messageOf(err));
    }
  }
}
