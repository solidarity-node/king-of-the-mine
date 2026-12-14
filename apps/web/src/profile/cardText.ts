// The words of the miner's card: the name, the ratings, the name check, and
// where the reader stands with the player as friends.
import type { FriendsView, NameCheck, PlayerCard } from "@kingofthemine/core";
import { count, type NameRule } from "../lib/names.ts";
import { seasonName } from "../lib/season.ts";

/** The chain's refusals, as a sentence: "players: this name is taken" → "This name is taken". */
export function plainRefusal(message: string): string {
  const text = message.replace(/^.*?(players|game|shop): /, "");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The name on the card: the player's name, "Guest" on one's own card before signing in, their number, or "…" while it loads. */
export function cardName(card: PlayerCard | null | undefined, mine: boolean): string {
  if (card?.name) return card.name;
  if (mine && !card?.ranked) return "Guest";
  if (card?.playerId) return `Player #${card.playerId}`;
  return card ? "Player" : "…";
}

/** Where the reader stands with the card's player; null when they cannot have friends, or before it is known. */
export type FriendLink = "friend" | "sent" | "received" | "none";

export function friendLink(friends: FriendsView | null, card: PlayerCard | null | undefined): FriendLink | null {
  if (!friends || friends.need || !card) return null;
  const is = (list: FriendsView["friends"]) => list.some((friend) => friend.playerId === card.playerId);
  if (is(friends.friends)) return "friend";
  if (is(friends.sent)) return "sent";
  if (is(friends.received)) return "received";
  return "none";
}

/** A rating on the card, by format: the starting rating (GET /help) before the chain knows the player, "—" until it is read. */
export function ratingText(card: PlayerCard | null | undefined, format: number, startingRating: number | null): string {
  const rating = card?.ratings[format] ?? startingRating;
  return rating === null ? "—" : count(rating);
}

/**
 * Under the ratings, which are the season's: the season, and the ratings of
 * all seasons together. "Season 1 ratings · all-time 1,016 in 1v1, 1,000 in
 * 2v2"; null until the card is read.
 */
export function allTimeText(card: PlayerCard | null | undefined): string | null {
  if (!card) return null;
  const [duel = 0, teams = 0] = card.allTimeRatings;
  return `${seasonName(card.season)} ratings · all-time ${count(duel)} in 1v1, ${count(teams)} in 2v2`;
}

/** A place in a ranking board, or "unranked". */
export function rankText(card: PlayerCard | null | undefined, board: number): string {
  const rank = card?.ranks[board] ?? 0;
  return rank > 0 ? `#${rank}` : "unranked";
}

/** The level a player's first name waits for (names.level of GET /help); null when they can choose or change it. */
export function nameWaitsFor(hasName: boolean, level: number, rule: NameRule | null): number | null {
  return !hasName && rule !== null && level < rule.level ? rule.level : null;
}

/**
 * What the name field says under it: the level a first name waits for, the
 * name as it is, the check on its way, or the check's answer, with the
 * diamonds a new name costs.
 */
export function nameCheckText(
  nameChanged: boolean,
  draftName: string,
  check: NameCheck | null,
  waitsFor: number | null = null,
): string {
  if (waitsFor !== null) return `Reach level ${waitsFor} to choose your name`;
  if (!nameChanged) return draftName ? "Your name now · a new one costs diamonds" : "No name yet";
  if (!check) return "Checking…";
  if (!check.ok) return check.reason;
  return check.cost > 0 ? `✓ Available · ${count(check.cost)} diamonds` : "✓ Available";
}

/** Under the save button: who pays the transaction, and what a new name costs. */
export function saveCostText(nameChanged: boolean, check: NameCheck | null): string {
  const cost = nameChanged && check?.ok ? check.cost : 0;
  const paid = "One transaction on Gno.land; the game pays its fee.";
  return cost > 0 ? `${paid} Your new name costs ${count(cost)} diamonds.` : paid;
}

/** The colour of the name check: green for a new name that is free, red for a refusal. */
export function nameCheckTone(nameChanged: boolean, check: NameCheck | null): string {
  if (!check) return "";
  if (check.ok) return nameChanged ? "good" : "";
  return "bad";
}
