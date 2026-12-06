export interface MinedGems {
  /** Mined, not sent yet. */
  pending: number;
  /** Sent, waiting for the server. */
  inFlight: number;
  /** Credited by the server, but not in the latest read yet. */
  credited: number;
}

type Listener = (gems: MinedGems) => void;

/** Gems handed to a move that sends them along with it. */
export interface TakenGems {
  gems: number;
  /** Call once the move's answer is known: landed, with what the server credited (all the gems when unsaid), or failed (the gems go back to pending). */
  done(landed: boolean, credited?: number): void;
}

/**
 * Counts the clicks of a match on the device, and the gems they mine. Only
 * the gems go to the game server (a "mine" move): along with the player's
 * next move, or on their own every second or two. The number of clicks goes
 * to the server's statistics.
 *
 * The server credits a save with at most what clicking `maxClicksPerSecond`
 * times a second could mine, so the device holds the same limit: at
 * most `maxPerSecond` clicks in any second, set from the match's view
 * (`limit`). Until the view sets it, no click counts.
 *
 * Until a read of the match includes them, mined gems show as `unseen`: the
 * app adds them to the stock it displays. A read tells how much the server
 * credited for the player's taps in all (`mined` of the seat): what was sent
 * beyond it is unseen. Comparing totals, rather than the times of the reads
 * and of the answers, never counts a save twice when a read and a save cross
 * on the way. Amounts are in milli-gems.
 */
export class ClickBatcher {
  private pending = 0;
  private inFlight = 0;
  /** When the clicks of the last second were made, for the rate limit. */
  private recent: number[] = [];
  /** What the server credited for the saves of this batcher. */
  private credited = 0;
  /** What the reads showed mined in all before this batcher's first save, or null before the first read. */
  private base: number | null = null;
  /** What the latest read showed mined in all. */
  private seen = 0;
  private listeners = new Set<Listener>();
  private clickCount = 0;
  /** When the oldest gems still pending were mined, or null when none are. */
  private pendingSince: number | null = null;

  constructor(
    private readonly send: (gems: number) => Promise<number>,
    private maxPerSecond = 0,
    private readonly clock: () => number = () => Date.now(),
    /** Clicks already counted in this match on this device, before a reload. */
    initialClicks = 0,
  ) {
    this.clickCount = initialClicks;
  }

  /** Sets the rate limit to the match's (`maxClicksPerSecond` of its view). */
  limit(perSecond: number): void {
    if (Number.isInteger(perSecond) && perSecond > 0) this.maxPerSecond = perSecond;
  }

  /** Registers a click worth `gain` milli-gems; false when it would exceed the rate limit. */
  click(gain: number): boolean {
    const now = this.clock();
    this.recent = this.recent.filter((clickedAt) => now - clickedAt < 1000);
    if (this.recent.length >= this.maxPerSecond) return false;
    this.recent.push(now);
    if (this.pending === 0) this.pendingSince = now;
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

  /** Sends the pending gems on their own; resolves with what the server credited. */
  async flush(): Promise<number> {
    if (this.pending === 0) return 0;
    const taken = this.take();
    try {
      const credited = await this.send(taken.gems);
      taken.done(true, credited);
      return credited;
    } catch (err) {
      taken.done(false);
      throw err;
    }
  }

  /** Hands the pending gems to a move that sends them along with it. */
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
      done: (landed: boolean, credited = gems) => {
        if (settled) return;
        settled = true;
        this.inFlight -= gems;
        if (landed) {
          this.credited += credited;
        } else if (gems > 0) {
          // Back to pending, still dated from when they were mined.
          this.pending += gems;
          this.pendingSince = since === null ? this.pendingSince : Math.min(since, this.pendingSince ?? since);
        }
        this.emit();
      },
    };
  }

  /** Notes a read of the match: `mined`, what the server credited for the player's taps in all. */
  viewRead(mined: number): void {
    // The first read sets the start: what was mined before this batcher (another device, a page reloaded).
    if (this.base === null) this.base = mined - this.credited - this.inFlight;
    if (mined === this.seen) return;
    this.seen = mined;
    this.emit();
  }

  get counts(): MinedGems {
    const sent = (this.base ?? this.seen) + this.credited;
    // Gems in flight may be in the read already, when the server credited them before it read the match.
    const notRead = Math.max(0, sent + this.inFlight - this.seen);
    const inFlight = Math.min(this.inFlight, notRead);
    return { pending: this.pending, inFlight, credited: notRead - inFlight };
  }

  /** Mined gems, in milli-gems, that the latest read of the match does not include yet. */
  get unseen(): number {
    const counts = this.counts;
    return counts.pending + counts.inFlight + counts.credited;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.counts);
    return () => this.listeners.delete(listener);
  }

  private emit() {
    const counts = this.counts;
    for (const listener of this.listeners) listener(counts);
  }
}
