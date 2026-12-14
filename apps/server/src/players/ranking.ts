import type { PlayerCard, Ranking, RankingBoard, Season } from "@kingofthemine/core";
import { arrayOf, type Check, isBoolean, isNumber, isString, objectOf, parseJson } from "../shape.ts";

/** The number of rankings: the rating of each format during the season, then the level. */
export const rankingBoards = 3;
/** The players a ranking shows. */
export const rankingSize = 10;
/** How long an answer of the chain is kept, in ms. */
const freshFor = 15_000;

/** A ranking as RankingJSON gives it: the season running is its number. */
type Top = Omit<Ranking, "you" | "season"> & { season: number };

/** The fields of a player in RankingJSON and CardJSON (playerFields in ranking.gno). */
const rankedPlayer = {
  playerId: isNumber,
  name: isString,
  ratings: arrayOf(isNumber),
  allTimeRatings: arrayOf(isNumber),
  xp: isNumber,
  level: isNumber,
  levelXp: isNumber,
  nextLevelXp: isNumber,
  title: isString,
  frame: isString,
  avatar: isNumber,
  race: isNumber,
  matches: isNumber,
  wins: isNumber,
};
const isTop: Check<Top> = objectOf({
  board: isNumber,
  season: isNumber,
  total: isNumber,
  players: arrayOf(objectOf({ ...rankedPlayer, rank: isNumber, value: isNumber })),
});
const isSeason: Check<Season> = objectOf({ season: isNumber, start: isNumber, end: isNumber, lengthDays: isNumber });
const isCard: Check<PlayerCard> = objectOf({
  ...rankedPlayer,
  season: isNumber,
  ranks: arrayOf(isNumber),
  ranked: isBoolean,
  since: isNumber,
});

/**
 * The rankings live on chain (ranking.gno of game/v2). The server reads
 * them for the app and keeps each answer a
 * few seconds: the welcome pages of many players cost the chain one query
 * per ranking, plus one per player.
 */
export class Rankings {
  private kept = new Map<string, { at: number; value: Promise<unknown> }>();

  constructor(
    /** Evaluates a read of game/v2 and returns the JSON it gives. */
    private readonly read: (expression: string) => Promise<string>,
    private readonly clock: () => number = () => Date.now(),
  ) {}

  /** The best players of a board. */
  top(board: RankingBoard): Promise<Top> {
    if (!Number.isInteger(board) || board < 0 || board >= rankingBoards) throw new RangeError("unknown ranking");
    return this.keep(`top/${board}`, async () =>
      parseJson(await this.read(`RankingJSON(${board}, 0, ${rankingSize})`), isTop, "RankingJSON"),
    );
  }

  /** The season running: its number, its start and its end (SeasonJSON). */
  season(): Promise<Season> {
    return this.keep("season", async () => parseJson(await this.read("SeasonJSON()"), isSeason, "SeasonJSON"));
  }

  /** The card of a player of the chain: who they are, and where they stand in every ranking. */
  card(chainPlayerId: number): Promise<PlayerCard> {
    return this.keep(`card/${chainPlayerId}`, async () =>
      parseJson(await this.read(`CardJSON(${chainPlayerId})`), isCard, "CardJSON"),
    );
  }

  /** Forgets every answer, after new results reached the chain. */
  forget(): void {
    this.kept.clear();
  }

  /** Forgets a player's card, after they changed it. */
  forgetCard(chainPlayerId: number): void {
    this.kept.delete(`card/${chainPlayerId}`);
  }

  private keep<T>(key: string, load: () => Promise<T>): Promise<T> {
    const now = this.clock();
    const hit = this.kept.get(key);
    if (hit && now - hit.at < freshFor) return hit.value as Promise<T>;
    if (this.kept.size > 5000) {
      for (const [keptKey, kept] of this.kept) {
        if (now - kept.at >= freshFor) this.kept.delete(keptKey);
      }
    }
    const entry = { at: now, value: load() as Promise<unknown> };
    this.kept.set(key, entry);
    // A failed read is not kept: the next request asks the chain again.
    entry.value.catch(() => this.kept.get(key) === entry && this.kept.delete(key));
    return entry.value as Promise<T>;
  }
}
