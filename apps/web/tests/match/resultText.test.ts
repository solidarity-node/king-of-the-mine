import type { MatchView } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import {
  outcomeOf,
  profileShowsResult,
  ratingTone,
  resultWords,
  sideScore,
  signedRating,
} from "../../src/match/resultText.ts";
import { matchView, playerProfile, summaryPlayer } from "../fixtures.ts";

const player = (playerId: number, team: number, score: number, name = "") =>
  summaryPlayer({ playerId, name, team, score, produced: score });
/** A duel settled, won by team 0: 30 gems against bob's 18. */
const settled = (fields: Partial<MatchView>) =>
  matchView({
    status: "settled",
    winner: 0,
    summary: [player(1, 0, 30_000), player(2, 1, 18_000, "bob")],
    ...fields,
  });

describe("resultWords", () => {
  it("tells a victory by the gems", () => {
    const words = resultWords(settled({}), 1);
    expect(words.outcome).toBe("victory");
    expect(words.title).toBe("Victory!");
    expect(words.line).toBe("You hoarded 12 more gems than bob.");
    expect(words.ourName).toBe("You");
    expect(words.theirName).toBe("bob");
  });

  it("tells a defeat, and a defeat by giving up", () => {
    expect(resultWords(settled({}), 2).line).toBe("Player #1 hoarded 12 more gems.");
    expect(resultWords(settled({ surrenderTeam: 1 }), 2).line).toBe("You surrendered.");
  });

  it("tells a victory when the other side surrendered, or mined more for the same gems", () => {
    expect(resultWords(settled({ surrenderTeam: 1 }), 1).line).toBe("bob surrendered!");
    const even = settled({ summary: [player(1, 0, 5000), player(2, 1, 5000, "bob")] });
    expect(resultWords(even, 1).line).toBe("Same gems, but you mined more.");
    expect(resultWords(even, 2).line).toBe("Same gems, but Player #1 mined more.");
  });

  it("tells a draw, and the end of a match the reader did not play", () => {
    expect(resultWords(settled({ winner: -1 }), 1).title).toBe("Draw");
    const watched = resultWords(settled({}), 99);
    expect(watched.outcome).toBe("over");
    expect(watched.title).toBe("Team 1 wins");
    expect(watched.line).toBe("By 12 gems.");
    expect(watched.ourName).toBe("Player #1");
  });

  it("names a team of two as a team", () => {
    const teams = settled({
      summary: [player(1, 0, 10_000), player(3, 0, 10_000), player(2, 1, 5000), player(4, 1, 5000)],
    });
    const words = resultWords(teams, 1);
    expect(words.theirName).toBe("The other team");
    expect(words.line).toBe("You hoarded 10 more gems than the other team.");
    expect(sideScore(words.us)).toBe(20_000);
  });
});

describe("the outcome and the rating", () => {
  it("reads the outcome from the winner", () => {
    expect(outcomeOf(-1, undefined)).toBe("draw");
    expect(outcomeOf(0, undefined)).toBe("over");
    expect(outcomeOf(1, player(1, 1, 0))).toBe("victory");
    expect(outcomeOf(0, player(1, 1, 0))).toBe("defeat");
  });

  it("signs a rating change", () => {
    expect(signedRating(12)).toBe("+12");
    expect(signedRating(-8)).toBe("-8");
    expect(signedRating(0)).toBe("0");
    expect(ratingTone(12)).toBe("up");
    expect(ratingTone(-8)).toBe("down");
    expect(ratingTone(0)).toBe("");
  });
});

describe("profileShowsResult", () => {
  it("waits for the experience of the match to reach the profile, then stops the reads", () => {
    const before = playerProfile({ xp: 100 });
    expect(profileShowsResult(playerProfile({ xp: 100 }), before, 30)).toBe(false);
    expect(profileShowsResult(playerProfile({ xp: 130 }), before, 30)).toBe(true);
  });

  it("reads once when there is nothing to wait for", () => {
    expect(profileShowsResult(playerProfile(), null, 30)).toBe(true);
    expect(profileShowsResult(playerProfile(), playerProfile(), undefined)).toBe(true);
  });
});
