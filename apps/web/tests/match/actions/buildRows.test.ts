import { Building, Craft, type SeatView } from "@kingofthemine/core";
import { describe, expect, it, vi } from "vitest";
import { buildRows } from "../../../src/match/actions/buildRows.ts";
import { notInLevel, whyNotSpendFor } from "../../../src/match/actions/rows.ts";
import { actionProps, type ClientDouble, matchView, seatView, sessionDouble } from "../../fixtures.ts";

/** A seat with 3 Prospectors; each mine's price, gain and milestone as the server would send them. */
const seat = (fields: Partial<SeatView> = {}) =>
  seatView({
    buildings: [0, 3, 0, 0, 0, 0, 0],
    nextCost: [0, 10_000, 100_000, 1_000_000, 0, 0, 2_000_000],
    buildingGain: [0, 1_000, 5_000, 20_000, 0, 0, 30_000],
    nextMilestone: [0, 4, 10, 0, 0, 0, 0],
    crafts: [0, 0, 0, 0],
    craftCost: [50_000, 60_000, 70_000, 80_000],
    craftGain: [1_500, 0, 0, 0],
    ...fields,
  });

const view = matchView({ craftMineBP: 15_000 });

const rows = (me: SeatView, stock = 10_000, client: ClientDouble = {}, shown = view) => {
  const props = actionProps({ view: shown, me, target: null, stock, session: sessionDouble(client) });
  return buildRows(props, whyNotSpendFor(props));
};

describe("buildRows", () => {
  it("marks the mine that pays itself back first, with its gain, payback and milestone", () => {
    const [prospector, shaft, forge] = rows(seat());
    expect(prospector?.name).toBe("Prospector (3)");
    expect(prospector?.badge).toBe("Best");
    expect(prospector?.what).toBe("+1.00 / s · back in 10 s · ×2 for them all!");
    expect(shaft?.name).toBe("Mine Shaft");
    expect(shaft?.badge).toBeUndefined();
    expect(shaft?.what).toBe("+5.00 / s · back in 20 s · 10 more → ×2");
    expect(forge?.what).toBe("+20.00 / s · back in 50 s");
  });

  it("says the milestone's multiplier the server sends", () => {
    const [prospector, shaft] = rows(seat(), 10_000, {}, matchView({ craftMineBP: 15_000, milestoneBP: 15_000 }));
    expect(prospector?.what).toContain(" · ×1.5 for them all!");
    expect(shaft?.what).toContain(" · 10 more → ×1.5");
    expect(shaft?.help).toContain("At 10 Mine Shafts, they all mine ×1.5 as much.");
    expect(rows(seat())[1]?.help).toContain("At 10 Mine Shafts, they all mine twice as much.");
  });

  it("prices each mine, and says what is missing to buy it", () => {
    const [prospector, shaft] = rows(seat());
    expect(prospector?.buttons[0]?.label).toBe("Buy · 10");
    expect(prospector?.buttons[0]?.why).toBeNull();
    expect(shaft?.buttons[0]?.why).toBe("Need 90");
  });

  it("offers the Deep Drill and the craft of an owned mine only with the workshop", () => {
    expect(rows(seat())).toHaveLength(3);
    const [prospector, shaft, , drill] = rows(seat({ workshop: true }));
    expect(drill?.name).toBe("Deep Drill");
    expect(prospector?.buttons.map((button) => button.label)).toEqual(["Buy · 10", "Upgrade · 50"]);
    expect(prospector?.help).toContain("Upgrade, once: Lanterns, all your Prospectors mine 50 % more, +1.50 / s now.");
    expect(shaft?.buttons).toHaveLength(1); // no Mine Shaft yet: nothing to upgrade
  });

  it("shows a craft bought, at the view's bonus", () => {
    const crafted = seat({ workshop: true, crafts: [1, 0, 0, 0] });
    expect(rows(crafted)[0]?.what).toContain(" · Lanterns +50 %");
  });

  it("closes the mines a story level does not open", () => {
    const story = seat({ allowed: { open: 1 << Building.Prospector, attacks: 0, tap: true, chase: true } });
    const [prospector, shaft] = rows(story, 1_000_000);
    expect(prospector?.buttons[0]?.why).toBeNull();
    expect(shaft?.buttons[0]?.why).toBe(notInLevel);
  });

  it("builds and crafts with the client's moves", () => {
    const client = { build: vi.fn(), craft: vi.fn() };
    const [prospector] = rows(seat({ workshop: true }), 100_000, client);
    void prospector?.buttons[0]?.run?.();
    void prospector?.buttons[1]?.run?.();
    expect(client.build).toHaveBeenCalledWith(1, Building.Prospector);
    expect(client.craft).toHaveBeenCalledWith(1, Craft.Lanterns);
  });
});
