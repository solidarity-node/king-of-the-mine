import type { KeyValueStorage } from "@kingofthemine/core";
import { MaxClicksPerSecond } from "../game/rules.ts";

// Click statistics: how many times each player clicked in each match. The
// match only counts the gems the clicks mined; the app reports the count
// here, in its session. Off-chain data, in Postgres. Nothing
// personal: the address is public, and the IP is only used for the rate
// limit, in memory.

/** The most clicks a second over the longest match, with a margin. */
const maxClicks = MaxClicksPerSecond * 900 + 60;

/** The count kept, or why the report is refused, with the HTTP status to answer. */
type Result = { clicks: number } | { error: string; status: number };

export class ClickStats {
  constructor(
    private readonly store: KeyValueStorage,
    /** Whether an address plays in a match. */
    private readonly plays: (matchId: number, address: string) => boolean,
  ) {}

  /** Records the clicks a player reports for a match. Reports are cumulative, so the highest count wins. */
  record(address: string, report: Record<string, unknown>): Result {
    const matchId = Number(report.matchId);
    const clicks = Number(report.clicks);
    if (!Number.isInteger(matchId) || matchId <= 0) return { error: "invalid match id", status: 400 };
    if (!Number.isInteger(clicks) || clicks < 0 || clicks > maxClicks)
      return { error: "invalid click count", status: 400 };
    if (!this.plays(matchId, address)) return { error: "you do not play in this match", status: 403 };
    const counts = this.forMatch(matchId);
    counts[address] = Math.max(counts[address] ?? 0, clicks);
    this.store.set(key(matchId), JSON.stringify(counts));
    return { clicks: counts[address] ?? clicks };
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
