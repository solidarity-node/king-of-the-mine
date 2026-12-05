/** At most `max` uses per key (a network, a player) in a sliding window of `windowMs`. */
export class RateLimit {
  private readonly uses = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
  ) {}

  /** Counts a use for `key`, or returns false when the window is full. Counted at once, so that requests at the same time cannot all pass. */
  take(key: string): boolean {
    const now = Date.now();
    const recent = (this.uses.get(key) ?? []).filter((t) => t > now - this.windowMs);
    const ok = recent.length < this.max;
    if (ok) recent.push(now);
    this.uses.set(key, recent);
    return ok;
  }

  /** Gives back the last use of `key`, for a request that cost nothing. */
  giveBack(key: string): void {
    this.uses.get(key)?.pop();
  }
}
