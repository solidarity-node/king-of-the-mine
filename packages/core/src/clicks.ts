/**
 * Counts clicks on the device and sends them in batches: one transaction
 * every few seconds, or right before a purchase, instead of one per click.
 *
 * The chain credits a batch with at most the clicks banked since the last
 * one (3 per second, up to 30), so the device holds the same limit: at most
 * `maxPerSecond` clicks in any second.
 *
 * Until a read of the match includes them, clicks show as `unseen`: the app
 * adds `unseen × clickGain` to the stock it displays.
 */
export interface ClickCounts {
  /** Clicked, not sent yet. */
  pending: number;
  /** Sent, waiting for the block. */
  inFlight: number;
  /** Credited by the chain, but not in the latest read yet. */
  credited: number;
}

type Listener = (counts: ClickCounts) => void;

export class ClickBatcher {
  private pending = 0;
  private inFlight = 0;
  private recent: number[] = [];
  private confirmed: Array<{ at: number; count: number }> = [];
  private listeners = new Set<Listener>();

  constructor(
    private readonly send: (count: number) => Promise<number>,
    private readonly maxPerSecond = 3,
    private readonly clock: () => number = () => Date.now(),
  ) {}

  /** Registers a click; false when it would exceed the rate limit. */
  click(): boolean {
    const t = this.clock();
    this.recent = this.recent.filter((x) => t - x < 1000);
    if (this.recent.length >= this.maxPerSecond) return false;
    this.recent.push(t);
    this.pending++;
    this.emit();
    return true;
  }

  /** Sends the pending clicks; resolves with how many the chain credited. */
  async flush(): Promise<number> {
    if (this.pending === 0) return 0;
    const n = this.pending;
    this.pending = 0;
    this.inFlight += n;
    this.emit();
    try {
      const credited = await this.send(n);
      this.confirmed.push({ at: this.clock(), count: credited });
      return credited;
    } finally {
      this.inFlight -= n;
      this.emit();
    }
  }

  /** Forgets credited clicks that a read started at `readStartedAt` includes. */
  viewRead(readStartedAt: number): void {
    const before = this.confirmed.length;
    this.confirmed = this.confirmed.filter((c) => c.at >= readStartedAt);
    if (this.confirmed.length !== before) this.emit();
  }

  get counts(): ClickCounts {
    return {
      pending: this.pending,
      inFlight: this.inFlight,
      credited: this.confirmed.reduce((n, c) => n + c.count, 0),
    };
  }

  /** Clicks the latest read of the match does not include yet. */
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
