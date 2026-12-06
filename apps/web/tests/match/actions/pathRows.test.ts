import { Fork, type MatchView, type SeatView } from "@kingofthemine/core";
import { describe, expect, it, vi } from "vitest";
import type { Session } from "../../../src/lib/session.ts";
import { pathName, pathRows } from "../../../src/match/actions/pathRows.ts";
import type { ActionProps } from "../../../src/match/actions/rows.ts";

/** A seat at two milestones, the Prospectors' and the Instinct's; what each path would give, as the server computed it. */
const seat = (fields: Partial<SeatView> = {}) =>
  ({
    seat: 0,
    buildings: [0, 10, 0, 0, 0, 0, 0],
    upgrades: [1, 2],
    forkOpen: [true, false, true],
    pathGain: [
      [2_000, 15_000],
      [0, 0],
      [500, 1_200],
    ],
    paths: [0, 0, 0],
    ...fields,
  }) as unknown as SeatView;

const view = (status = "running") => ({ id: 1, status, finalRushSeconds: 20 }) as unknown as MatchView;

const props = (me: SeatView, matchView = view(), client: object = {}) =>
  ({ view: matchView, me, target: null, t: 100, stock: 0, session: { client } as Session }) as unknown as ActionProps;

describe("pathRows", () => {
  it("puts each open fork in its sheet, with what each path gives now", () => {
    const [prospectors, ...others] = pathRows(props(seat()), "Build");
    expect(others).toEqual([]);
    expect(prospectors?.name).toBe("10 Prospectors: pick a path");
    expect(prospectors?.badge).toBe("Free");
    expect(prospectors?.what).toBe("Deep Veins: +2.00 / s now · Cheap Picks: 15 gems off the next Prospector");
    expect(prospectors?.buttons.map((button) => [button.label, button.why])).toEqual([
      ["Deep Veins", null],
      ["Cheap Picks", null],
    ]);
    const [instinct] = pathRows(props(seat()), "Click");
    expect(instinct?.name).toBe("Instinct level 2: pick a path");
    expect(instinct?.what).toBe("Sharp Instinct: +0.5 gems a tap now · Final Rush: +1.2 gems a tap in the last 20 s");
  });

  it("shows no fork outside a running match", () => {
    expect(pathRows(props(seat(), view("ended")), "Build")).toEqual([]);
  });

  it("takes a path with the client's move", () => {
    const client = { choosePath: vi.fn() };
    void pathRows(props(seat(), view(), client), "Build")[0]?.buttons[1]?.run?.();
    expect(client.choosePath).toHaveBeenCalledWith(1, Fork.Prospectors, 2);
  });
});

describe("pathName", () => {
  it("names the path a seat took at a fork, or nothing before it took one", () => {
    const took = seat({ paths: [2, 0, 1] });
    expect(pathName(took, Fork.Prospectors)).toBe("Cheap Picks");
    expect(pathName(took, Fork.Pickaxe)).toBeNull();
    expect(pathName(took, Fork.Instinct)).toBe("Sharp Instinct");
  });
});
