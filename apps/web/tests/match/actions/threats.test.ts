import { AttackKind, type MatchView, type SeatView } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import type { ActionProps } from "../../../src/match/actions/rows.ts";
import { resultOf, threatsOf } from "../../../src/match/actions/threats.ts";
import { actionProps, incomingAttack, intrusionView, matchView, seatView, trollView } from "../../fixtures.ts";

const intrusion = intrusionView;

const view = (fields: Partial<MatchView>) =>
  matchView({ players: [seatView({ seat: 0, name: "ann" }), seatView({ seat: 1, name: "bob" })], ...fields });

const props = (match: MatchView, serverTime = 100, fields: Partial<ActionProps> = {}): ActionProps =>
  actionProps({ view: match, serverTime, stock: 0, ...fields });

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
    const convoy = incomingAttack({
      id: 8,
      kind: AttackKind.Convoy,
      arriveAt: 115,
      gems: 460_000,
      interceptGems: 230_000,
    });
    const interception = incomingAttack({
      id: 9,
      kind: AttackKind.Intercept,
      launchedAt: 98,
      arriveAt: 105,
      convoy: 8,
    });
    const threats = threatsOf(props(view({ incoming: [convoy, interception], interceptShareBP: 5_000 })));
    expect(threats.find((threat) => threat.key === "a9")?.detail).toBe("They would steal 50 %: 230 gems");
  });

  it("announces the troll, then shows it standing", () => {
    const troll = trollView();
    expect(threatsOf(props(view({ trolls: [troll] })))[0]?.text).toBe("A troll comes out in 10 s");
    const standing = { ...troll, hp: 20 };
    const [threat] = threatsOf(props(view({ trolls: [standing] }), 120));
    expect(threat?.text).toBe("A troll blocks the tunnel: 20/30");
    expect(threat?.button?.label).toBe("Hit ×6");
  });
});

describe("the threats of an attack on its way", () => {
  /** A seat with the workshop's Crystal Shield ready: 5 gems, 10 seconds of shield. */
  const shielded = (fields: Partial<SeatView> = {}) =>
    seatView({
      seat: 0,
      name: "ann",
      workshop: true,
      boosts: [
        { cost: 1_000, readyAt: 0, until: 0, blockedUntil: 0, lasts: 10, cooldown: 60 },
        { cost: 1_000, readyAt: 0, until: 0, blockedUntil: 0, lasts: 10, cooldown: 60 },
        { cost: 5_000, readyAt: 0, until: 0, blockedUntil: 0, lasts: 10, cooldown: 60 },
      ],
      ...fields,
    });
  const caveIn = incomingAttack({ kind: AttackKind.CaveIn, arriveAt: 105 });
  const threatOf = (me: SeatView, sender: SeatView, stock = 100_000) =>
    threatsOf(props(view({ players: [me, sender], incoming: [caveIn] }), 100, { me, target: sender, stock })).find(
      (threat) => threat.key === `a${caveIn.id}`,
    );

  it("offers no Crystal Shield against a cave-in with no mine to hit (bug)", () => {
    const harmless = threatOf(shielded(), seatView({ seat: 1, caveInLoss: [0, 0] }));
    expect(harmless?.text).toBe("Cave-in in 5 s: you have no mine for it to hit");
    expect(harmless?.tone).toBe("safe");
    expect(harmless?.button).toBeUndefined();
  });

  it("offers the Crystal Shield against a cave-in that hits a mine", () => {
    const harmful = threatOf(shielded(), seatView({ seat: 1, caveInLoss: [2_000, 0] }));
    expect(harmful?.button?.label).toBe(`Shield · 5`);
    expect(harmful?.detail).toBe("Your Crystal Shield can make it bounce off");
  });

  it('rounds the gems missing for the shield up: never "Need 0"', () => {
    const harmful = threatOf(shielded(), seatView({ seat: 1, caveInLoss: [2_000, 0] }), 4_600);
    expect(harmful?.button?.why).toBe("Need 1");
  });
});
