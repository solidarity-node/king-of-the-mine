import { describe, expect, it } from "vitest";
import { Rankings } from "../../src/players/ranking.ts";

/** A card as CardJSON writes it. */
const card = JSON.stringify({
  season: 1,
  ranks: [1, 0, 2],
  ranked: true,
  since: 100,
  playerId: 7,
  name: "ana",
  ratings: [1016, 1000],
  allTimeRatings: [1032, 1000],
  xp: 40,
  level: 1,
  levelXp: 40,
  nextLevelXp: 100,
  title: "",
  frame: "",
  avatar: -1,
  race: 0,
  matches: 1,
  wins: 1,
});

describe("rankings", () => {
  it("reads the chain once per ranking while the answer is fresh, again after", async () => {
    let now = 0;
    const reads: string[] = [];
    const rankings = new Rankings(
      async (expr) => {
        reads.push(expr);
        return expr.startsWith("CardJSON") ? card : `{"board":2,"season":1,"total":0,"players":[]}`;
      },
      () => now,
    );

    expect(await rankings.top(2)).toEqual({ board: 2, season: 1, total: 0, players: [] });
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
      return `{"board":0,"season":0,"total":0,"players":[]}`;
    });
    await expect(rankings.top(0)).rejects.toThrow(/chain down/);
    fail = false;
    expect((await rankings.top(0)).total).toBe(0);
  });

  it("reads the season running, and keeps it like the rankings", async () => {
    const reads: string[] = [];
    const rankings = new Rankings(async (expr) => {
      reads.push(expr);
      return expr === "SeasonJSON()"
        ? `{"season":2,"start":1800000100,"end":1802592100,"lengthDays":30}`
        : `{"board":0,"season":2,"total":1,"players":[${card.replace("{", '{"rank":1,"value":1016,')}]}`;
    });
    expect(await rankings.season()).toEqual({ season: 2, start: 1_800_000_100, end: 1_802_592_100, lengthDays: 30 });
    await rankings.season();
    const top = await rankings.top(0);
    expect(top.players[0]).toMatchObject({ rank: 1, value: 1016, ratings: [1016, 1000], allTimeRatings: [1032, 1000] });
    expect(reads).toEqual(["SeasonJSON()", "RankingJSON(0, 0, 10)"]);
  });

  it("refuses an answer of another shape, and does not keep it", async () => {
    let answer = `{"ranks":[1,0,2],"ranked":true,"playerId":7}`;
    const rankings = new Rankings(async () => answer);
    await expect(rankings.card(7)).rejects.toThrow(/CardJSON is not as expected/);
    answer = card;
    expect((await rankings.card(7)).name).toBe("ana");
  });
});
