import { AttackKind, type IncomingAttack, type MatchView, type SeatView } from "@kingofthemine/core";
import { describe, expect, it, vi } from "vitest";
import type { Session } from "../../../src/lib/session.ts";
import { attackRows } from "../../../src/match/actions/attackRows.ts";
import { makeCant, notInLevel, type ActionProps } from "../../../src/match/actions/rows.ts";

/** A seat whose attacks the server priced and timed: travel and cost by AttackKind, what each takes by target seat. */
const seat = (n: number, team: number, fields: Partial<SeatView> = {}) =>
  ({
    seat: n,
    playerId: n + 10,
    name: `p${n}`,
    team,
    surrendered: false,
    inFlight: 0,
    attackTravel: [10, 12, 8, 0, 0, 0, 0],
    attackCost: [5_000, 8_000, 6_000, 0, 0, 0, 0],
    attackReadyAt: [0, 0, 0, 0, 0, 0, 0],
    ratsLoss: [0, 2_000, 0, 2_000],
    caveInLoss: [0, 3_000, 0, 3_000],
    raidLoot: [0, 40_000, 0, 40_000],
    wallwalk: false,
    raidShieldUntil: 0,
    thievesRun: 20,
    trapTravel: 9,
    trapCost: 3_000,
    trapReadyAt: 0,
    trapTaps: [[], [3, 5, 8]],
    trapLoss: [[], [1_000, 600, 300]],
    interceptTravel: 6,
    interceptCost: 4_000,
    interceptReadyAt: 0,
    workshop: false,
    quakeTravel: 7,
    quakeLasts: 40,
    quakeLoss: [0, 1_200],
    quakeCost: 9_000,
    quakeReadyAt: 0,
    ...fields,
  }) as unknown as SeatView;

const view = (fields: Partial<MatchView> = {}) =>
  ({
    id: 1,
    status: "running",
    endAt: 1_000,
    players: [seat(0, 0), seat(1, 1)],
    maxInFlight: 2,
    intruders: [6, 5, 4, 0, 0, 1, 4],
    caveInRefundBP: 5_000,
    ratsDuration: 30,
    caveInDuration: 25,
    raidShieldDuration: 60,
    interceptShareBP: 5_000,
    trapSettings: [
      { cutBP: 3_000, lasts: 20 },
      { cutBP: 2_000, lasts: 30 },
      { cutBP: 1_000, lasts: 60 },
    ],
    incoming: [],
    ...fields,
  }) as unknown as MatchView;

const rowsOf = (
  matchView: MatchView,
  { me = matchView.players![0]!, target = matchView.players![1] ?? null, t = 100, chosen = 0, client = {} } = {},
) => {
  const props = {
    view: matchView,
    me,
    target,
    t,
    stock: 100_000,
    session: { client } as Session,
  } as unknown as ActionProps;
  return attackRows(props, makeCant(props), { chosen, pick: () => undefined });
};

const row = (rows: ReturnType<typeof rowsOf>, key: string) => rows.find((candidate) => candidate.key === key);

