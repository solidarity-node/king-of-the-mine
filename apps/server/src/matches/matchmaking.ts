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
  /** Whether the player can play a ranked match. */
  ranked: boolean;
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
  ranked(id: number): void;
  /** Whether a player plays a match already: they leave the queue (one match at a time). */
  busy?(address: string): boolean;
}

const seatsOf = (f: Format) => (f === 1 ? 4 : 2);

export class Queue {
  private waiting: Waiting[] = [];
  private found = new Map<string, { matchId: number; at: number }>();

  constructor(
    private readonly maker: MatchMaker,
    private readonly clock: () => number,
    private readonly rules: QueueRules = queueRules,
  ) {}

  /** Puts a player in the queue, or keeps them there with their new choice. */
  join(address: string, format: Format, length: Length, race: Race, ranked: boolean): QueueStatus {
    this.found.delete(address);
    const t = this.clock();
    const old = this.waiting.find((w) => w.address === address);
    this.waiting = this.waiting.filter((w) => w.address !== address);
    this.waiting.push({
      address,
      format,
      length,
      race,
      ranked,
      since: old && old.format === format && old.length === length ? old.since : t,
    });
    this.pair();
    return this.status(address);
  }

  leave(address: string): void {
    this.waiting = this.waiting.filter((w) => w.address !== address);
  }

  status(address: string): QueueStatus {
    const f = this.found.get(address);
    if (f) return { status: "found", matchId: f.matchId };
    const w = this.waiting.find((x) => x.address === address);
    if (!w) return { status: "none" };
    return {
      status: "waiting",
      since: w.since,
      botsAt: w.since + this.rules.botsAfter,
      format: w.format,
      length: w.length,
    };
  }

  /** Pairs the players who can play together, and fills with bots the seats of those who waited long enough. */
  async tick(): Promise<void> {
    // A player who started a match elsewhere leaves the queue: one match at a time.
    if (this.maker.busy) this.waiting = this.waiting.filter((w) => !this.maker.busy!(w.address));
    this.pair();
    const t = this.clock();
    for (const [address, f] of this.found) if (t - f.at > this.rules.keepFound) this.found.delete(address);
    const due = this.waiting.filter((w) => t - w.since >= this.rules.botsAfter);
    const groups = new Map<string, Waiting[]>();
    for (const w of due) {
      const key = `${w.format}/${w.length}`;
      groups.set(key, [...(groups.get(key) ?? []), w]);
    }
    for (const group of groups.values()) {
      const size = seatsOf(group[0]!.format);
      for (let i = 0; i < group.length; i += size) await this.start(group.slice(i, i + size), true);
    }
  }

  /** Makes a match for every set of players who can play together now. */
  private pair() {
    const t = this.clock();
    let paired = true;
    while (paired) {
      paired = false;
      for (const w of this.waiting) {
        const size = seatsOf(w.format);
        const late = t - w.since >= this.rules.rankedOnlyFor;
        const mates = this.waiting.filter(
          (o) =>
            o.format === w.format &&
            o.length === w.length &&
            (o.ranked === w.ranked || (late && t - o.since >= this.rules.rankedOnlyFor)),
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
    this.waiting = this.waiting.filter((w) => !players.includes(w));
    const [first, ...others] = players;
    if (!first) return;
    try {
      const id = this.maker.create(first.address, first.format, first.length, first.race);
      const perTeam = seatsOf(first.format) / 2;
      for (const [i, player] of others.entries())
        this.maker.join(id, player.address, player.race, i + 1 < perTeam ? 0 : 1);
      const full = players.length === seatsOf(first.format);
      // Only a match of ranked players, without a bot, counts for the ratings and goes on chain.
      if (full && players.every((p) => p.ranked)) this.maker.ranked(id);
      const t = this.clock();
      for (const p of players) this.found.set(p.address, { matchId: id, at: t });
      if (withBots && !full) await this.maker.fillWithBots(id);
    } catch (err) {
      // A seat the rules refused (a race locked since): the app asks again.
      console.warn("queue:", messageOf(err));
    }
  }
}
