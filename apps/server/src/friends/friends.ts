// Friends: a player adds another by their name or
// from their card, the other accepts, and both see each other on the home
// page: online, in a match, or when they were last seen. A friend can be
// invited to a match only for the two of them. Friends are players of the
// chain, by their number there, so they follow a player on all their keys;
// the list is kept by the server, private and free: nothing of it goes on
// chain. Only signed-in players have friends: a guest cannot be found.

import type {
  FriendInvite,
  FriendStatus,
  FriendView,
  FriendsView,
  KeyValueStorage,
  PlayerCard,
} from "@kingofthemine/core";
import { DomainError } from "../errors.ts";
import { isNumber, objectOf, oneOf, parseJson, recordOf } from "../shape.ts";

/** A link between two players, as each keeps it: friends, or a request sent or received. */
export type LinkState = "friend" | "sent" | "received";
export interface Link {
  state: LinkState;
  since: number;
}

const isLinks = recordOf(objectOf({ state: oneOf(["friend", "sent", "received"] as const), since: isNumber }));

export class FriendError extends DomainError {}

/** Friends a player can have. */
export const maxFriends = 100;
/** Requests a player can wait for an answer to. */
const maxSent = 20;
/** Requests a player can have to answer: past that, new ones are refused. */
const maxReceived = 50;
/** Seen in the app this recently: online. */
export const onlineFor = 60;

/** The friends of every player and the requests between them, in the server's store, both sides kept. */
export class Friends {
  constructor(
    private readonly store: KeyValueStorage,
    private readonly clock: () => number,
  ) {}

  /** A player's links, by the other player's number. */
  links(id: number): Map<number, Link> {
    const raw = this.store.get(`friends/${id}`);
    const out = new Map<number, Link>();
    if (!raw) return out;
    for (const [friendId, link] of Object.entries(parseJson(raw, isLinks, "friends"))) out.set(Number(friendId), link);
    return out;
  }

  private save(id: number, links: Map<number, Link>) {
    if (links.size === 0) this.store.remove(`friends/${id}`);
    else this.store.set(`friends/${id}`, JSON.stringify(Object.fromEntries(links)));
  }

  private set(player: number, other: number, state: LinkState | null) {
    const links = this.links(player);
    if (state === null) links.delete(other);
    else links.set(other, { state, since: links.get(other)?.state === state ? links.get(other)!.since : this.clock() });
    this.save(player, links);
  }

  private count(links: Map<number, Link>, state: LinkState) {
    let count = 0;
    for (const link of links.values()) {
      if (link.state === state) count++;
    }
    return count;
  }

  /** Asks `other` to be friends; if they had asked first, they are friends now. Returns the link as `me` keeps it. */
  request(me: number, other: number): LinkState {
    if (me === other) throw new FriendError("you cannot add yourself");
    const mine = this.links(me);
    const now = mine.get(other)?.state;
    if (now === "friend") throw new FriendError("you are already friends");
    if (now === "sent") return "sent";
    if (now === "received") {
      this.accept(me, other);
      return "friend";
    }
    if (this.count(mine, "sent") >= maxSent) {
      throw new FriendError(`wait for an answer: ${maxSent} requests are on their way`);
    }
    if (this.count(mine, "friend") >= maxFriends) {
      throw new FriendError(`you have ${maxFriends} friends, the most a player can have`);
    }
    if (this.count(this.links(other), "received") >= maxReceived) {
      throw new FriendError("this player has too many requests to answer");
    }
    this.set(me, other, "sent");
    this.set(other, me, "received");
    return "sent";
  }

  /** Accepts a request `other` sent. */
  accept(me: number, other: number) {
    if (this.links(me).get(other)?.state !== "received") throw new FriendError("no request from this player");
    if (this.count(this.links(me), "friend") >= maxFriends) {
      throw new FriendError(`you have ${maxFriends} friends, the most a player can have`);
    }
    this.set(me, other, "friend");
    this.set(other, me, "friend");
  }

