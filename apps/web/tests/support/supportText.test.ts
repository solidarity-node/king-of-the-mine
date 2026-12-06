import { Format, Length, supportTopics } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import {
  dayText,
  matchLabel,
  purchaseLabel,
  topicAsks,
  topicIcons,
  topicNotes,
} from "../../src/support/supportText.ts";
import { playerMatch } from "../fixtures.ts";

describe("the support page's words", () => {
  it("has an icon, a note and a question for every topic the server takes", () => {
    for (const topic of supportTopics) {
      expect(topicIcons[topic]).toBeTruthy();
      expect(topicNotes[topic]).toBeTruthy();
      expect(topicAsks[topic].hint).toBeTruthy();
    }
  });

  it("names a day as today, yesterday, or its date", () => {
    const now = Math.floor(new Date(2026, 11, 7, 15, 0).getTime() / 1000);
    expect(dayText(now - 3600, now)).toBe("Today");
    expect(dayText(now - 86_400, now)).toBe("Yesterday");
    expect(dayText(Math.floor(new Date(2026, 11, 3, 9, 0).getTime() / 1000), now)).toBe("Dec 3");
  });

  it("names a match by its number, format, length and status", () => {
    const match = playerMatch({ id: 318, format: Format.Teams, length: Length.Short, status: "settled" });
    expect(matchLabel(match, [180, 300, 900])).toBe("#318 · 2v2 · 3 min · finished");
    expect(matchLabel(match, undefined)).toBe("#318 · 2v2 · Short · finished");
  });

  it("names a purchase by what it was and when", () => {
    const at = Math.floor(new Date(2026, 11, 6, 18, 42).getTime() / 1000);
    expect(purchaseLabel({ id: "demo-1", name: "Pouch · 400 diamonds", at })).toBe(
      "Pouch · 400 diamonds · Dec 6, 18:42",
    );
  });
});
