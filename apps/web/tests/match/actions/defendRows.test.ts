import type { MatchView, SeatView } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import type { Session } from "../../../src/lib/session.ts";
import { defendRows } from "../../../src/match/actions/defendRows.ts";
import { makeCant, type ActionButton, type ActionProps, type SheetItem } from "../../../src/match/actions/rows.ts";

/** A seat with one Strongbox and one Guard post (buildings by Building); the protection as the server computes it, in basis points. */
const seat = (fields: Partial<SeatView> = {}) =>
  ({
    seat: 0,
    workshop: false,
    buildings: [0, 0, 0, 0, 1, 1, 0],
    nextCost: [0, 0, 0, 0, 20_000, 30_000, 0],
    protection: 2_500,
    protectionNext: 4_000,
    protectionReinforced: 6_000,
    crafts: [0, 0, 0, 0],
    craftCost: [0, 0, 0, 45_000],
    ...fields,
  }) as unknown as SeatView;

const view = { id: 1, status: "running", endAt: 1_000, maxGuardPosts: 3 } as unknown as MatchView;

type Row = SheetItem & { key?: string; name?: string; what?: string; help?: string; buttons?: ActionButton[] };

const rows = (me: SeatView, stock = 100_000) => {
  const props = { view, me, target: null, t: 100, stock, session: { client: {} } as Session } as unknown as ActionProps;
  return defendRows(props, makeCant(props)) as Row[];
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

  it("names a Guard post without a count before the first", () => {
    const none = seat({ buildings: [0, 0, 0, 0, 0, 0, 0] });
    expect(rows(none)[2]?.name).toBe("Guard post");
  });
});
