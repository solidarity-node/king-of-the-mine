import { AttackKind, type IntrusionView, type MatchView, type SeatView, type TrollView } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import type { Session } from "../../../src/lib/session.ts";
import type { ActionProps } from "../../../src/match/actions/rows.ts";
import { resultOf, threatsOf } from "../../../src/match/actions/threats.ts";

const seat = (n: number, name: string) =>
  ({ seat: n, playerId: n + 10, name, team: n, tapPower: 10_000, buildings: [], heroes: [] }) as unknown as SeatView;

const intrusion = (fields: Partial<IntrusionView>): IntrusionView => ({
  id: 5,
  kind: AttackKind.Rats,
  from: 1,
  to: 0,
  landedAt: 90,
  until: 130,
  health: [10_000, 10_000, 0],
  maxHealth: 10_000,
  chasedAt: [0, 0, 95],
  share: [500, 500, 500],
  overAt: 0,
  taken: 3000,
  potential: 9000,
  urgency: 0,
  ...fields,
});

const view = (fields: Partial<MatchView>) =>
  ({
    id: 1,
    status: "running",
    players: [seat(0, "ann"), seat(1, "bob")],
    maxClicksPerSecond: 6,
    intruders: [6, 5, 4, 0, 0, 1, 4],
    ...fields,
  }) as MatchView;

const props = (matchView: MatchView, t = 100): ActionProps =>
  ({
    view: matchView,
    me: matchView.players?.[0],
    target: matchView.players?.[1] ?? null,
    t,
    stock: 0,
    act: () => undefined,
    session: { client: {} } as Session,
  }) as ActionProps;

describe("resultOf", () => {
  it("tells the defender what became of the rats", () => {
    const done = intrusion({ chasedAt: [96, 97, 95], health: [0, 0, 0], overAt: 97 });
    const result = resultOf(view({}), done, true);
    expect(result.text).toBe("You chased all 3 rats");
    expect(result.tone).toBe("safe");
    expect(result.detail).toBe("They took 3 gems; left alone, 9");
  });

  it("tells the attacker, and is red when most were chased", () => {
    const done = intrusion({ chasedAt: [96, 0, 95], overAt: 97 });
    const result = resultOf(view({}), done, false);
    expect(result.text).toBe("ann chased 2 of your 3 rats");
    expect(result.tone).toBe("threat");
    expect(result.detail).toBe("You took 3 gems; left alone, 9");
  });

  it("tells what became of a trap", () => {
    const trap = intrusion({ kind: AttackKind.Trap, setting: 1, health: [0], chasedAt: [96], overAt: 96 });
    expect(resultOf(view({}), trap, true).text).toBe("You cleared bob's glue trap");
    expect(resultOf(view({}), { ...trap, chasedAt: [0] }, false).text).toBe("Your glue trap wore off");
  });
});

describe("threatsOf", () => {
  it("finds nothing in a quiet mine", () => {
    expect(threatsOf(props(view({})))).toEqual([]);
  });

  it("lists the intruders in the player's mine", () => {
    const [threat] = threatsOf(props(view({ intrusions: [intrusion({})] })));
    expect(threat?.key).toBe("intruders");
    expect(threat?.text).toBe("In your mine: 2 rats");
    expect(threat?.button?.label).toBe("Chase ×1");
  });

  it("chases first the intruder the server ranked first", () => {
    const rats = intrusion({ id: 5, health: [30_000], chasedAt: [0], share: [500] });
    const thieves = intrusion({ id: 6, kind: AttackKind.Raid, health: [20_000], chasedAt: [0], share: [4_000] });
    const chaseLabel = (ratsRank: number, thievesRank: number) => {
      const intrusions = [
        { ...rats, urgency: ratsRank },
        { ...thieves, urgency: thievesRank },
      ];
      return threatsOf(props(view({ intrusions })))[0]?.button?.label;
    };
    expect(chaseLabel(1, 0)).toBe("Chase ×2"); // the thief's 2 taps, not the rat's 3
    expect(chaseLabel(0, 1)).toBe("Chase ×3");
  });

  it("tells what an interception would steal of a convoy, as the server computed it", () => {
    const convoy = {
      id: 8,
      kind: AttackKind.Convoy,
      from: 1,
      to: 0,
      launchedAt: 95,
      arriveAt: 115,
      gems: 460_000,
      interceptGems: 230_000,
    };
    const interception = {
      id: 9,
      kind: AttackKind.Intercept,
      from: 1,
      to: 0,
      launchedAt: 98,
      arriveAt: 105,
      convoy: 8,
    };
    const threats = threatsOf(props(view({ incoming: [convoy, interception], interceptShareBP: 5_000 })));
    expect(threats.find((threat) => threat.key === "a9")?.detail).toBe("They would steal 50 %: 230 gems");
  });

  it("announces the troll, then shows it standing", () => {
    const troll: TrollView = { at: 110, until: 140, hp: -1, maxHp: 30, chest: 12_000, damage: [0, 0], over: false };
    expect(threatsOf(props(view({ trolls: [troll] })))[0]?.text).toBe("A troll comes out in 10 s");
    const standing = { ...troll, hp: 20 };
    const [threat] = threatsOf(props(view({ trolls: [standing] }), 120));
    expect(threat?.text).toBe("A troll blocks the tunnel: 20/30");
    expect(threat?.button?.label).toBe("Hit ×6");
  });
});
