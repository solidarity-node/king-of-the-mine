import { AttackKind } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import { soundsBetween, ticks } from "../../src/match/matchSounds.ts";
import { incomingAttack, logEntry, matchView, seatView } from "../fixtures.ts";

describe("ticks", () => {
  it("ticks each of the last three seconds once", () => {
    expect(ticks(3, 4)).toBe(true);
    expect(ticks(3, 3)).toBe(false);
    expect(ticks(5, 6)).toBe(false);
    expect(ticks(null, 1)).toBe(false);
  });
});

describe("soundsBetween", () => {
  it("plays the start and the end, and the result for my team", () => {
    expect(soundsBetween(matchView({ status: "starting" }), matchView(), 0, 0)).toEqual(["go"]);
    expect(soundsBetween(matchView(), matchView({ status: "ended" }), 0, 0)).toEqual(["end"]);
    const settled = matchView({ status: "settled", winner: 1 });
    expect(soundsBetween(matchView({ status: "ended" }), settled, 0, 0)).toEqual(["lose"]);
    expect(soundsBetween(matchView({ status: "ended" }), settled, 1, 1)).toEqual(["win"]);
  });

  it("plays only the start and the end for a spectator", () => {
    const after = matchView({ status: "ended", incoming: [incomingAttack()] });
    expect(soundsBetween(matchView(), after, null, null)).toEqual(["end"]);
  });

  it("plays what leaves, what comes, and what lands in my mine, once", () => {
    const sent = incomingAttack({ id: 8, from: 0, to: 1 });
    const coming = incomingAttack({ id: 9, from: 1, to: 0 });
    const landed = logEntry({ what: "rats", from: 1, to: 0, at: 99 });
    const before = matchView();
    const after = matchView({ incoming: [sent, coming], log: [landed] });
    expect(soundsBetween(before, after, 0, 0)).toEqual(["launch", "incoming", "rats"]);
    expect(soundsBetween(after, after, 0, 0)).toEqual([]);
  });

  it("plays a building and a hire of mine", () => {
    const before = matchView();
    const built = seatView({ buildings: [1, 1, 0, 0, 0, 0, 0] });
    expect(soundsBetween(before, matchView({ players: [built, seatView({ seat: 1 })] }), 0, 0)).toEqual(["build"]);
  });

  it("plays nothing across two matches", () => {
    const other = matchView({ id: 2, incoming: [incomingAttack({ kind: AttackKind.Raid })] });
    expect(soundsBetween(matchView(), other, 0, 0)).toEqual([]);
  });
});
