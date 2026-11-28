/**
 * Counts the clicks of a match on the device, and the gems they mine. Only
 * the gems go to the chain (Mine): along with the player's next move, in the
 * same transaction, or on their own when a minute is nearly up and right
 * before the end. The number of clicks never goes to the chain: the app
 * reports it to the server, for statistics.
 *
 * The chain credits a save with at most what clicking 3 times per second
 * since the previous save could mine, so the device holds the same limit:
 * at most `maxPerSecond` clicks in any second.
 *
 * Until a read of the match includes them, mined gems show as `unseen`: the
 * app adds them to the stock it displays. Amounts are in milli-gems.
 */
/** The text a player signs to report their clicks in a match to the server:
 * the server checks the signature against the address, so nobody can report
 * clicks for someone else. */
export function clickReportMessage(matchId: number, address: string, clicks: number): string {
  return `Clicker Wars click report: match ${matchId}, player ${address}, ${clicks} clicks`;
}

export interface MinedGems {
  /** Mined, not sent yet. */
  pending: number;
  /** Sent, waiting for the block. */
  inFlight: number;
  /** Credited by the chain, but not in the latest read yet. */
  credited: number;
}

type Listener = (gems: MinedGems) => void;

/** Gems handed to a move that sends them in its own transaction. */
export interface TakenGems {
  gems: number;
  /** Call once the move's transaction is known: landed, or failed (the gems go back to pending). */
  done(landed: boolean): void;
}

export class ClickBatcher {
  private pending = 0;
  private inFlight = 0;
  private recent: number[] = [];
  private confirmed: Array<{ at: number; gems: number }> = [];
  private listeners = new Set<Listener>();
  private clickCount = 0;
  /** When the oldest gems still pending were mined, or null when none are. */
  private pendingSince: number | null = null;

  constructor(
    private readonly send: (gems: number) => Promise<number>,
    private readonly maxPerSecond = 3,
    private readonly clock: () => number = () => Date.now(),
    /** Clicks already counted in this match on this device, before a reload. */
    initialClicks = 0,
  ) {
    this.clickCount = initialClicks;
  }

  /** Registers a click worth `gain` milli-gems; false when it would exceed the rate limit. */
  click(gain: number): boolean {
    const t = this.clock();
    this.recent = this.recent.filter((x) => t - x < 1000);
    if (this.recent.length >= this.maxPerSecond) return false;
    this.recent.push(t);
    if (this.pending === 0) this.pendingSince = t;
    this.pending += gain;
    this.clickCount++;
    this.emit();
    return true;
  }

  /** Every click counted in this match on this device, for the server's statistics. */
  get clicks(): number {
    return this.clickCount;
  }

  /** Milliseconds since the oldest gems still pending were mined; 0 when none are. */
  get pendingAge(): number {
    return this.pendingSince === null ? 0 : this.clock() - this.pendingSince;
  }

  /** Sends the pending gems on their own; resolves with what the chain credited. */
  async flush(): Promise<number> {
    if (this.pending === 0) return 0;
    const taken = this.take();
    try {
      const credited = await this.send(taken.gems);
      this.inFlight -= taken.gems;
      this.confirmed.push({ at: this.clock(), gems: credited });
      this.emit();
      return credited;
    } catch (err) {
      taken.done(false);
      throw err;
    }
  }

  /** Hands the pending gems to a move that sends them in its own transaction. */
  take(): TakenGems {
    const gems = this.pending;
    const since = this.pendingSince;
    this.pending = 0;
    this.pendingSince = null;
    this.inFlight += gems;
    this.emit();
    let settled = false;
    return {
      gems,
      done: (landed: boolean) => {
        if (settled) return;
        settled = true;
        this.inFlight -= gems;
        if (landed) {
          this.confirmed.push({ at: this.clock(), gems });
        } else if (gems > 0) {
          // Back to pending, still dated from when they were mined.
          this.pending += gems;
          this.pendingSince = since === null ? this.pendingSince : Math.min(since, this.pendingSince ?? since);
        }
        this.emit();
      },
    };
  }

  /** Forgets credited gems that a read started at `readStartedAt` includes. */
  viewRead(readStartedAt: number): void {
    const before = this.confirmed.length;
    this.confirmed = this.confirmed.filter((c) => c.at >= readStartedAt);
    if (this.confirmed.length !== before) this.emit();
  }

  get counts(): MinedGems {
    return {
      pending: this.pending,
      inFlight: this.inFlight,
      credited: this.confirmed.reduce((n, c) => n + c.gems, 0),
    };
  }

  /** Mined gems, in milli-gems, that the latest read of the match does not include yet. */
  get unseen(): number {
    const c = this.counts;
    return c.pending + c.inFlight + c.credited;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.counts);
    return () => this.listeners.delete(listener);
  }

  private emit() {
    const c = this.counts;
    for (const l of this.listeners) l(c);
  }
}
