// The words of friends: where a friend is, the
// line of the home page's strip, the server's refusals, and the ranking among
// friends. The server keeps the friends and says who is where.
import { messageOf, type FriendView, type FriendsView } from "@kingofthemine/core";
import { playerName, seconds } from "../lib/names.ts";

/** The server's refusal, as a sentence: "no player is called x" → "No player is called x." */
export function refusalSentence(err: unknown): string {
  const text = messageOf(err);
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}${/[.!?]$/.test(text) ? "" : "."}`;
}

/** How long ago, in words: "2 min ago", "3 h ago", "yesterday", "5 days ago". */
export function ago(secondsAgo: number): string {
  if (secondsAgo < 3600) return `${Math.max(1, Math.floor(secondsAgo / 60))} min ago`;
  if (secondsAgo < 86_400) return `${Math.floor(secondsAgo / 3600)} h ago`;
  if (secondsAgo < 2 * 86_400) return "yesterday";
  return `${Math.floor(secondsAgo / 86_400)} days ago`;
}

/** Where a friend is, in a few words. */
export function whereText(friend: FriendView, now: number): string {
  if (friend.status === "online") return "Online";
  if (friend.status === "match")
    return `In a match${friend.matchEndAt && friend.matchEndAt > now ? ` · ${seconds(friend.matchEndAt - now)} left` : ""}`;
  return friend.seenAt > 0 ? `Seen ${ago(now - friend.seenAt)}` : "Offline";
}

/** The friends who are not offline: online or in a match. */
export const onlineFriends = (view: FriendsView | null): FriendView[] =>
  view?.friends.filter((friend) => friend.status !== "offline") ?? [];

/** The title of the home page's strip. */
export function stripTitle(view: FriendsView | null): string {
  if (!view) return "Friends";
  if (view.friends.length === 0) return "Add your first friend";
  return `Friends · ${onlineFriends(view).length} online`;
}

/** The line under the strip's title: who plays, who is online, or what to do. */
export function stripLine(view: FriendsView | null, now: number): string {
  if (!view) return "Looking for your friends…";
  if (view.friends.length === 0) return "By their name, or from their card in the ranking";
  const online = onlineFriends(view);
  const playing = online.filter((friend) => friend.status === "match");
  const [onlyOne] = playing;
  if (playing.length === 1 && onlyOne) return `${playerName(onlyOne)} · ${whereText(onlyOne, now)}`;
  if (playing.length > 1) return `${playing.length} playing now`;
  if (online.length > 0)
    return `${online
      .slice(0, 2)
      .map((friend) => playerName(friend))
      .join(" and ")} ${online.length === 1 ? "is" : "are"} online`;
  return "Invite them when they're online";
}

/** The boards of the ranking among friends. */
export type Board = "1v1" | "2v2" | "level";

/** A friend's score on a board: their rating (the server sends both, the starting one before any match), or their level. */
export function boardScore(friend: FriendView, board: Board): number {
  if (board === "level") return friend.level;
  return friend.ratings[board === "1v1" ? 0 : 1] ?? 0;
}

/** You and your friends, best first, on one board; you come first among equals. */
export function rankingOf(view: FriendsView, board: Board): Array<FriendView & { you: boolean }> {
  const all = [
    ...view.friends.map((friend) => ({ ...friend, you: false })),
    ...(view.me ? [{ ...view.me, you: true }] : []),
  ];
  return all.sort((x, y) => boardScore(y, board) - boardScore(x, board) || Number(y.you) - Number(x.you));
}