describe("attackRows", () => {
  it("attacks nobody without an opponent still in the match", () => {
    const duel = view();
    expect(rowsOf(duel, { target: null })).toEqual([]);
    expect(rowsOf(duel, { target: seat(2, 0) })).toEqual([]); // a teammate
    expect(rowsOf(duel, { target: seat(1, 1, { surrendered: true }) })).toEqual([]);
  });

  it("lists the attacks in their order, each with what it does to the target now", () => {
    const rows = rowsOf(view(), { chosen: 1 });
    expect(rows.map((candidate) => candidate.key)).toEqual(["rats", "raid", "trap", "cavein"]);
    expect(row(rows, "rats")?.what).toBe("−2.00 / s for them, ≈ 60 for you · lands in 10 s");
    expect(row(rows, "rats")?.help).toMatch(/^Six rats run to p1/);
    expect(row(rows, "raid")?.what).toBe("Steal ≈ 40 gems · lands in 12 s");
    expect(row(rows, "trap")?.what).toBe("Glue trap: ≈ −0.60 / s for them for 30 s · lands in 9 s");
    expect(row(rows, "cavein")?.what).toBe("−3.00 / s for them for 25 s · lands in 8 s");
    expect(row(rows, "rats")?.buttons[0]).toMatchObject({ label: "Send · 5", why: null });
  });

  it("cuts what an effect takes by the end of the match", () => {
    expect(row(rowsOf(view(), { t: 980 }), "rats")?.what).toBe("−2.00 / s for them, ≈ 20 for you · lands in 10 s");
  });

  it("holds every attack back once the view's limit is on the way", () => {
    const busy = rowsOf(view(), { me: seat(0, 0, { inFlight: 2 }) });
    expect(row(busy, "rats")?.buttons[0]?.why).toBe("2 on the way");
    expect(row(busy, "trap")?.buttons[0]?.why).toBe("2 on the way");
  });

  it("refuses an attack that would land after the end", () => {
    expect(row(rowsOf(view(), { t: 995 }), "rats")?.buttons[0]?.why).toBe("Too late");
    // The thieves land in time, but cannot cross back before the end.
    expect(row(rowsOf(view(), { t: 970 }), "raid")?.buttons[0]?.why).toBe("Too late");
  });

  it("stops a raid at the target's raid shield, and tells when Wallwalk is armed", () => {
    const shielded = rowsOf(view(), { target: seat(1, 1, { raidShieldUntil: 200 }) });
    expect(row(shielded, "raid")?.buttons[0]?.why).toBe("Raid shield");
    const armed = rowsOf(view(), { me: seat(0, 0, { wallwalk: true }) });
    expect(row(armed, "raid")?.what).toBe("Steal ≈ 40 gems · Wallwalk armed");
  });

  it("gives a cave-in on a mine-less target its refund instead", () => {
    const rows = rowsOf(view(), { me: seat(0, 0, { caveInLoss: [0, 0] }) });
    expect(row(rows, "cavein")?.what).toBe("They have no mine to hit: 50 % of your gems come back");
  });

  it("shows the trap's settings, and keeps the setting picked within them", () => {
    const trap = row(rowsOf(view(), { chosen: 7 }), "trap");
    expect(trap?.what).toMatch(/^Brambles:/);
    expect(trap?.setting?.chosen).toBe(2);
    expect(trap?.setting?.options[0]).toEqual({
      name: "Jaw trap",
      lines: [
        { text: "−30 % · 20 s", meter: 3, tone: "cut" },
        { text: "3 taps", meter: 2, tone: "taps" },
      ],
    });
    expect(row(rowsOf(view({ trapSettings: [] })), "trap")).toBeUndefined();
  });

  it("closes the attacks a story level does not open", () => {
    const me = seat(0, 0, { allowed: { open: 0, attacks: 1 << AttackKind.Trap, tap: true, chase: true } });
    const rows = rowsOf(view(), { me });
    expect(row(rows, "rats")?.buttons[0]?.why).toBe(notInLevel);
    expect(row(rows, "trap")?.buttons[0]?.why).toBeNull();
  });

  it("offers to intercept the other team's convoys only, while there is time", () => {
    const convoy = (id: number, from: number, to: number, arriveAt: number): IncomingAttack => ({
      id,
      kind: AttackKind.Convoy,
      from,
      to,
      launchedAt: 95,
      arriveAt,
      gems: 460_000,
      interceptGems: 230_000,
    });
    const teams = view({
      players: [seat(0, 0), seat(1, 1), seat(2, 0), seat(3, 1)],
      incoming: [convoy(8, 1, 3, 120), convoy(9, 2, 0, 120), convoy(10, 3, 1, 105)],
    });
    const rows = rowsOf(teams).filter((candidate) => candidate.key.startsWith("intercept"));
    expect(rows.map((candidate) => candidate.key)).toEqual(["intercept8", "intercept10"]);
    expect(rows[0]?.name).toBe("Intercept p1's convoy");
    expect(rows[0]?.what).toBe("Steal 50 %: 230 gems · lands in 6 s, the convoy in 20 s");
    expect(rows[0]?.buttons[0]?.why).toBeNull();
    expect(rows[1]?.buttons[0]?.why).toBe("Too late");
  });

  it("adds the workshop's quake, which needs buildings to shake", () => {
    const quake = row(rowsOf(view(), { me: seat(0, 0, { workshop: true }) }), "quake");
    expect(quake?.what).toBe("−1.20 / s for them for 40 s · lands in 7 s");
    expect(quake?.help).toContain("four tremors land in 7 s");
    const idle = row(rowsOf(view(), { me: seat(0, 0, { workshop: true, quakeLoss: [0, 0] }) }), "quake");
    expect(idle?.what).toBe("Their buildings mine nothing yet");
    expect(idle?.buttons[0]?.why).toBe("No mine");
  });

  it("sends an attack and a trap with the client's move", () => {
    const client = { attack: vi.fn() };
    const rows = rowsOf(view(), { chosen: 1, client });
    void row(rows, "raid")?.buttons[0]?.run?.();
    void row(rows, "trap")?.buttons[0]?.run?.();
    expect(client.attack).toHaveBeenCalledWith(1, 1, AttackKind.Raid);
    expect(client.attack).toHaveBeenCalledWith(1, 1, AttackKind.Trap, 1);
  });
});
