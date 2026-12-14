import { AttackKind, Hero } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import { arenaState, heroSpots, hoardSizes, intrudersOf, onTheBridge, sayingOf } from "../../src/match/arenaMapping.ts";
import { lastHeard } from "../../src/match/Emotes.tsx";
import { chaseKey, type Chases } from "../../src/match/useChaseTaps.ts";
import { actionProps, heroView, incomingAttack, intrusionView, matchView, seatView, sixHeroes } from "../fixtures.ts";

/** Seat 0 with the Foreman hired: its Overtime works until `until`, then recharges until `readyAt`. */
const withForeman = (fields: Parameters<typeof heroView>[0]) => {
  const heroes = sixHeroes();
  heroes[Hero.Foreman] = heroView({ level: 1, duration: 20, cooldown: 60, ...fields });
  return seatView({ seat: 0, heroes });
};

describe("heroSpots", () => {
  it("puts only the hired heroes on their pedestals", () => {
    expect(heroSpots(seatView(), 100, null)).toEqual([]);
    expect(heroSpots(withForeman({}), 100, null).map((spot) => spot.hero)).toEqual([Hero.Foreman]);
  });

  it("fills the ring while the active works, then while it recharges", () => {
    const [on] = heroSpots(withForeman({ until: 110 }), 100, null);
    expect(on).toMatchObject({ state: "on", share: 0.5, detail: "10 s" });
    const [wait] = heroSpots(withForeman({ readyAt: 115 }), 100, null);
    expect(wait).toMatchObject({ state: "wait", share: 0.75, detail: "15 s" });
  });

  it("says why a ready hero cannot fire, on my island only", () => {
    const [blocked] = heroSpots(withForeman({}), 100, () => "Need 5");
    expect(blocked).toMatchObject({ state: "wait", detail: "Need 5" });
    expect(heroSpots(withForeman({}), 100, null)[0]?.state).toBe("ready");
  });
});

describe("intrudersOf", () => {
  const rats = intrusionView({ health: [20_000, 10_000, 0] });
  const view = matchView({ intrusions: [rats] });

  it("draws the intruders still in a seat's mine, with the taps each takes", () => {
    const spots = intrudersOf(view, seatView({ seat: 0 }), 100, null);
    expect(spots.map((spot) => [spot.index, spot.kind, spot.taps])).toEqual([
      [0, "rat", 2],
      [1, "rat", 1],
    ]);
    expect(intrudersOf(view, seatView({ seat: 1 }), 100, null)).toEqual([]);
    expect(intrudersOf(view, seatView({ seat: 0 }), 130, null)).toEqual([]); // gone at `until`
  });

  it("takes off the taps of this device the server has not shown yet", () => {
    const chases: Chases = new Map([[chaseKey(rats.id, 1), { unsent: 1, sent: 0, base: 10_000, since: 0 }]]);
    expect(intrudersOf(view, seatView({ seat: 0 }), 100, chases).map((spot) => spot.index)).toEqual([0]);
  });
});

describe("onTheBridge", () => {
  it("shows what crosses between the viewpoint and the opponent shown, never a convoy", () => {
    const view = matchView({
      incoming: [
        incomingAttack({ id: 1, from: 1, to: 0, launchedAt: 90, arriveAt: 110 }),
        incomingAttack({ id: 2, kind: AttackKind.Raid, from: 0, to: 1, launchedAt: 100, arriveAt: 112 }),
        incomingAttack({ id: 3, kind: AttackKind.Convoy, from: 0, to: 1, arriveAt: 120 }),
        incomingAttack({ id: 4, from: 1, to: 0, arriveAt: 99 }), // landed
      ],
    });
    const [me, them] = [seatView({ seat: 0 }), seatView({ seat: 1 })];
    expect(onTheBridge(view, me, them, 100)).toEqual([
      { id: 1, kind: "rats", ours: false, progress: 0.5, label: "Their rats 10 s" },
      { id: 2, kind: "raid", ours: true, progress: 0, label: "Your raid 12 s" },
    ]);
  });
});

describe("hoardSizes", () => {
  it("draws the leader's hoard full and shrinks the other with the gap", () => {
    expect(hoardSizes(10_000, 10_000)).toEqual({ ours: 1, theirs: 1 });
    expect(hoardSizes(10_000, 9_000).theirs).toBeCloseTo(0.4);
    expect(hoardSizes(0, 10_000)).toEqual({ ours: 0.4, theirs: 1 });
  });
});

describe("arenaState", () => {
  it("opens the arena to the taps of a player, while the match runs", () => {
    const props = actionProps();
    expect(arenaState({ props, theirStock: 0, weLead: true, onTap: () => true }, new Map()).open).toBe(true);
    const over = actionProps({ serverTime: 1_000 });
    expect(arenaState({ props: over, theirStock: 0, weLead: true, onTap: null }, new Map()).open).toBe(false);
  });

  it("shows a spectator the match without a tap or a reason on the heroes", () => {
    const props = actionProps({ me: withForeman({}) });
    const state = arenaState({ props, theirStock: 0, weLead: true, onTap: null, spectator: true }, new Map());
    expect(state.open).toBe(false);
    expect(state.me.heroes[0]?.state).toBe("ready");
    expect(state.them).not.toBeNull();
  });
});

describe("sayingOf", () => {
  // Seat 0 said "Good game!" at 96 and "Oops!" at 97; seat 1 said "Thanks!" at 95.
  const view = matchView({
    emotes: [
      { at: 96, seat: 0, emote: 0 },
      { at: 95, seat: 1, emote: 5 },
      { at: 97, seat: 0, emote: 2 },
    ],
  });

  it("gives a seat's last phrase, signed, with a key new with each phrase", () => {
    expect(sayingOf(view, 0, 100, "You")).toEqual({ name: "You", text: "Oops!", key: "97-2" });
    expect(sayingOf(view, 1, 100, "Flint")).toEqual({ name: "Flint", text: "Thanks!", key: "95-5" });
  });

  it("says nothing once the bubble's 6 seconds are over", () => {
    expect(sayingOf(view, 1, 101, "Flint")).toBeNull();
    expect(sayingOf(view, 0, 103, "You")).toBeNull();
  });

  it("puts what each side said over its mascot, the viewpoint as You", () => {
    const state = arenaState({ props: actionProps({ view }), theirStock: 0, weLead: true, onTap: null }, new Map());
    expect(state.me.saying?.name).toBe("You");
    expect(state.them?.saying).toEqual({ name: "p1", text: "Thanks!", key: "95-5" });
    const watched = arenaState(
      { props: actionProps({ view }), theirStock: 0, weLead: true, onTap: null, spectator: true },
      new Map(),
    );
    expect(watched.me.saying?.name).toBe("p0");
  });
});

describe("lastHeard", () => {
  it("is when someone else last talked, 0 when nobody did", () => {
    const view = matchView({
      emotes: [
        { at: 92, seat: 1, emote: 5 },
        { at: 97, seat: 0, emote: 2 },
      ],
    });
    expect(lastHeard(view, 0)).toBe(92);
    expect(lastHeard(view, 1)).toBe(97);
    expect(lastHeard(matchView(), 0)).toBe(0);
  });
});
