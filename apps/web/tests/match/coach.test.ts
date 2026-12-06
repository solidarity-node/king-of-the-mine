import { Building, Goal, NoTap } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import { storyGuide, tipFor } from "../../src/match/coachText.ts";
import { incomingAttack, intrusionView, matchCampaign, matchView, seatView, trollView } from "../fixtures.ts";

describe("tipFor", () => {
  const me = seatView();

  it("starts with the crystal, and shows each tip once", () => {
    expect(tipFor(matchView({ startAt: 90 }), me, 100, [])?.id).toBe("tap");
    expect(tipFor(matchView({ startAt: 90 }), me, 100, ["tap"])).toBeNull();
  });

  it("points to a Prospector once the stock pays it", () => {
    const rich = seatView({ stock: 10_000 });
    expect(tipFor(matchView({ startAt: 0 }), rich, 50, [])?.id).toBe("build");
    // Not in a story level that keeps the Prospector closed.
    const closed = seatView({ stock: 10_000, allowed: { open: 0, attacks: 0, tap: true, chase: true } });
    expect(tipFor(matchView({ startAt: 0 }), closed, 50, [])).toBeNull();
  });

  it("warns of an attack on its way, and of a troll", () => {
    expect(tipFor(matchView({ startAt: 0, incoming: [incomingAttack()] }), me, 50, [])?.id).toBe("defend");
    expect(tipFor(matchView({ startAt: 0, trolls: [trollView({ at: 40, hp: 30 })] }), me, 50, [])?.id).toBe("troll");
  });
});

describe("storyGuide", () => {
  const level = (goal: Goal, fields: Parameters<typeof matchCampaign>[0] = {}) =>
    matchView({ campaign: matchCampaign({ goal, ...fields }) });

  it("says nothing outside the story", () => {
    expect(storyGuide(matchView(), seatView(), 100)).toBeNull();
  });

  it("gives the goal before the start, and says when the level closes the taps", () => {
    const starting = matchView({ status: "starting", campaign: matchCampaign({ goal: Goal.Prospectors, target: 6 }) });
    expect(storyGuide(starting, seatView(), 100)?.text).toBe("Your goal: own 6 Prospectors. Get ready to tap!");
    const noTap = seatView({ allowed: { open: 0, attacks: 0, tap: false, chase: true } });
    expect(storyGuide(starting, noTap, 100)?.text).toMatch(/No tapping here: build!$/);
  });

  it("puts danger first: the troll, then the intruders", () => {
    const view = level(Goal.Win, { rules: { ...matchCampaign().rules, flags: NoTap } });
    expect(storyGuide({ ...view, trolls: [trollView({ at: 90, hp: 30 })] }, seatView(), 100)?.text).toMatch(/^A troll/);
    expect(storyGuide({ ...view, intrusions: [intrusionView()] }, seatView(), 100)?.text).toMatch(/^Intruders/);
  });

  it("points to the dock button of the next step", () => {
    const rich = seatView({ stock: 50_000, buildings: [0, 0, 0, 0, 0, 0, 0] });
    expect(storyGuide(level(Goal.Prospectors, { target: 6 }), rich, 100)).toEqual({
      text: "Open Build and buy a Prospector: 0 of 6.",
      dock: "build",
    });
    expect(storyGuide(level(Goal.WinWithHero), rich, 100)?.dock).toBe("heroes");
    const reached = level(Goal.Prospectors, { target: 6, reached: true });
    expect(storyGuide(reached, rich, 100)?.text).toMatch(/^Goal reached!/);
  });

  it("asks for a Guard post when the level closes the chase", () => {
    const me = seatView({
      stock: 50_000,
      nextCost: [0, 10_000, 100_000, 1_000_000, 20_000, 30_000, 2_000_000],
      allowed: { open: 1 << Building.GuardPost, attacks: 0, tap: true, chase: false },
    });
    expect(storyGuide(level(Goal.Chase, { target: 5 }), me, 100)?.dock).toBe("attack");
  });
});
