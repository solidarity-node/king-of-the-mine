// The rows of the action sheets: their shape, and what every row needs. Every
// number comes from the match as the server computed it; the rows only compare
// times and stocks.
import type { ArtName, AttackKind, MatchView, SeatView } from "@kingofthemine/core";
import { gems, playerName, seconds } from "../../lib/names.ts";
import type { Session } from "../../lib/session.ts";

/** Runs a move, shows its error, and reads the match again. */
export type Act = (fn: () => Promise<unknown>) => void;

export interface ActionProps {
  view: MatchView;
  me: SeatView;
  /** The opponent the attacks go to, when there is one to attack. */
  target: SeatView | null;
  t: number;
  /** My stock as displayed, including clicks not read back yet. */
  stock: number;
  act: Act;
  session: Session;
}

/** Why spending cost now is impossible, or null. */
export type Cant = (cost: number, readyAt?: number) => string | null;

export function makeCant({ view, t, stock }: Pick<ActionProps, "view" | "t" | "stock">): Cant {
  return (cost, readyAt = 0) => {
    if (view.status !== "running") return view.status === "ended" ? "Match over" : "Wait for the start";
    if (t < readyAt) return `Ready in ${seconds(readyAt - t)}`;
    if (stock < cost) return `Need ${gems(cost - stock)}`;
    return null;
  };
}

/**
 * In a story level, what the level does not open says so instead of
 * its price, as the server refuses it: a building, an upgrade or the heroes
 * by their bit of `allowed.open`, an attack by its kind. Null outside the story.
 */
export const notInLevel = "Not in this level";
export function closedBit(me: SeatView, bit: number): string | null {
  return me.allowed && (me.allowed.open & bit) === 0 ? notInLevel : null;
}
export function closedAttack(me: SeatView, kind: AttackKind): string | null {
  return me.allowed && (me.allowed.attacks & (1 << kind)) === 0 ? notInLevel : null;
}

export interface ActionButton {
  label: string;
  /** Why the button cannot be used now; null when it can. */
  why: string | null;
  run?: () => Promise<unknown>;
  primary?: boolean;
}

export interface ActionRow {
  key: string;
  art: ArtName;
  name: string;
  badge?: string;
  what: string;
  /** What the action does, in plain words, unfolded by the row's "?". */
  help: string;
  best?: boolean;
  buttons: ActionButton[];
  /** A setting to pick before the action, shown under the row: a trap's. */
  setting?: RowSetting;
}

/** A setting of three or so options, each with two lines and their meters out of 5. */
export interface RowSetting {
  label: string;
  options: Array<{ name: string; lines: Array<{ text: string; meter: number; tone: "cut" | "taps" }> }>;
  chosen: number;
  pick: (i: number) => void;
}

/** A row of a sheet, or the title of a section. */
export type SheetItem = ActionRow | { title: string };

/** The trap setting the player picked, kept for the next trap. */
export interface TrapChoice {
  chosen: number;
  pick: (i: number) => void;
}

/** A share in basis points as a whole percent: "25 %". */
export const wholePercent = (bp: number) => `${Math.round(bp / 100)} %`;

/** The name of the player in a seat, or "?". */
export function seatName(view: MatchView, seat: number): string {
  const player = view.players?.[seat];
  return player ? playerName(player) : "?";
}

/** A count and its noun: "1 rat", "3 rats". */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
