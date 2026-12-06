import type { FriendView, FriendsView } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import {
  ago,
  boardScore,
  rankingOf,
  refusalSentence,
  stripLine,
  stripTitle,
  whereText,
} from "../../src/home/friendsText.ts";

const friend = (fields: Partial<FriendView>) =>
  ({
    playerId: 1,
    name: "ann",
    status: "offline",
    seenAt: 0,
    level: 3,
    ratings: [1000, 1000],
    ...fields,
  }) as FriendView;
const friends = (list: FriendView[], me?: FriendView) => ({ friends: list, me }) as FriendsView;

describe("friends' words", () => {
  it("turns the server's refusal into a sentence", () => {
    expect(refusalSentence(new Error("no player is called x"))).toBe("No player is called x.");
    expect(refusalSentence("Already friends!")).toBe("Already friends!");
  });

  it("says how long ago", () => {
    expect(ago(20)).toBe("1 min ago");
    expect(ago(7200)).toBe("2 h ago");
    expect(ago(100_000)).toBe("yesterday");
    expect(ago(5 * 86_400)).toBe("5 days ago");
  });

  it("says where a friend is", () => {
    expect(whereText(friend({ status: "online" }), 100)).toBe("Online");
    expect(whereText(friend({ status: "match", matchEndAt: 190 }), 100)).toBe("In a match · 1:30 left");
    expect(whereText(friend({ status: "match" }), 100)).toBe("In a match");
    expect(whereText(friend({ seenAt: 40 }), 100)).toBe("Seen 1 min ago");
    expect(whereText(friend({}), 100)).toBe("Offline");
  });
});

describe("the home page's strip", () => {
  it("is titled by who is online", () => {
    expect(stripTitle(null)).toBe("Friends");
    expect(stripTitle(friends([]))).toBe("Add your first friend");
    expect(stripTitle(friends([friend({ status: "online" }), friend({})]))).toBe("Friends · 1 online");
  });

  it("says who plays, or who is online", () => {
    expect(stripLine(null, 0)).toBe("Looking for your friends…");
    expect(stripLine(friends([]), 0)).toBe("By their name, or from their card in the ranking");
    expect(stripLine(friends([friend({ status: "match" })]), 0)).toBe("ann · In a match");
    expect(stripLine(friends([friend({ status: "match" }), friend({ status: "match", name: "" })]), 0)).toBe(
      "2 playing now",
    );
    expect(stripLine(friends([friend({ status: "online" }), friend({ status: "online", name: "bob" })]), 0)).toBe(
      "ann and bob are online",
    );
    expect(stripLine(friends([friend({})]), 0)).toBe("Invite them when they're online");
  });
});

describe("the ranking among friends", () => {
  it("scores each board", () => {
    const ann = friend({ level: 7, ratings: [1100, 950] });
    expect(boardScore(ann, "1v1")).toBe(1100);
    expect(boardScore(ann, "2v2")).toBe(950);
    expect(boardScore(ann, "level")).toBe(7);
    expect(boardScore(friend({ ratings: [] }), "2v2")).toBe(1000);
  });

  it("ranks you among your friends, first among equals", () => {
    const view = friends(
      [friend({ playerId: 1, ratings: [1200, 0] }), friend({ playerId: 2, ratings: [1000, 0] })],
      friend({ playerId: 9, ratings: [1000, 0] }),
    );
    expect(rankingOf(view, "1v1").map((entry) => [entry.playerId, entry.you])).toEqual([
      [1, false],
      [9, true],
      [2, false],
    ]);
  });
});
