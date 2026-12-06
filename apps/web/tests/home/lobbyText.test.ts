import { BotLevel, Format, Length, type CampaignView, type ChallengesView, type LevelDef } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import {
  boardNote,
  botHints,
  formatHint,
  lengths,
  playLabel,
  playersName,
  rankedBadge,
  storyLine,
  storyProgress,
  unfinished,
} from "../../src/home/lobbyText.ts";

describe("the home page's words", () => {
  it("offers the short and medium lengths", () => {
    expect(lengths).toEqual([Length.Short, Length.Medium]);
  });

  it("tells a match that still goes on", () => {
    expect(unfinished({ status: "running" } as Parameters<typeof unfinished>[0])).toBe(true);
    expect(unfinished({ status: "settled" } as Parameters<typeof unfinished>[0])).toBe(false);
    expect(unfinished({ status: "cancelled" } as Parameters<typeof unfinished>[0])).toBe(false);
  });

  it("names the formats and says who plays", () => {
    expect(playersName(Format.Duel)).toBe("1 vs 1");
    expect(playersName(Format.Teams)).toBe("2 vs 2");
    expect(formatHint(Format.Duel, true)).toBe("You against one bot");
    expect(formatHint(Format.Teams, false)).toBe("With a teammate: your gems add up");
    expect(botHints[BotLevel.Hard]).toBe("They play like a strong player");
  });

  it("says whether the next match is ranked", () => {
    expect(rankedBadge(true, true, 5)).toBe("● Ranked");
    expect(rankedBadge(false, true, 5)).toBe("Unranked until level 5");
    expect(rankedBadge(false, false, 5)).toBe("Unranked · sign in, ranked from level 5");
  });

  it("words the big button", () => {
    expect(playLabel(8, false, false)).toBe("Unlocks at level 8");
    expect(playLabel(0, true, true)).toBe("Finding bots…");
    expect(playLabel(0, true, false)).toBe("Joining the queue…");
    expect(playLabel(0, false, true)).toBe("Play vs bots");
    expect(playLabel(0, false, false)).toBe("Find a player");
  });
});

describe("the story's progress", () => {
  const levels = [1, 2, 3].map((n) => ({ n, name: `Level ${n}` }) as LevelDef);
  const story = (best: number[]) => ({ levels, best }) as CampaignView;

  it("counts the stars and finds the next level", () => {
    const progress = storyProgress(story([3, 1, 0]));
    expect(progress.stars).toBe(4);
    expect(progress.of).toBe(9);
    expect(progress.next?.n).toBe(3);
    expect(storyLine(progress)).toBe("Level 3 · Level 3 · ★ 4/9");
  });

  it("says when every level is cleared, or before the story is read", () => {
    expect(storyLine(storyProgress(story([3, 3, 2])))).toBe("Every level cleared · ★ 8/9");
    expect(storyLine(null)).toBe("The descent into the mine");
  });
});

describe("boardNote", () => {
  const board = (fields: { ready?: boolean; opened?: boolean; days?: number }) =>
    ({
      chest: { ready: fields.ready ?? false, opened: fields.opened ?? false },
      streak: { days: fields.days ?? 0 },
    }) as ChallengesView;

  it("calls to the chest, then says the day is done", () => {
    expect(boardNote(board({ ready: true }), 3)).toBe("The chest is ready to open!");
    expect(boardNote(board({ ready: true, opened: true }), 3)).toBe("All done today");
  });

  it("shows the streak", () => {
    expect(boardNote(board({ days: 1 }), 1)).toBe("1 day in a row · tap to see them");
    expect(boardNote(board({ days: 4 }), 0)).toBe("4 days in a row · tap to see them");
    expect(boardNote(board({}), 0)).toBe("tap to see them");
  });
});
