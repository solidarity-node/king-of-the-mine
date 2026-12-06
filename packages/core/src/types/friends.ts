// Friends and match invites, kept by the game
// server.
import type { Format, Length } from "./game.ts";

/** Who invited whom to a match only for friends, by their number on chain; names as they were at the invite. */
export interface MatchInvite {
  from: number;
  fromName: string;
  to: number[];
  names: string[];
  /** The team the friends invited join: the other one in a 1v1, the inviter's in a 2v2. */
  team: number;
  /** The friends who said no. */
  declined: number[];
  /** The friends invited who have neither come nor said no: until then, bots cannot fill the seats. */
  pending: number;
}

/** Where a friend is: in the app in the last minute, in a match, or neither. */
export type FriendStatus = "online" | "match" | "offline";

/** A friend, a request or the player themselves, as the friends sheet shows them. */
export interface FriendView {
  /** The player's number on chain. */
  playerId: number;
  /** The pseudonym, "" when the player has none. */
  name: string;
  avatar: number;
  race: number;
  level: number;
  /** The rating in each format, by Format. */
  ratings: number[];
  status: FriendStatus;
  /** When the server last saw them in the app, in Unix seconds; 0 when it has not since it started. */
  seenAt: number;
  /** The match they play now, and when it ends. */
  matchId?: number;
  matchEndAt?: number;
  /** When the friendship or the request was made, in Unix seconds. */
  since: number;
}

/** An invite to a match only for friends, waiting for an answer. */
export interface FriendInvite {
  matchId: number;
  from: number;
  fromName: string;
  format: Format;
  length: Length;
  lobbyDeadline: number;
}

/** The friends of the session's player: friends, requests both ways, and the invites waiting for them. */
export interface FriendsView {
  /** Why the player cannot have friends yet: "signin" for a guest, "match" for a player who signed in but the chain does not know yet. Absent when they can. */
  need?: "signin" | "match";
  /** The player themselves, for the ranking of friends; null for a guest. */
  me: FriendView | null;
  friends: FriendView[];
  /** Requests to answer, newest first. */
  received: FriendView[];
  /** Requests sent, waiting for an answer. */
  sent: FriendView[];
  invites: FriendInvite[];
  /** How many friends a player can have. */
  maxFriends: number;
}
