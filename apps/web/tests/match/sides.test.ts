import { Format } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import { sidesOf, teamStocks, viewpointOf } from "../../src/match/sides.ts";
import { matchView, seatView } from "../fixtures.ts";

/** A 2v2: seats 0 and 1 against seats 2 and 3, players 10 to 13. */
const teams = (fields: { surrendered?: number } = {}) =>
  matchView({
    format: Format.Teams,
    players: [0, 1, 2, 3].map((seat) =>
      seatView({ seat, team: seat < 2 ? 0 : 1, stock: (seat + 1) * 1_000, surrendered: seat === fields.surrendered }),
    ),
  });

describe("viewpointOf", () => {
  it("sees the match from my seat, else from the player watched, else from the first seat", () => {
    const view = teams();
    expect(viewpointOf(view, 12, 11)?.seat).toBe(2);
    expect(viewpointOf(view, 99, 11)?.seat).toBe(1); // a spectator watching player 11
    expect(viewpointOf(view, null, 99)?.seat).toBe(0);
    expect(viewpointOf(matchView({ players: undefined }), null, null)).toBeNull();
  });
});

describe("sidesOf", () => {
  it("finds the teammate, the other team and the opponent shown", () => {
    const view = teams();
    const sides = sidesOf(view, seatView({ seat: 1, team: 0 }), null);
    expect(sides.mate?.seat).toBe(0);
    expect(sides.enemies.map((seat) => seat.seat)).toEqual([2, 3]);
    expect(sides.target?.seat).toBe(2);
    expect(sidesOf(view, seatView({ seat: 1, team: 0 }), 3).target?.seat).toBe(3);
  });

  it("skips an opponent who surrendered, unless picked", () => {
    const sides = sidesOf(teams({ surrendered: 2 }), seatView({ seat: 0, team: 0 }), null);
    expect(sides.target?.seat).toBe(3);
  });
});

describe("teamStocks", () => {
  it("adds up each team, the viewpoint's stock as displayed", () => {
    const view = teams();
    // Seats hold 1, 2, 3 and 4 gems; seat 0 shows 5 with its taps not read back yet.
    expect(teamStocks(view, seatView({ seat: 0, team: 0 }), 100, 5_000)).toEqual({ ours: 7_000, theirs: 7_000 });
    expect(teamStocks(view, seatView({ seat: 3, team: 1 }), 100, 4_000)).toEqual({ ours: 7_000, theirs: 3_000 });
  });
});
