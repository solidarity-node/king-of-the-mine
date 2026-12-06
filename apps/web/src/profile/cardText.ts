// The words of the miner's card: the name, the ratings, the name check, and
// where the reader stands with the player as friends.
import type { FriendsView, NameCheck, PlayerCard } from "@kingofthemine/core";
import { count } from "../lib/names.ts";

/** The chain's refusals, as a sentence: "players: this name is taken" → "This name is taken". */
export function plainRefusal(message: string): string {
  const text = message.replace(/^.*?(players|game): /, "");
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
  const is = (list: FriendsView["friends"]) => list.some((f) => f.playerId === card.playerId);
  if (is(friends.friends)) return "friend";
  if (is(friends.sent)) return "sent";
  if (is(friends.received)) return "received";
  return "none";
}

/** A rating on the card, by format; 1,000 before the chain knows the player. */
export const ratingText = (card: PlayerCard | null | undefined, format: number) =>
  card ? count(card.ratings[format] ?? 1000) : "1,000";

/** A place in a ranking board, or "unranked". */
export function rankText(card: PlayerCard | null | undefined, board: number): string {
  const rank = card?.ranks[board] ?? 0;
  return rank > 0 ? `#${rank}` : "unranked";
}

/** What the name field says under it: the name as it is, the check on its way, or the check's answer. */
export function nameCheckText(nameChanged: boolean, draftName: string, check: NameCheck | null): string {
  if (!nameChanged) return draftName ? "Your name now" : "No name yet";
  if (!check) return "Checking…";
  return check.ok ? "✓ Available" : check.reason;
}

/** The colour of the name check: green for a new name that is free, red for a refusal. */
export function nameCheckTone(nameChanged: boolean, check: NameCheck | null): string {
  if (!check) return "";
  if (check.ok) return nameChanged ? "good" : "";
  return "bad";
}
