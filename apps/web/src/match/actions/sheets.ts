// The four families of actions behind the dock, with how many can be done now in each.
import type { ArtName } from "@kingofthemine/core";
import { attackRows } from "./attackRows.ts";
import { buildRows } from "./buildRows.ts";
import { clickRows } from "./clickRows.ts";
import { defendRows } from "./defendRows.ts";
import { heroActionsReady, heroRows, hiredHeroes } from "./heroRows.ts";
import { pathRows } from "./pathRows.ts";
import { usableButtons, whyNotSpendFor, type ActionProps, type SheetItem, type TrapChoice } from "./rows.ts";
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

export function actionSheets(props: ActionProps, trap: TrapChoice) {
  const whyNotSpend = whyNotSpendFor(props);
  const sheets: Record<DockKey, SheetItem[]> = {
    build: [...pathRows(props, "Build"), ...buildRows(props, whyNotSpend)],
    heroes: heroRows(props, whyNotSpend),
    attack: [
      ...titled("Attack", attackRows(props, whyNotSpend, trap)),
      ...defendRows(props, whyNotSpend),
      ...teamRows(props, whyNotSpend),
    ],
    click: [...pathRows(props, "Click"), ...clickRows(props, whyNotSpend)],
  };
  const counts: Record<DockKey, number> = {
    build: usableButtons(sheets.build),
    heroes: heroActionsReady(props, whyNotSpend),
    attack: usableButtons(sheets.attack),
    click: usableButtons(sheets.click),
  };
  const hired = hiredHeroes(props.me).length;
  /** The name of a sheet, on its dock button and at its top: the Heroes one counts the heroes hired. */
  const title = (key: DockKey) => {
    const label = dockItems.find((item) => item.key === key)?.label ?? "";
    return key === "heroes" ? `${label} ${hired}/${props.view.maxHeroes}` : label;
  };
  return { sheets, counts, title };
}
