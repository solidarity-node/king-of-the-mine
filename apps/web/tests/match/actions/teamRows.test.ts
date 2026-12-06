import { Format } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import { teamRows } from "../../../src/match/actions/teamRows.ts";
import { actionProps, anyItems, matchView, seatView } from "../../fixtures.ts";

const seat = (seatNumber: number, team: number) =>
  seatView({ seat: seatNumber, team, sendReadyAt: 0, decoyCost: 20_000, decoyReadyAt: 0 });

/** A 2v2 where the view sets every fee and limit: the rows apply them as they are. */
const view = matchView({
  format: Format.Teams,
  players: [seat(0, 0), seat(1, 0), seat(2, 1), seat(3, 1)],
  sendFeeBP: 2_000,
  convoyFeeBP: 800,
  interceptShareBP: 5_000,
  minSend: 1_000,
  convoyTravel: 15,
});

const rows = (stock: number) => anyItems(teamRows(actionProps({ view, target: null, stock }), () => null));

describe("teamRows", () => {
  it("shows what reaches the teammate once the view's fees are lost", () => {
    const [, send, convoy] = rows(100_000);
    expect(send?.what).toBe("They get 20 or 40 at once · 20 % is lost on the way");
    expect(convoy?.what).toContain("They get 46 in 15 s · 8 % lost");
    expect(convoy?.help).toContain("steals 50 % of it");
  });

  it("says the fake convoy costs less than the interception it baits only when the prices show it", () => {
    const decoy = (interceptCost: number) => {
      const players = [seat(0, 0), seat(1, 0), { ...seat(2, 1), interceptCost }, { ...seat(3, 1), interceptCost }];
      const shown = matchView({ ...view, players });
      return anyItems(teamRows(actionProps({ view: shown, target: null, stock: 100_000 }), () => null))[3];
    };
    expect(decoy(30_000)?.help).toContain("It costs 20, less than the interception it baits: if they go for it");
    expect(decoy(10_000)?.help).toContain("It costs 20: if they go for it, they pay for nothing.");
  });

  it("refuses a send below the view's minimum", () => {
    const [, send] = rows(3_000); // a quarter of 3 gems is less than one gem
    expect(send?.buttons?.[0]?.why).toBe("Too few");
    expect(send?.buttons?.[1]?.why).toBeNull();
  });
});
