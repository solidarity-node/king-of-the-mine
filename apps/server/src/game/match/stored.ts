// A match read back from a save. Matches saved by
// older versions of the server lack fields added since: they are filled in
// once, here, at load, so that the engine never needs a default for them.

import type { LevelRules } from "@kingofthemine/core";
import * as Rules from "../rules.ts";
import { NumStats } from "./log.ts";
import { clickGain } from "./seat.ts";
import { NumCooldownSlots, StartingStock, type LevelState, type MatchState, type SeatState } from "./state.ts";
import { levelRules } from "./story.ts";

/** The fields of a seat that older saves may lack. */
type AddedSeatFields = "mineValue" | "heroLocks" | "crafts" | "boostUntil" | "boostReadyAt" | "paths" | "tally";
/** The fields of a match that older saves may lack. */
type AddedMatchFields = "trolls" | "intrusions" | "emotes" | "guardTick" | "surrenderTeam";

export type StoredSeat = Omit<SeatState, AddedSeatFields> & Partial<Pick<SeatState, AddedSeatFields>>;

export type StoredMatch = Omit<MatchState, AddedMatchFields | "seats" | "level"> &
  Partial<Pick<MatchState, AddedMatchFields>> & {
    seats: StoredSeat[];
    level?: Omit<LevelState, "rules"> & { rules?: LevelRules };
    /** The team that surrendered, as saves before 6 December name it. */
    forfeitTeam?: number;
  };

/** Pads a list read back to `length` entries with zeros: a list saved before an entry was added. */
const padded = (values: readonly number[] | undefined, length: number): number[] => {
  const full = [...(values ?? [])];
  while (full.length < length) full.push(0);
  return full;
};

/** A seat read back, every field the engine reads in place; its bank's worth comes after (fromStored). */
function seatFromStored(stored: StoredSeat): SeatState {
  return {
    ...stored,
    cooldowns: padded(stored.cooldowns, NumCooldownSlots),
    // Every hero unlocked: saves before the locks had none.
    heroLocks: padded(stored.heroLocks, Rules.NumHeroes),
    paths: padded(stored.paths, Rules.NumForks),
    crafts: padded(stored.crafts, Rules.NumCrafts),
    boostUntil: padded(stored.boostUntil, Rules.NumBoosts),
    boostReadyAt: padded(stored.boostReadyAt, Rules.NumBoosts),
    tally: padded(stored.tally, NumStats),
    mineValue: stored.mineValue ?? 0,
  };
}

/** A match read back from a save, with every field of the current engine. */
export function fromStored(stored: StoredMatch): MatchState {
  const { forfeitTeam, level, ...rest } = stored;
  const match: MatchState = {
    ...rest,
    seats: stored.seats.map(seatFromStored),
    trolls: stored.trolls ?? [],
    intrusions: stored.intrusions ?? [],
    emotes: stored.emotes ?? [],
    guardTick: stored.guardTick ?? 0,
    surrenderTeam: stored.surrenderTeam ?? forfeitTeam ?? -1,
  };
  if (level) {
    const stock = stored.startStock ?? StartingStock;
    match.level = { ...level, rules: level.rules ?? levelRules({ stock }) };
  }
  // A bank saved without its worth: at what a tap was worth when it was last filled.
  for (const [seatIndex, seat] of stored.seats.entries()) {
    if (seat.mineValue !== undefined) continue;
    const normalized = match.seats[seatIndex]!;
    normalized.mineValue = Rules.tapsWorth(normalized.mineBank, clickGain(match, normalized, normalized.minedAt));
  }
  return match;
}