  /** Declines a request, cancels one sent, or ends a friendship: both sides forget the link. */
  drop(me: number, other: number) {
    if (!this.links(me).has(other)) throw new FriendError("this player is not in your friends");
    this.set(me, other, null);
    this.set(other, me, null);
  }

  areFriends(player: number, other: number): boolean {
    return this.links(player).get(other)?.state === "friend";
  }
}

/**
 * Who used the app lately, in memory, by number on chain: the server notes
 * each request of a session whose player it knows, with the key it came
 * from. A restart forgets it: friends then show "offline" until they come back.
 */
export class Presence {
  private seen = new Map<number, { at: number; address: string }>();

  constructor(private readonly clock: () => number) {}

  mark(id: number, address: string) {
    this.seen.set(id, { at: this.clock(), address });
  }

  of(id: number): { at: number; address: string } | null {
    return this.seen.get(id) ?? null;
  }
}

export interface FriendViewDeps {
  friends: Friends;
  presence: Presence;
  clock: () => number;
  /** A player's card on chain, or null when it cannot be read. */
  card: (id: number) => Promise<PlayerCard | null>;
  /** The match an address plays now. */
  playingNow: (address: string) => { id: number; endAt: number } | null;
  invitesFor: (id: number) => FriendInvite[];
}

/** Where a player is: in a match, in the app in the last minute, or neither, with when they were last seen. */
export function statusOf(
  deps: FriendViewDeps,
  id: number,
): Pick<FriendView, "status" | "seenAt" | "matchId" | "matchEndAt"> {
  const seen = deps.presence.of(id);
  if (!seen) return { status: "offline", seenAt: 0 };
  const playing = deps.playingNow(seen.address);
  if (playing) return { status: "match", seenAt: seen.at, matchId: playing.id, matchEndAt: playing.endAt };
  const status: FriendStatus = deps.clock() - seen.at <= onlineFor ? "online" : "offline";
  return { status, seenAt: seen.at };
}

async function viewOf(deps: FriendViewDeps, id: number, since: number): Promise<FriendView> {
  const card = await deps.card(id).catch(() => null);
  return {
    playerId: id,
    name: card?.name ?? "",
    avatar: card?.avatar ?? -1,
    race: card?.race ?? -1,
    level: card?.level ?? 1,
    ratings: card?.ratings ?? [1000, 1000],
    ...statusOf(deps, id),
    since,
  };
}

/** Online first, then in a match, then by when they were last seen. */
const order: Record<FriendStatus, number> = { online: 0, match: 1, offline: 2 };

/**
 * The friends sheet of a player of the chain. `need` says why they cannot
 * have friends yet: a guest signs in first; a player who signed in plays a
 * match first, so the chain knows them.
 */
export async function friendsView(
  deps: FriendViewDeps,
  me: number | null,
  need: FriendsView["need"] | null = null,
): Promise<FriendsView> {
  if (me === null || need) {
    return { need: need ?? "signin", me: null, friends: [], received: [], sent: [], invites: [], maxFriends };
  }
  const links = [...deps.friends.links(me)];
  const [self, ...others] = await Promise.all([
    viewOf(deps, me, 0),
    ...links.map(([id, link]) => viewOf(deps, id, link.since)),
  ]);
  const by = (state: LinkState) => others.filter((_, i) => links[i]![1].state === state);
  const friends = by("friend").sort(
    (left, right) =>
      order[left.status] - order[right.status] || right.seenAt - left.seenAt || left.name.localeCompare(right.name),
  );
  return {
    me: self!,
    friends,
    received: by("received").sort((left, right) => right.since - left.since),
    sent: by("sent").sort((left, right) => right.since - left.since),
    // Only invites from friends: a former friend's lobby is not shown.
    invites: deps.invitesFor(me).filter((inv) => deps.friends.areFriends(me, inv.from)),
    maxFriends,
  };
}
