import { describe, expect, it } from "vitest";
import { needText, usableButtons, whyNotSpendFor, type SheetItem } from "../../../src/match/actions/rows.ts";
import { matchView } from "../../fixtures.ts";

describe("whyNotSpendFor", () => {
  const whyNot = (fields: Parameters<typeof matchView>[0], serverTime = 100, stock = 10_000) =>
    whyNotSpendFor({ view: matchView(fields), serverTime, stock });

  it("lets a running match spend what the stock holds", () => {
    expect(whyNot({})(5_000)).toBeNull();
  });

  it("calls the match over at its end, before the server reads it ended", () => {
    // The view still says "running", but the clock passed endAt: the server would refuse the move.
    expect(whyNot({ status: "running", endAt: 1_000 }, 1_000)(5_000)).toBe("Match over");
    expect(whyNot({ status: "ended" })(5_000)).toBe("Match over");
    expect(whyNot({ status: "starting" })(5_000)).toBe("Wait for the start");
  });

  it("waits for a recharge", () => {
    expect(whyNot({})(5_000, 112)).toBe("Ready in 12 s");
  });

  it("rounds the gems missing up, so that a button never reads Need 0", () => {
    expect(whyNot({}, 100, 4_600)(5_000)).toBe("Need 1");
    expect(needText(1)).toBe("Need 1");
    expect(needText(2_000)).toBe("Need 2");
  });
});

describe("usableButtons", () => {
  it("counts the buttons that can be pressed now, not the titles", () => {
    const rows: SheetItem[] = [
      { title: "Attack" },
      {
        key: "a",
        art: "raid",
        name: "A",
        what: "",
        help: "",
        buttons: [
          { label: "go", why: null, run: async () => undefined },
          { label: "no", why: "Need 3", run: async () => undefined },
          { label: "shown only", why: null },
        ],
      },
    ];
    expect(usableButtons(rows)).toBe(1);
  });
});
