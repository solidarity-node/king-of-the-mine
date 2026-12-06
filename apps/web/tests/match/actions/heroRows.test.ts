import { Hero, OpenHeroes, type HeroView, type MatchView, type SeatView } from "@kingofthemine/core";
import { describe, expect, it, vi } from "vitest";
import { activeWhy, heroActionsReady, heroRows } from "../../../src/match/actions/heroRows.ts";
import { whyNotSpendFor, type ActionProps, type ActionRow, type SheetItem } from "../../../src/match/actions/rows.ts";
import { actionProps, heroView, matchView, seatView, sessionDouble, type ClientDouble } from "../../fixtures.ts";

/** A seat that hired the Foreman (level 2, Overtime worth 3 gems a second now) and the Rat Tamer (at the last level). */
const seat = (fields: Partial<SeatView> = {}, heroes: Partial<Record<Hero, Partial<HeroView>>> = {}) =>
  seatView({
    heroLocks: [0, 0, 0, 0, 4, 0],
    heroes: [
      heroView({ level: 2, levelCost: 12_000, value: 3_000, ...heroes[Hero.Foreman] }),
      heroView({ passive: 500, duration: 15, cooldown: 45, value: 2_000, ...heroes[Hero.Engineer] }),
      heroView({ level: 1, passive: 2_000, cooldown: 90, ...heroes[Hero.RatTamer] }),
      heroView(heroes[Hero.Pilferer]),
      heroView(heroes[Hero.Sentinel]),
      heroView(heroes[Hero.FerretBreeder]),
    ],
    ...fields,
  });

const opponent = seatView({ seat: 1 });

const props = (
  me: SeatView,
  {
    view = matchView(),
    target = opponent,
    serverTime = 100,
    client = {},
  }: { view?: MatchView; target?: SeatView | null; serverTime?: number; client?: ClientDouble } = {},
): ActionProps => actionProps({ view, me, target, serverTime, session: sessionDouble(client) });

const rowsOf = (actionProps: ActionProps) => heroRows(actionProps, whyNotSpendFor(actionProps));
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

  it("says Overtime at the server's multiplier, with what it adds now", () => {
    const foreman = named(rowsOf(props(seat(), { view: matchView({ overtimeBP: 15_000 }) })), "hero0");
    expect(foreman?.what).toBe("Buildings +10 % (next: 15 %) · Overtime: buildings ×1.5 for 20 s");
    expect(foreman?.help).toContain(
      "Overtime, its round button under the crystal: your buildings mine ×1.5 as much for 20 s, +3.00 / s now.",
    );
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
    const items = rowsOf(props(seat(), { view: matchView({ maxHeroes: 2 }) }));
    expect(items).toHaveLength(2);
  });

  it("fires an active and hires with the client's moves; the Rat Tamer's pack goes to the opponent shown", () => {
    const client = { activateHero: vi.fn(), hireHero: vi.fn() } satisfies ClientDouble;
    const items = rowsOf(props(seat(), { client }));
    void named(items, "hero0")?.buttons[0]?.run?.();
    void named(items, "hero2")?.buttons[0]?.run?.();
    void named(items, "t1")?.buttons[0]?.run?.();
    expect(client.activateHero).toHaveBeenCalledWith(1, Hero.Foreman, -1);
    expect(client.activateHero).toHaveBeenCalledWith(1, Hero.RatTamer, 1);
    expect(client.hireHero).toHaveBeenCalledWith(1, Hero.Engineer);
  });
});

describe("activeWhy", () => {
  const why = (me: SeatView, which: Hero, options: Parameters<typeof props>[1] = {}) => {
    const state = me.heroes[which];
    if (!state) throw new Error(`no hero ${which}`);
    return activeWhy(props(me, options), which, state);
  };

  it("waits for the match, then for the active's end and its recharge", () => {
    expect(why(seat(), Hero.Foreman, { view: matchView({ status: "starting" }) })).toBe("Wait");
    expect(why(seat(), Hero.Foreman, { view: matchView({ status: "ended" }) })).toBe("Match over");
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
    expect(why(seat(), Hero.RatTamer, { serverTime: 995 })).toBe("Too late");
  });

  it("tells a Wallwalk already armed, and a Hunt with nobody to chase", () => {
    expect(why(seat({ wallwalk: true }), Hero.Pilferer)).toBe("Armed");
    expect(why(seat(), Hero.FerretBreeder)).toBe("No intruders");
    expect(why(seat({}, { [Hero.FerretBreeder]: { value: 2 } }), Hero.FerretBreeder)).toBeNull();
  });
});

describe("heroActionsReady", () => {
  const ready = (me: SeatView) => {
    const sheetProps = props(me);
    return heroActionsReady(sheetProps, whyNotSpendFor(sheetProps));
  };

  it("counts the actives ready, the levels affordable and one hire", () => {
    // Overtime, the Foreman's next level, the pack, and a hire; the Rat Tamer is at its last level.
    expect(ready(seat())).toBe(4);
  });

  it("counts no hire in a story level that does not open the heroes (bug: the Heroes button showed 1)", () => {
    const newPlayer = seatView({ allowed: { open: 1 << 1, attacks: 0, tap: true, chase: true } });
    expect(ready(newPlayer)).toBe(0);
    const heroesOpen = seatView({ allowed: { open: OpenHeroes, attacks: 0, tap: true, chase: true } });
    expect(ready(heroesOpen)).toBe(1);
  });

  it("counts no hire when every hero left is locked by the player's level", () => {
    expect(ready(seatView({ heroLocks: [3, 3, 3, 3, 3, 3] }))).toBe(0);
  });
});
