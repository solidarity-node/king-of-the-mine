import { OpenPickaxe, Upgrade, type SeatView } from "@kingofthemine/core";
import { describe, expect, it, vi } from "vitest";
import { tapRows } from "../../../src/match/actions/tapRows.ts";
import { notInLevel, whyNotSpendFor } from "../../../src/match/actions/rows.ts";
import { actionProps, type ClientDouble, matchView, seatView, sessionDouble } from "../../fixtures.ts";

/** A tap's gain now and after each upgrade, as the server computes them. */
const seat = (fields: Partial<SeatView> = {}) =>
  seatView({
    upgrades: [2, 0],
    upgradeCost: [4_000, 9_000],
    tapGain: 1_500,
    tapGainAfter: [2_000, 2_500],
    ...fields,
  });

const view = matchView();

const rows = (me: SeatView, stock = 5_000, client: ClientDouble = {}) => {
  const props = actionProps({ view, me, target: null, stock, session: sessionDouble(client) });
  return tapRows(props, whyNotSpendFor(props));
};

describe("tapRows", () => {
  it("shows what the Pickaxe adds to a tap and how many taps pay it back", () => {
    const [pickaxe] = rows(seat());
    expect(pickaxe?.name).toBe("Pickaxe (2)");
    // 0.5 more gems a tap: 4 gems back in 8 taps.
    expect(pickaxe?.what).toBe("+0.50 gems per tap · back in 8 taps");
    // The help keeps the gain of one tap now and with the next level, and what it makes at full speed.
    expect(pickaxe?.help).toContain("1.5 → 2.0 gems per tap, so +3.00 / s if you tap at full speed");
    // A part of a tap left over still takes a whole tap.
    expect(rows(seat({ upgradeCost: [4_100, 9_000] }))[0]?.what).toBe("+0.50 gems per tap · back in 9 taps");
  });

  it("shows what the Instinct adds at full speed and how soon it pays back, like the Build rows", () => {
    const [pickaxe, instinct] = rows(seat());
    // 1 more gem a tap, 6 taps a second: +6 a second; 9 gems back in 1.5 s, rounded up.
    expect(instinct?.what).toBe("+6.00 / s at full speed · back in 2 s · grows with your buildings");
    expect(instinct?.help).toContain("1.5 → 2.5 gems per tap now");
    expect(pickaxe?.buttons[0]?.label).toBe("Buy · 4");
    expect(instinct?.buttons[0]?.why).toBe("Need 4");
  });

  it("says the Instinct gives nothing before the buildings mine", () => {
    const [, instinct] = rows(seat({ tapGainAfter: [2_000, 1_500] }));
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
