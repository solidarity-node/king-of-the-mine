import { AttackKind, type IntrusionView, type MatchView, type SeatView } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import {
  chaseKey,
  pendingOf,
  settleChases,
  takeUnsent,
  tapsInHand,
  type Chases,
} from "../../src/match/useChaseTaps.ts";

const power = 10_000; // one tap takes a full health point

/** Rats whose health is read as `health`, in basis points of a tap. */
const rats = (id: number, health: number[]): IntrusionView => ({
  id,
  kind: AttackKind.Rats,
  from: 1,
  to: 0,
  landedAt: 90,
  until: 130,
  health,
  maxHealth: 30_000,
  chasedAt: health.map(() => 0),
  share: health.map(() => 500),
  overAt: 0,
  taken: 0,
  potential: 0,
  urgency: 0,
});

const read = (intrusions: IntrusionView[]) => ({ id: 1, intrusions }) as unknown as MatchView;

describe("the taps on intruders", () => {
  it("sends the taps not sent yet, counted from the health the read shows", () => {
    const chases: Chases = new Map([[chaseKey(5, 1), { unsent: 2, sent: 0, base: 0, since: 0 }]]);
    expect(takeUnsent(chases, read([rats(5, [30_000, 20_000])]), 1_000)).toEqual([{ attack: 5, intruder: 1, hits: 2 }]);
    expect(chases.get(chaseKey(5, 1))).toEqual({ unsent: 0, sent: 2, base: 20_000, since: 1_000 });
    expect(takeUnsent(chases, read([]), 1_100)).toEqual([]); // nothing new to send
  });

  it("sends at most one move's worth of intruders at a time", () => {
    const chases: Chases = new Map(
      Array.from({ length: 20 }, (_, i) => [chaseKey(5, i), { unsent: 1, sent: 0, base: 0, since: 0 }] as const),
    );
    expect(takeUnsent(chases, read([]))).toHaveLength(16);
    expect(takeUnsent(chases, read([]))).toHaveLength(4);
  });

  it("takes off an intruder's health the taps the read does not show yet", () => {
    const chase = { unsent: 1, sent: 2, base: 30_000, since: 1_000 };
    expect(pendingOf(chase, 30_000, power)).toBe(3); // the read shows none of them
    expect(pendingOf(chase, 20_000, power)).toBe(2); // one sent tap is in the read
    expect(pendingOf(undefined, 30_000, power)).toBe(0);
  });

  it("forgets the taps sent once a read shows them all", () => {
    const chases: Chases = new Map([[chaseKey(5, 0), { unsent: 0, sent: 2, base: 30_000, since: 1_000 }]]);
    settleChases(chases, read([rats(5, [20_000])]), power, 1_500);
    expect(chases.get(chaseKey(5, 0))?.sent).toBe(2); // one of two counted: still on its way
    settleChases(chases, read([rats(5, [10_000])]), power, 1_600);
    expect(chases.get(chaseKey(5, 0))?.sent).toBe(0);
  });

  it("trusts the read after 3 seconds: the server did not count the taps it shows no trace of", () => {
    const chases: Chases = new Map([[chaseKey(5, 0), { unsent: 0, sent: 2, base: 30_000, since: 1_000 }]]);
    settleChases(chases, read([rats(5, [30_000])]), power, 4_000);
    expect(chases.get(chaseKey(5, 0))?.sent).toBe(2);
    settleChases(chases, read([rats(5, [30_000])]), power, 4_001);
    expect(chases.get(chaseKey(5, 0))?.sent).toBe(0);
  });

  it("forgets the taps on an attack the read no longer has", () => {
    const chases: Chases = new Map([[chaseKey(5, 0), { unsent: 0, sent: 2, base: 20_000, since: 1_000 }]]);
    settleChases(chases, read([]), power, 1_100);
    expect(chases.get(chaseKey(5, 0))?.sent).toBe(0);
  });

  it("counts the taps in hand from the mining bank, less the chases not read yet", () => {
    const view = { startAt: 0, mineWindow: 10, maxClicksPerSecond: 6 } as unknown as MatchView;
    const me = { minedAt: 100, mineBank: 1_000 } as unknown as SeatView;
    const chases: Chases = new Map([[chaseKey(5, 0), { unsent: 1, sent: 2, base: 30_000, since: 1_000 }]]);
    // 1.5 seconds in the bank hold 9 taps; 3 went to the rats.
    expect(tapsInHand(view, me, 100.5, chases)).toBe(6);
  });
});
