// The four families of actions behind the dock, with how many can be done now in each.
import type { ArtName } from "@kingofthemine/core";
import { heroActionsReady, heroRows } from "../HeroTiles.tsx";
import { pathRows } from "../PathPick.tsx";
import { attackRows } from "./attackRows.ts";
import { buildRows } from "./buildRows.ts";
import { clickRows } from "./clickRows.ts";
import { defendRows } from "./defendRows.ts";
import { makeCant, type ActionProps, type ActionRow, type SheetItem, type TrapChoice } from "./rows.ts";
import { teamRows } from "./teamRows.ts";

export type DockKey = "build" | "heroes" | "attack" | "click";

export const dockItems: Array<{ key: DockKey; label: string; art: ArtName }> = [
  { key: "build", label: "Build", art: "prospector" },
  { key: "heroes", label: "Heroes", art: "hero-foreman" },
  { key: "attack", label: "Attack", art: "raid" },
  { key: "click", label: "Click", art: "gem" },
];

/** A section of a sheet: its title, when it has rows. */
const titled = (title: string, rows: SheetItem[]): SheetItem[] => (rows.length ? [{ title }, ...rows] : []);

/** How many buttons of the sheet can be used now. */
const usable = (rows: SheetItem[]) =>
  rows
    .filter((row): row is ActionRow => "buttons" in row)
    .reduce((sum, row) => sum + row.buttons.filter((button) => button.why === null && button.run).length, 0);

export function actionSheets(props: ActionProps, trap: TrapChoice) {
  const cant = makeCant(props);
  const sheets: Record<DockKey, SheetItem[]> = {
    build: [...pathRows(props, "Build"), ...buildRows(props, cant)],
    heroes: heroRows(props, cant),
    attack: [...titled("Attack", attackRows(props, cant, trap)), ...defendRows(props, cant), ...teamRows(props, cant)],
    click: [...pathRows(props, "Click"), ...clickRows(props, cant)],
  };
  const counts: Record<DockKey, number> = {
    build: usable(sheets.build),
    heroes: heroActionsReady(props, cant),
    attack: usable(sheets.attack),
    click: usable(sheets.click),
  };
  const hired = props.me.heroes.filter((hero) => hero.level > 0).length;
  /** The name of a sheet, on its dock button and at its top: the Heroes one counts the heroes hired. */
  const title = (key: DockKey) => {
    const label = dockItems.find((item) => item.key === key)?.label ?? "";
    return key === "heroes" ? `${label} ${hired}/${props.view.maxHeroes}` : label;
  };
  return { sheets, counts, title };
}
