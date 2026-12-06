import { Building, Hero, OpenHeroes } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import { usableButtons } from "../../../src/match/actions/rows.ts";
import { actionSheets } from "../../../src/match/actions/sheets.ts";
import { actionProps, heroView, seatView, sixHeroes } from "../../fixtures.ts";

const trap = { chosen: 0, pick: () => undefined };

describe("actionSheets", () => {
  it("counts on each dock button the buttons of its sheet that can be pressed now", () => {
    const { sheets, counts } = actionSheets(actionProps(), trap);
    expect(counts.build).toBe(usableButtons(sheets.build));
    expect(counts.attack).toBe(usableButtons(sheets.attack));
    expect(counts.click).toBe(usableButtons(sheets.click));
    // 100 gems pay a Prospector (10) and the three attacks: none is held back.
    expect(counts.build).toBeGreaterThan(0);
    expect(counts.attack).toBeGreaterThan(0);
  });

  it("counts the tavern once, however many heroes it offers", () => {
    const { counts } = actionSheets(actionProps(), trap);
    expect(counts.heroes).toBe(1);
  });

  it("counts no hire in a story level that does not open the heroes", () => {
    const me = seatView({ allowed: { open: 1 << Building.Prospector, attacks: 0, tap: true, chase: true } });
    expect(actionSheets(actionProps({ me }), trap).counts.heroes).toBe(0);
    const open = seatView({ allowed: { open: OpenHeroes, attacks: 0, tap: true, chase: true } });
    expect(actionSheets(actionProps({ me: open }), trap).counts.heroes).toBe(1);
  });

  it("titles the Heroes sheet with the heroes hired, of the view's limit", () => {
    const heroes = sixHeroes();
    heroes[Hero.Foreman] = heroView({ level: 1 });
    const { title } = actionSheets(actionProps({ me: seatView({ heroes }) }), trap);
    expect(title("heroes")).toBe("Heroes 1/3");
    expect(title("build")).toBe("Build");
  });
});
