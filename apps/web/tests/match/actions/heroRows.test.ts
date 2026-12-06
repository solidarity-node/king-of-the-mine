import { Hero, type HeroView, type MatchView, type SeatView } from "@kingofthemine/core";
import { describe, expect, it, vi } from "vitest";
import type { Session } from "../../../src/lib/session.ts";
import { activeWhy, heroActionsReady, heroRows } from "../../../src/match/actions/heroRows.ts";
import { makeCant, type ActionProps, type ActionRow, type SheetItem } from "../../../src/match/actions/rows.ts";

/** A hero as the server computes it: not hired until it has a level. */
const hero = (fields: Partial<HeroView> = {}): HeroView => ({
  level: 0,
  readyAt: 0,
  until: 0,
  blockedUntil: 0,
  levelCost: 0,
  passive: 1_000,
  passiveNext: 1_500,
  duration: 20,
  durationNext: 25,
  cooldown: 60,
  cooldownNext: 50,
  value: 0,
  ...fields,
});

/** A seat that hired the Foreman (level 2, Overtime worth 3 gems a second now) and the Rat Tamer (at the last level). */
const seat = (fields: Partial<SeatView> = {}, heroes: Partial<Record<Hero, Partial<HeroView>>> = {}) =>
  ({
    seat: 0,
    team: 0,
    inFlight: 0,
    attackTravel: [10, 12, 8, 0, 0, 0, 0],
    wallwalk: false,
    hireCost: 25_000,
    heroLocks: [0, 0, 0, 0, 4, 0],
    heroes: [
      hero({ level: 2, levelCost: 12_000, value: 3_000, ...heroes[Hero.Foreman] }),
      hero({ passive: 500, duration: 15, cooldown: 45, value: 2_000, ...heroes[Hero.Engineer] }),
      hero({ level: 1, passive: 2_000, cooldown: 90, ...heroes[Hero.RatTamer] }),
      hero(heroes[Hero.Pilferer]),
      hero(heroes[Hero.Sentinel]),
      hero(heroes[Hero.FerretBreeder]),
    ],
    ...fields,
  }) as unknown as SeatView;

const opponent = { seat: 1, team: 1, surrendered: false } as unknown as SeatView;

const view = (fields: Partial<MatchView> = {}) =>
  ({ id: 1, status: "running", endAt: 1_000, maxHeroes: 3, maxHeroLevel: 5, maxInFlight: 2, ...fields }) as MatchView;

const props = (
  me: SeatView,
  { matchView = view(), target = opponent as SeatView | null, t = 100, client = {} } = {},
): ActionProps =>
  ({ view: matchView, me, target, t, stock: 100_000, session: { client } as Session }) as unknown as ActionProps;

const rowsOf = (actionProps: ActionProps) => heroRows(actionProps, makeCant(actionProps));
const named = (items: SheetItem[], key: string) =>
  items.find((item): item is ActionRow => "key" in item && item.key === key);

