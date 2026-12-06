/**
 * At most `max` uses per key (a network, a player) in a sliding window of
 * `windowMs`. A key is forgotten once its last use leaves the window, so
 * that the keys of one visit do not stay in memory.
 */
export class RateLimit {
  private readonly uses = new Map<string, number[]>();
  /** When the keys were last swept, in ms. */
  private sweptAt = 0;

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
  ) {}

  /** Counts a use for `key`, or returns false when the window is full. Counted at once, so that requests at the same time cannot all pass. */
  take(key: string): boolean {
    const now = Date.now();
    this.sweep(now);
    const recent = (this.uses.get(key) ?? []).filter((at) => at > now - this.windowMs);
    const ok = recent.length < this.max;
    if (ok) recent.push(now);
    if (recent.length > 0) this.uses.set(key, recent);
    else this.uses.delete(key);
    return ok;
  }

  /** Gives back the last use of `key`, for a request that cost nothing. */
  giveBack(key: string): void {
    const uses = this.uses.get(key);
    uses?.pop();
    if (uses?.length === 0) this.uses.delete(key);
  }

  /** How many keys are kept: those used within the window, at most. */
  get size(): number {
    return this.uses.size;
  }

  /** Forgets every key whose last use left the window; once a window, so that a take stays cheap. */
  private sweep(now: number) {
    if (now - this.sweptAt < this.windowMs) return;
    this.sweptAt = now;
    for (const [key, uses] of this.uses) {
      if ((uses.at(-1) ?? 0) <= now - this.windowMs) this.uses.delete(key);
    }
  }
}
