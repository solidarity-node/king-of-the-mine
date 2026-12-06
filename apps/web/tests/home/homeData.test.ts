import { describe, expect, it } from "vitest";
import { moreItems } from "../../src/home/HomeMore.tsx";
import { newestUnfinished } from "../../src/home/useHomeData.ts";
import { playerMatch } from "../fixtures.ts";

describe("newestUnfinished", () => {
  it("finds the newest match still going on", () => {
    const matches = [
      playerMatch({ id: 3, status: "running" }),
      playerMatch({ id: 9, status: "settled" }),
      playerMatch({ id: 5, status: "lobby" }),
    ];
    expect(newestUnfinished(matches)?.id).toBe(5);
    expect(newestUnfinished([playerMatch({ status: "cancelled" })])).toBeNull();
    expect(newestUnfinished(null)).toBeNull();
  });
});

describe("moreItems", () => {
  const note = (items: ReturnType<typeof moreItems>, key: string) => items.find((item) => item.key === key)?.note;

  it("says where my match stands, or how many I played", () => {
    expect(note(moreItems(playerMatch({ id: 4 }), [], null), "myMatches")).toBe("#4 is running");
    expect(note(moreItems(null, [playerMatch(), playerMatch()], null), "myMatches")).toBe("2 played");
    expect(note(moreItems(null, null, null), "myMatches")).toBe("0 played");
  });

  it("counts the open matches", () => {
    expect(note(moreItems(null, null, []), "join")).toBe("None open now");
  });
});
