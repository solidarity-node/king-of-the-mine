import type { MatchView, SeatView } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import type { Session } from "../../../src/lib/session.ts";
import type { ActionButton, ActionProps, SheetItem } from "../../../src/match/actions/rows.ts";
import { teamRows } from "../../../src/match/actions/teamRows.ts";

const seat = (n: number, team: number) =>
  ({
    seat: n,
    playerId: n + 10,
    name: `p${n}`,
    team,
    sendReadyAt: 0,
    decoyCost: 20_000,
    decoyReadyAt: 0,
  }) as unknown as SeatView;

/** A 2v2 where the view sets every fee and limit: the rows apply them as they are. */
const view = {
  id: 1,
  status: "running",
  players: [seat(0, 0), seat(1, 0), seat(2, 1), seat(3, 1)],
  sendFeeBP: 2_000,
  convoyFeeBP: 800,
  interceptShareBP: 5_000,
  minSend: 1_000,
  convoyTravel: 15,
  endAt: 1_000,
} as unknown as MatchView;

const rows = (stock: number) =>
  teamRows(
    { view, me: view.players![0]!, t: 100, stock, session: { client: {} } as Session } as unknown as ActionProps,
    () => null,
  ) as Array<SheetItem & { key?: string; what?: string; help?: string; buttons?: ActionButton[] }>;

describe("teamRows", () => {
  it("shows what reaches the teammate once the view's fees are lost", () => {
    const [, send, convoy] = rows(100_000);
    expect(send?.what).toBe("They get 20 or 40 at once · 20 % is lost on the way");
    expect(convoy?.what).toContain("They get 46 in 15 s · 8 % lost");
    expect(convoy?.help).toContain("steals 50 % of it");
  });

  it("refuses a send below the view's minimum", () => {
    const [, send] = rows(3_000); // a quarter of 3 gems is less than one gem
    expect(send?.buttons?.[0]?.why).toBe("Too few");
    expect(send?.buttons?.[1]?.why).toBeNull();
  });
});
