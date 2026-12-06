import { Length, type KeyValueStorage } from "@kingofthemine/core";
import { Forbidden, Invalid } from "../errors.ts";
import { MaxClicksPerSecond, secondsOf } from "../game/rules.ts";
import { isNumber, parseJson, recordOf } from "../shape.ts";

// Click statistics: how many times each player clicked in each match. The
// match only counts the gems the clicks mined; the app reports the count
// here, in its session. Off-chain data, in Postgres. Nothing
// personal: the address is public, and the IP is only used for the rate
// limit, in memory.

/** The most clicks a second over the longest match, with a margin. */
const maxClicks = MaxClicksPerSecond * secondsOf(Length.Long) + 60;

export class ClickStats {
  constructor(
    private readonly store: KeyValueStorage,
    /** Whether an address plays in a match. */
    private readonly plays: (matchId: number, address: string) => boolean,
  ) {}

  /** Records the clicks a player reports for a match; returns the count kept. Reports are cumulative, so the highest count wins. */
  record(address: string, report: Record<string, unknown>): { clicks: number } {
    const matchId = Number(report.matchId);
    const clicks = Number(report.clicks);
    if (!Number.isInteger(matchId) || matchId <= 0) throw new Invalid("invalid match id");
    if (!Number.isInteger(clicks) || clicks < 0 || clicks > maxClicks) throw new Invalid("invalid click count");
    if (!this.plays(matchId, address)) throw new Forbidden("you do not play in this match");
    const counts = this.forMatch(matchId);
    counts[address] = Math.max(counts[address] ?? 0, clicks);
    this.store.set(key(matchId), JSON.stringify(counts));
    return { clicks: counts[address] ?? clicks };
  }

  /** The clicks of every player of a match who reported them, by address. */
  forMatch(matchId: number): Record<string, number> {
    const raw = this.store.get(key(matchId));
    return raw ? parseJson(raw, recordOf(isNumber), "clicks") : {};
  }
}

function key(matchId: number): string {
  return `clicks/${matchId}`;
}
