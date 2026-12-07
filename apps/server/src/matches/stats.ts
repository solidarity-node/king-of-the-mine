import { Length, type KeyValueStorage } from "@kingofthemine/core";
import { Forbidden, Invalid } from "../errors.ts";
import { MaxTapsPerSecond, secondsOf } from "../game/rules.ts";
import { isNumber, parseJson, recordOf } from "../shape.ts";

// Tap statistics: how many times each player tapped in each match. The
// match only counts the gems the taps mined; the app reports the count
// here, in its session. Off-chain data, in Postgres. Nothing
// personal: the address is public, and the IP is only used for the rate
// limit, in memory.

/** The most taps a second over the longest match, with a margin. */
const maxTapCount = MaxTapsPerSecond * secondsOf(Length.Long) + 60;

export class TapStats {
  constructor(
    private readonly store: KeyValueStorage,
    /** Whether an address plays in a match. */
    private readonly plays: (matchId: number, address: string) => boolean,
  ) {}

  /** Records the taps a player reports for a match; returns the count kept. Reports are cumulative, so the highest count wins. */
  record(address: string, report: Record<string, unknown>): { taps: number } {
    const matchId = Number(report.matchId);
    const taps = Number(report.taps);
    if (!Number.isInteger(matchId) || matchId <= 0) throw new Invalid("invalid match id");
    if (!Number.isInteger(taps) || taps < 0 || taps > maxTapCount) throw new Invalid("invalid tap count");
    if (!this.plays(matchId, address)) throw new Forbidden("you do not play in this match");
    const counts = this.forMatch(matchId);
    counts[address] = Math.max(counts[address] ?? 0, taps);
    this.store.set(key(matchId), JSON.stringify(counts));
    return { taps: counts[address] ?? taps };
  }

  /** The taps of every player of a match who reported them, by address. */
  forMatch(matchId: number): Record<string, number> {
    const raw = this.store.get(key(matchId));
    return raw ? parseJson(raw, recordOf(isNumber), "taps") : {};
  }
}

/** The stored key keeps its first name, as do its Postgres table and column (match_clicks, clicks). */
function key(matchId: number): string {
  return `clicks/${matchId}`;
}