describe("heroRows", () => {
  it("lists the hired heroes, then the tavern with the others", () => {
    const items = rowsOf(props(seat()));
    expect(items.map((item) => ("title" in item ? item.title : item.key))).toEqual([
      "hero0",
      "hero2",
      "Tavern · hire up to 3 heroes",
      "t1",
      "t3",
      "t4",
      "t5",
    ]);
  });

  it("shows a hired hero's passive, its active and its next level, at the server's values", () => {
    const foreman = named(rowsOf(props(seat())), "hero0");
    expect(foreman?.name).toBe("Foreman · Lv 2");
    expect(foreman?.what).toBe("Buildings +10 % (next: 15 %) · Overtime: buildings ×2 for 20 s");
    expect(foreman?.buttons.map((button) => [button.label, button.why])).toEqual([
      ["Overtime", null],
      ["Lv up · 12", null],
    ]);
    const tamer = named(rowsOf(props(seat())), "hero2");
    expect(tamer?.what).toBe("Your rats take 20 % · Pack: free rats");
    expect(tamer?.buttons[1]?.why).toBe("Max");
  });

  it("offers the tavern's heroes at the hiring price, unless the player's level has not unlocked them", () => {
    const items = rowsOf(props(seat()));
    const engineer = named(items, "t1");
    expect(engineer?.badge).toBe("Economy");
    expect(engineer?.what).toBe("Buildings −5 % price · Automaton: +2.00 / s for 15 s, every 45 s");
    expect(engineer?.buttons[0]).toMatchObject({ label: "Hire · 25", why: null });
    const sentinel = named(items, "t4");
    expect(sentinel?.buttons[0]?.why).toBe("🔒 Level 4");
    expect(sentinel?.help).toContain("You unlock this hero at level 4");
  });

  it("closes the tavern once the view's number of heroes is hired", () => {
    const items = rowsOf(props(seat(), { matchView: view({ maxHeroes: 2 }) }));
    expect(items).toHaveLength(2);
  });

  it("fires an active and hires with the client's moves; the Rat Tamer's pack goes to the opponent shown", () => {
    const client = { useHero: vi.fn(), hireHero: vi.fn() };
    const items = rowsOf(props(seat(), { client }));
    void named(items, "hero0")?.buttons[0]?.run?.();
    void named(items, "hero2")?.buttons[0]?.run?.();
    void named(items, "t1")?.buttons[0]?.run?.();
    expect(client.useHero).toHaveBeenCalledWith(1, Hero.Foreman, -1);
    expect(client.useHero).toHaveBeenCalledWith(1, Hero.RatTamer, 1);
    expect(client.hireHero).toHaveBeenCalledWith(1, Hero.Engineer);
  });
});

describe("activeWhy", () => {
  const why = (me: SeatView, which: Hero, options: Parameters<typeof props>[1] = {}) =>
    activeWhy(props(me, options), which, me.heroes[which]!);

  it("waits for the match, then for the active's end and its recharge", () => {
    expect(why(seat(), Hero.Foreman, { matchView: view({ status: "starting" }) })).toBe("Wait");
    expect(why(seat(), Hero.Foreman, { matchView: view({ status: "ended" }) })).toBe("Match over");
    expect(why(seat({}, { [Hero.Foreman]: { until: 115 } }), Hero.Foreman)).toBe("On · 15 s");
    expect(why(seat({}, { [Hero.Foreman]: { readyAt: 130 } }), Hero.Foreman)).toBe("30 s");
  });

  it("holds the Foreman back while Overdrive works, or with nothing built", () => {
    expect(why(seat({}, { [Hero.Foreman]: { blockedUntil: 120 } }), Hero.Foreman)).toBe("Overdrive on");
    expect(why(seat({}, { [Hero.Foreman]: { value: 0 } }), Hero.Foreman)).toBe("Build first");
  });

  it("sends the Rat Tamer's pack only to a target, within the attacks on the way, before the end", () => {
    expect(why(seat(), Hero.RatTamer)).toBeNull();
    expect(why(seat(), Hero.RatTamer, { target: null })).toBe("No target");
    expect(why(seat({ inFlight: 2 }), Hero.RatTamer)).toBe("2 on the way");
    expect(why(seat(), Hero.RatTamer, { t: 995 })).toBe("Too late");
  });

  it("tells a Wallwalk already armed, and a Hunt with nobody to chase", () => {
    expect(why(seat({ wallwalk: true }), Hero.Pilferer)).toBe("Armed");
    expect(why(seat(), Hero.FerretBreeder)).toBe("No intruders");
    expect(why(seat({}, { [Hero.FerretBreeder]: { value: 2 } }), Hero.FerretBreeder)).toBeNull();
  });
});

describe("heroActionsReady", () => {
  it("counts the actives ready, the levels affordable and one hire", () => {
    const actionProps = props(seat());
    // Overtime, the Foreman's next level, the pack, and a hire; the Rat Tamer is at its last level.
    expect(heroActionsReady(actionProps, makeCant(actionProps))).toBe(4);
  });
});
