import type { ChainReader, KeyValueStorage } from "@clickerwars/core";

// Click statistics: how many times each player clicked in each match. The
// chain never sees clicks, only the gems they mined (Mine); the app reports
// the count here. Off-chain data, in the server's store: a JSON file for now,
// Postgres with the hosting. Nothing personal: the
// address is public, and the IP is only used for the rate limit, in memory.

/** 3 clicks per second over the longest match, with a margin. */
const maxClicks = 3 * 1800 + 60;
const addressPattern = /^g1[0-9a-z]{38}$/;

type Result = { status: number; body: unknown };

export class ClickStats {
  constructor(
    private readonly store: KeyValueStorage,
    private readonly reader: ChainReader,
  ) {}

  /**
   * Records the clicks a player reports for a match. Reports are cumulative,
   * so the highest count wins; the address must play in the match.
   */
  async record(report: Record<string, unknown>): Promise<Result> {
    const matchId = Number(report.matchId);
    const address = String(report.address ?? "");
    const clicks = Number(report.clicks);
    if (!Number.isInteger(matchId) || matchId <= 0) return { status: 400, body: { error: "invalid match id" } };
    if (!addressPattern.test(address)) return { status: 400, body: { error: "invalid address" } };
    if (!Number.isInteger(clicks) || clicks < 0 || clicks > maxClicks) return { status: 400, body: { error: "invalid click count" } };

    let plays = false;
    try {
      const [playerId, view] = await Promise.all([this.reader.playerIdOf(address), this.reader.match(matchId)]);
      plays = playerId !== null && [...(view.players ?? []), ...(view.summary ?? [])].some((p) => p.playerId === playerId);
    } catch {
      return { status: 404, body: { error: "unknown match" } };
    }
    if (!plays) return { status: 403, body: { error: "this address does not play in this match" } };

    const counts = this.forMatch(matchId);
    counts[address] = Math.max(counts[address] ?? 0, clicks);
    this.store.set(key(matchId), JSON.stringify(counts));
    return { status: 200, body: { clicks: counts[address] } };
  }

  /** The clicks of every player of a match who reported them, by address. */
  forMatch(matchId: number): Record<string, number> {
    const raw = this.store.get(key(matchId));
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  }
}

function key(matchId: number): string {
  return `clicks/${matchId}`;
}
