import { describe, expect, it } from "vitest";
import { AttackKind, Building, Race, type MatchView, type SeatView } from "@clickerwars/core";
import { decide } from "./brain.ts";

function seat(over: Partial<SeatView>): SeatView {
  return {
    seat: 0, playerId: 1, name: "", team: 0, race: Race.Gnome, revealed: true, surrendered: false,
    stock: 100_000, produced: 0, rate: 1_000, nextChangeAt: 0,
    buildings: [1, 0, 0, 0, 0], nextCost: [0, 60_000, 400_000, 3_000_000, 100_000],
    buildingGain: [0, 1_250, 6_250, 37_500, 0], protection: 0, attackTravel: [20, 25],
    rushGain: 18_000, rushReadyAt: 9e9,
    attackCost: [55_000, 85_000], attackReadyAt: [0, 0], inFlight: 0,
    ferretCost: 40_000, ferrets: 0, hideUntil: 0, hideReadyAt: 0, raidShieldUntil: 0,
    effects: [], powerUsed: false,
    ...over,
  };
}

function match(players: SeatView[], over: Partial<MatchView> = {}): MatchView {
  return {
    id: 1, format: 0, length: 0, status: "running", now: 1_000, createdAt: 0, lobbyDeadline: 0,
    revealDeadline: 0, startAt: 990, endAt: 1_290, ranked: false, forfeitTeam: -1,
    ratsDuration: 45, hideDuration: 20, raidShieldDuration: 30,
    players, incoming: [], log: [], ...over,
  };
}

const enemy = (over: Partial<SeatView> = {}) => seat({ seat: 1, playerId: 2, team: 1, stock: 50_000, ...over });

describe("bot brain", () => {
  it("reveals, then settles at the end", () => {
    const me = seat({ revealed: false });
    expect(decide(match([me, enemy()], { status: "reveal" }), me)).toEqual({ kind: "reveal" });
    expect(decide(match([me, enemy()], { status: "ended" }), me)).toEqual({ kind: "settle" });
    expect(decide(match([me, enemy()], { status: "lobby" }), me)).toEqual({ kind: "wait" });
  });

  it("rushes when the rush is ready", () => {
    const me = seat({ rushReadyAt: 0 });
    expect(decide(match([me, enemy()]), me)).toEqual({ kind: "rush" });
  });

  it("builds what pays back before the end", () => {
    const me = seat({});
    expect(decide(match([me, enemy()]), me)).toEqual({ kind: "build", building: Building.Prospector });
  });

  it("does not build what cannot pay back in time", () => {
    // 60 gems for 1.25 per second: 48 s to pay back, ×1.3 = 62 s, more than the 50 s left.
    const me = seat({});
    expect(decide(match([me, enemy()], { endAt: 1_050 }), me)).toEqual({ kind: "wait" });
  });

  it("hides from a raid it can cover", () => {
    const me = seat({ stock: 400_000 });
    const raid = { id: 1, kind: AttackKind.Raid, from: 1, to: 0, launchedAt: 990, arriveAt: 1_015 };
    expect(decide(match([me, enemy()], { incoming: [raid] }), me)).toEqual({ kind: "hide" });
    const late = { ...raid, arriveAt: 1_025 }; // beyond the 20 s of hiding
    expect(decide(match([me, enemy()], { incoming: [late] }), me)).not.toEqual({ kind: "hide" });
  });

  it("buys a ferret against rats worth it", () => {
    const me = seat({ rate: 10_000, stock: 100_000 });
    const rats = { id: 1, kind: AttackKind.Rats, from: 1, to: 0, launchedAt: 990, arriveAt: 1_010 };
    expect(decide(match([me, enemy()], { incoming: [rats] }), me)).toEqual({ kind: "ferret" });
  });

  it("raids a rich, unprotected enemy", () => {
    const me = seat({ stock: 100_000, nextCost: [0, 0, 0, 0, 0] });
    const rich = enemy({ stock: 2_000_000 });
    expect(decide(match([me, rich]), me)).toEqual({ kind: "attack", target: 1, attack: AttackKind.Raid });
  });

  it("does not raid a hidden enemy", () => {
    const me = seat({ stock: 100_000, nextCost: [0, 0, 0, 0, 0] });
    const hidden = enemy({ stock: 2_000_000, hideUntil: 1_100 });
    expect(decide(match([me, hidden]), me)).not.toMatchObject({ kind: "attack", attack: AttackKind.Raid });
  });

  it("never attacks a teammate", () => {
    const me = seat({ stock: 100_000, nextCost: [0, 0, 0, 0, 0] });
    const mate = seat({ seat: 1, playerId: 2, team: 0, stock: 5_000_000 });
    expect(decide(match([me, mate]), me)).toEqual({ kind: "wait" });
  });
});
