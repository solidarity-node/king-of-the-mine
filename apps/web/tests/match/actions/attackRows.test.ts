import { AttackKind, type IncomingAttack, type MatchView, type SeatView } from "@kingofthemine/core";
import { describe, expect, it, vi } from "vitest";
import { attackRows } from "../../../src/match/actions/attackRows.ts";
import { notInLevel, whyNotSpendFor } from "../../../src/match/actions/rows.ts";
import { actionProps, type ClientDouble, matchView, seatView, sessionDouble } from "../../fixtures.ts";

/** A seat whose attacks the server priced and timed (the travel and costs of seatView), with what each takes by target seat. */
const seat = (seatNumber: number, team: number, fields: Partial<SeatView> = {}) =>
  seatView({
    seat: seatNumber,
    team,
    ratsLoss: [0, 2_000, 0, 2_000],
    caveInLoss: [0, 3_000, 0, 3_000],
    raidLoot: [0, 40_000, 0, 40_000],
    trapTaps: [[], [3, 5, 8]],
    trapLoss: [[], [1_000, 600, 300]],
    quakeLoss: [0, 1_200],
    ...fields,
  });

const view = (fields: Partial<MatchView> = {}) => matchView({ players: [seat(0, 0), seat(1, 1)], ...fields });

const rowsOf = (
  match: MatchView,
  {
    me = match.players?.[0] ?? seat(0, 0),
    target = match.players?.[1] ?? null,
    serverTime = 100,
    chosen = 0,
    client = {} as ClientDouble,
  } = {},
) => {
  const props = actionProps({ view: match, me, target, serverTime, session: sessionDouble(client) });
  return attackRows(props, whyNotSpendFor(props), { chosen, pick: () => undefined });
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
    expect(row(rowsOf(view(), { serverTime: 980 }), "rats")?.what).toBe(
      "−2.00 / s for them, ≈ 20 for you · lands in 10 s",
    );
  });

  it("holds every attack back once the view's limit is on the way", () => {
    const busy = rowsOf(view(), { me: seat(0, 0, { inFlight: 2 }) });
    expect(row(busy, "rats")?.buttons[0]?.why).toBe("2 on the way");
    expect(row(busy, "trap")?.buttons[0]?.why).toBe("2 on the way");
  });

  it("refuses an attack that would land after the end", () => {
    expect(row(rowsOf(view(), { serverTime: 995 }), "rats")?.buttons[0]?.why).toBe("Too late");
    // The thieves land in time, but cannot cross back before the end.
    expect(row(rowsOf(view(), { serverTime: 970 }), "raid")?.buttons[0]?.why).toBe("Too late");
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

  it("says the trap costs less than rats only when the prices show it", () => {
    expect(row(rowsOf(view()), "trap")?.help).toContain("It brings you nothing, but it costs less than rats.");
    const dear = seat(0, 0, { trapCost: 9_000 });
    expect(row(rowsOf(view(), { me: dear }), "trap")?.help).toContain("It brings you nothing. Pick its setting");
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
