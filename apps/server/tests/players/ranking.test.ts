import { describe, expect, it } from "vitest";
import { Rankings } from "../../src/players/ranking.ts";

describe("rankings", () => {
  it("reads the chain once per ranking while the answer is fresh, again after", async () => {
    let now = 0;
    const reads: string[] = [];
    const rankings = new Rankings(
      async (expr) => {
        reads.push(expr);
        return expr.startsWith("CardJSON")
          ? `{"ranks":[1,0,2],"ranked":true,"playerId":7}`
          : `{"board":2,"total":0,"players":[]}`;
      },
      () => now,
    );

    expect(await rankings.top(2)).toEqual({ board: 2, total: 0, players: [] });
    await rankings.top(2);
    expect((await rankings.card(7)).ranks).toEqual([1, 0, 2]);
    expect(reads).toEqual(["RankingJSON(2, 0, 10)", "CardJSON(7)"]);

    now = 15_000;
    await rankings.top(2);
    rankings.forget();
    await rankings.card(7);
    expect(reads).toHaveLength(4);
    expect(() => rankings.top(3 as never)).toThrow(/unknown ranking/);
  });

  it("does not keep a failed read", async () => {
    let fail = true;
    const rankings = new Rankings(async () => {
      if (fail) throw new Error("chain down");
      return `{"board":0,"total":0,"players":[]}`;
    });
    await expect(rankings.top(0)).rejects.toThrow(/chain down/);
    fail = false;
    expect((await rankings.top(0)).total).toBe(0);
  });
});
