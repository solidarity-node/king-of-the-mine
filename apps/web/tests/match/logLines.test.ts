import type { LogEntry, MatchView, SeatView } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import { logKey, logLines } from "../../src/match/logLines.ts";

const seat = (playerId: number, name: string) => ({ playerId, name }) as SeatView;
const entry = (fields: Partial<LogEntry>) => ({ at: 10, from: 0, to: 1, amount: 0, ...fields }) as LogEntry;
const match = (log: LogEntry[]) => ({ players: [seat(7, "ann"), seat(8, "")], log }) as MatchView;

describe("logLines", () => {
  it("tells the log to the reader, newest first", () => {
    const view = match([
      entry({ what: "send", amount: 5000 }),
      entry({ what: "raid", from: 1, to: 0, amount: 2000, at: 11 }),
    ]);
    expect(logLines(view, 7)).toEqual([
      "Player #8's thieves grabbed 2 of your gems and ran for the bridge.",
      "You sent Player #8 5 gems.",
    ]);
  });

  it("tells it the other way to the other player", () => {
    const view = match([entry({ what: "raid_blocked", from: 1, to: 0 })]);
    expect(logLines(view, 8)).toEqual(["ann was safe from your raid."]);
    expect(logLines(view, 7)).toEqual(["You were safe from Player #8's raid."]);
  });

  it("tells an attack sent back by a Sentinel as bounced", () => {
    const view = match([
      entry({ what: "returned", from: 1, to: 0 }),
      entry({ what: "rats", from: 0, to: 1, amount: 1500 }),
    ]);
    expect(logLines(view, 7)).toEqual([
      "The rats bounced back: they eat 1.50 / s of Player #8's mining, for you.",
      "Your Sentinel sent Player #8's attack back.",
    ]);
  });

  it("keeps the newest lines only", () => {
    const view = match(Array.from({ length: 9 }, (_, i) => entry({ what: "surrender", at: i })));
    expect(logLines(view, 7)).toHaveLength(6);
    expect(logLines(view, 7, 2)).toHaveLength(2);
  });
});

describe("logKey", () => {
  it("tells two lines apart by what they say, and the same line in two reads alike", () => {
    const rats = entry({ what: "rats", amount: 1500 });
    expect(logKey(rats)).toBe(logKey({ ...rats }));
    expect(logKey(rats)).not.toBe(logKey({ ...rats, amount: 1600 }));
    expect(logKey(rats)).not.toBe(logKey({ ...rats, at: 11 }));
  });
});
