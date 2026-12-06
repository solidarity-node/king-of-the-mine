import type { SeatView } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import { defendRows } from "../../../src/match/actions/defendRows.ts";
import { whyNotSpendFor } from "../../../src/match/actions/rows.ts";
import { actionProps, anyItems, matchView, seatView } from "../../fixtures.ts";

/** A seat with one Strongbox and one Guard post (buildings by Building); the protection as the server computes it, in basis points. */
const seat = (fields: Partial<SeatView> = {}) =>
  seatView({
    buildings: [0, 0, 0, 0, 1, 1, 0],
    nextCost: [0, 0, 0, 0, 20_000, 30_000, 0],
    protection: 2_500,
    protectionNext: 4_000,
    protectionReinforced: 6_000,
    crafts: [0, 0, 0, 0],
    craftCost: [0, 0, 0, 45_000],
    ...fields,
  });

const view = matchView({ maxGuardPosts: 3 });

const rows = (me: SeatView, stock = 100_000, shown = view) => {
  const props = actionProps({ view: shown, me, target: null, stock });
  return anyItems(defendRows(props, whyNotSpendFor(props)));
};

describe("defendRows", () => {
  it("shows the share kept safe from raids now and with one more Strongbox", () => {
    const [title, box] = rows(seat());
    expect(title).toEqual({ title: "Defend" });
    expect(box?.what).toBe("Safe from raids: 25 % → 40 %");
    expect(box?.buttons?.[0]?.label).toBe("Buy · 20");
    expect(box?.buttons?.[0]?.why).toBeNull();
  });

  it("says Max once one more Strongbox adds nothing", () => {
    const [, box] = rows(seat({ protectionNext: 2_500 }));
    expect(box?.buttons?.[0]?.why).toBe("Max");
  });

  it("offers to reinforce the Strongboxes with the workshop only", () => {
    expect(rows(seat())[1]?.buttons).toHaveLength(1);
    const [, box] = rows(seat({ workshop: true }));
    expect(box?.buttons?.[1]?.label).toBe("Reinforce · 45");
    expect(box?.help).toContain("60 % with the ones you have");
    expect(rows(seat({ workshop: true, crafts: [0, 0, 0, 1] }))[1]?.what).toContain(" · reinforced");
  });

  it("counts the Guard posts up to the view's limit", () => {
    const [, , guard] = rows(seat());
    expect(guard?.name).toBe("Guard post (1)");
    expect(guard?.what).toBe("Taps intruders for you: 1 → 2 a second · up to 3");
    const full = rows(seat({ buildings: [0, 0, 0, 0, 1, 3, 0] }))[2];
    expect(full?.what).toBe("Taps intruders for you: 3 a second · 3 at most");
    expect(full?.buttons?.[0]).toMatchObject({ label: "Max", why: "Max" });
  });

  it("says the Guard posts' rhythm and tap the server sends", () => {
    const [, , guard] = rows(seat(), 100_000, matchView({ maxGuardPosts: 3, guardTapEvery: 2, guardTapBP: 5_000 }));
    expect(guard?.what).toBe("Taps intruders for you: 0.5 → 1 a second · up to 3");
    expect(guard?.help).toContain(
      "for you, every 2 s: the one the Chase button aims at. Each of its taps counts half of one of your taps.",
    );
    expect(rows(seat())[2]?.help).toContain("for you, once a second:");
  });

  it("names a Guard post without a count before the first", () => {
    const none = seat({ buildings: [0, 0, 0, 0, 0, 0, 0] });
    expect(rows(none)[2]?.name).toBe("Guard post");
  });
});
