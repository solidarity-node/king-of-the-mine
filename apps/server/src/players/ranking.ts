import type { PlayerCard, Ranking, RankingBoard } from "@kingofthemine/core";

/** The number of rankings: the rating of each format, then the level. */
export const rankingBoards = 3;
/** The players a ranking shows. */
export const rankingSize = 10;
/** How long an answer of the chain is kept, in ms. */
const freshFor = 15_000;

type Top = Omit<Ranking, "you">;

/**
 * The rankings live on chain (ranking.gno of game/v1). The server reads them for the app and keeps each answer a
 * few seconds: the welcome pages of many players cost the chain one query
 * per ranking, plus one per player.
 */
export class Rankings {
  private kept = new Map<string, { at: number; value: Promise<unknown> }>();

  constructor(
    /** Evaluates a read of game/v1 and returns the JSON it gives. */
    private readonly read: (expression: string) => Promise<string>,
    private readonly clock: () => number = () => Date.now(),
  ) {}

  /** The best players of a board. */
  top(board: RankingBoard): Promise<Top> {
    if (!Number.isInteger(board) || board < 0 || board >= rankingBoards) throw new RangeError("unknown ranking");
    return this.keep(
      `top/${board}`,
      async () => JSON.parse(await this.read(`RankingJSON(${board}, 0, ${rankingSize})`)) as Top,
    );
  }

  /** The card of a player of the chain: who they are, and where they stand in every ranking. */
  card(chainPlayerId: number): Promise<PlayerCard> {
    return this.keep(
      `card/${chainPlayerId}`,
      async () => JSON.parse(await this.read(`CardJSON(${chainPlayerId})`)) as PlayerCard,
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
    if (this.kept.size > 5000) for (const [k, v] of this.kept) if (now - v.at >= freshFor) this.kept.delete(k);
    const entry = { at: now, value: load() as Promise<unknown> };
    this.kept.set(key, entry);
    // A failed read is not kept: the next request asks the chain again.
    entry.value.catch(() => this.kept.get(key) === entry && this.kept.delete(key));
    return entry.value as Promise<T>;
  }
}
