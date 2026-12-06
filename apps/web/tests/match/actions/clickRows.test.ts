import { OpenPickaxe, Upgrade, type MatchView, type SeatView } from "@kingofthemine/core";
import { describe, expect, it, vi } from "vitest";
import type { Session } from "../../../src/lib/session.ts";
import { clickRows } from "../../../src/match/actions/clickRows.ts";
import { makeCant, notInLevel, type ActionProps } from "../../../src/match/actions/rows.ts";

/** A tap's gain now and after each upgrade, as the server computes them. */
const seat = (fields: Partial<SeatView> = {}) =>
  ({
    seat: 0,
    upgrades: [2, 0],
    upgradeCost: [4_000, 9_000],
    clickGain: 1_500,
    clickGainAfter: [2_000, 2_500],
    ...fields,
  }) as unknown as SeatView;

const view = { id: 1, status: "running", endAt: 1_000 } as unknown as MatchView;

const rows = (me: SeatView, stock = 5_000, client: object = {}) => {
  const props = { view, me, target: null, t: 100, stock, session: { client } as Session } as unknown as ActionProps;
  return clickRows(props, makeCant(props));
};

describe("clickRows", () => {
  it("shows a tap's gain now and with the next level of each upgrade", () => {
    const [pickaxe, instinct] = rows(seat());
    expect(pickaxe?.name).toBe("Pickaxe (2)");
    expect(pickaxe?.what).toBe("Per tap: 1.5 → 2.0 gems");
    expect(instinct?.what).toBe("Per tap: 1.5 → 2.5 gems · grows with your buildings");
    expect(pickaxe?.buttons[0]?.label).toBe("Buy · 4");
    expect(instinct?.buttons[0]?.why).toBe("Need 4");
  });

  it("says the Instinct gives nothing before the buildings mine", () => {
    const [, instinct] = rows(seat({ clickGainAfter: [2_000, 1_500] }));
    expect(instinct?.what).toBe("Nothing yet: it shares what your buildings mine. Build first");
  });

  it("closes the upgrades a story level does not open", () => {
    const [pickaxe, instinct] = rows(
      seat({ allowed: { open: OpenPickaxe, attacks: 0, tap: true, chase: true } }),
      50_000,
    );
    expect(pickaxe?.buttons[0]?.why).toBeNull();
    expect(instinct?.buttons[0]?.why).toBe(notInLevel);
  });

  it("buys an upgrade with the client's move", () => {
    const client = { upgrade: vi.fn() };
    void rows(seat(), 5_000, client)[0]?.buttons[0]?.run?.();
    expect(client.upgrade).toHaveBeenCalledWith(1, Upgrade.Pickaxe);
  });
});
