// The rows of the action sheets: their shape, and what every row needs. Every
// value of the rules comes from the match as the server computed it; the rows
// compare times and stocks, and apply the view's shares with core's integer
// arithmetic.
import type { ArtName, AttackKind, MatchView, SeatView } from "@kingofthemine/core";
import { gems, playerName, seconds } from "../../lib/names.ts";
import type { Session } from "../../lib/session.ts";

/** Runs a move, shows its error, and reads the match again. */
export type Act = (move: () => Promise<unknown>) => void;

export interface ActionProps {
  view: MatchView;
  me: SeatView;
  /** The opponent the attacks go to, when there is one to attack. */
  target: SeatView | null;
  /** The server's time as this device estimates it, in Unix seconds: the view's times compare with it. */
  serverTime: number;
  /** My stock as displayed, including clicks not read back yet. */
  stock: number;
  act: Act;
  session: Session;
}

/** Why spending `cost` now is impossible (the match not running, a recharge, too few gems), or null when it can be spent. */
export type WhyNotSpend = (cost: number, readyAt?: number) => string | null;

/**
 * The check every priced button makes. The match is over at its end even
 * before the server reads "ended", as the crystal is; the gems missing are
 * rounded up, so that a button never reads "Need 0".
 */
export function whyNotSpendFor({
  view,
  serverTime,
  stock,
}: Pick<ActionProps, "view" | "serverTime" | "stock">): WhyNotSpend {
  return (cost, readyAt = 0) => {
    if (view.status === "ended" || (view.status === "running" && serverTime >= view.endAt)) return "Match over";
    if (view.status !== "running") return "Wait for the start";
    if (serverTime < readyAt) return `Ready in ${seconds(readyAt - serverTime)}`;
    if (stock < cost) return needText(cost - stock);
    return null;
  };
}

/** The gems missing to buy something, in whole gems rounded up: 0.4 gem missing reads "Need 1". */
export const needText = (missing: number) => `Need ${gems(Math.ceil(missing / 1000) * 1000)}`;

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

/** How many buttons of these rows can be used now: the dock's count on a sheet's button. */
export const usableButtons = (rows: SheetItem[]) =>
  rows
    .filter((row): row is ActionRow => "buttons" in row)
    .reduce((sum, row) => sum + row.buttons.filter((button) => button.why === null && button.run).length, 0);

/** The trap setting the player picked, kept for the next trap. */
export interface TrapChoice {
  chosen: number;
  pick: (i: number) => void;
}

/** The name of the player in a seat, or "?". */
export function seatName(view: MatchView, seat: number): string {
  const player = view.players?.[seat];
  return player ? playerName(player) : "?";
}

/** A count and its noun: "1 rat", "3 rats". */
export const plural = (amount: number, one: string, many: string) => `${amount} ${amount === 1 ? one : many}`;
