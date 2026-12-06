// Friends: the friends sheet, requests by name or
// from a card, and invites to a match only for friends.

import type { FriendsView } from "@kingofthemine/core";
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Inject,
  NotFoundException,
  type PipeTransform,
  ServiceUnavailableException,
  UseGuards,
} from "@nestjs/common";
import { EmailAccounts } from "../accounts/accounts.ts";
import { ChainIds } from "../accounts/chainIds.ts";
import { Caller, SessionGuard } from "../auth/session.guard.ts";
import { Games } from "../game/games.ts";
import { type MatchChoice, MatchChoiceBody, positiveId } from "../http/pipes.ts";
import { Get, Post } from "../http/routes.ts";
import { Rankings } from "../players/ranking.ts";
import { type FriendViewDeps, Friends, Presence, friendsView } from "./friends.ts";

/** Who a friend request is for: a name, or a player's number on chain. */
type FriendTarget = { name: string } | { playerId: number };

const FriendTargetBody: PipeTransform<unknown, FriendTarget> = {
  transform(body) {
    const b = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
    if (typeof b.name === "string") {
      const name = b.name.trim().toLowerCase();
      if (!/^[a-z0-9_]{3,16}$/.test(name)) throw new BadRequestException("a name has 3 to 16 letters, numbers or _");
      return { name };
    }
    const playerId = b.playerId;
    if (typeof playerId !== "number" || !Number.isInteger(playerId) || playerId <= 0)
      throw new BadRequestException("name or playerId is needed");
    return { playerId };
  },
};

const PlayerId = positiveId("invalid player id");
const MatchId = positiveId("invalid match id");

const chainDown = () => new ServiceUnavailableException("the chain cannot be reached; try again in a minute");

@Controller()
@UseGuards(SessionGuard)
export class FriendsController {
  private readonly viewDeps: FriendViewDeps;

  constructor(
    @Inject(Friends) private readonly friends: Friends,
    @Inject(Presence) private readonly presence: Presence,
    @Inject(Games) private readonly games: Games,
    @Inject(Rankings) private readonly rankings: Rankings,
    @Inject(ChainIds) private readonly chainIds: ChainIds,
    @Inject(EmailAccounts) private readonly accounts: EmailAccounts,
  ) {
    this.viewDeps = {
      friends,
      presence,
      clock: () => games.clock(),
      card: (id) => rankings.card(id),
      playingNow: (address) => games.playingNow(address),
      invitesFor: (id) => games.invitesFor(id),
    };
  }

  @Get("friends")
  list(@Caller() me: string) {
    return this.view(me);
  }

  /** Asks a player to be friends, by `name` or `playerId`; accepts their request if they had sent one. */
  @Post("friends/add")
  async add(@Caller() me: string, @Body(FriendTargetBody) target: FriendTarget) {
    const id = await this.signedIn(me);
    let other: number | null;
    if ("name" in target) {
      other = await this.chainIds.ofName(target.name).catch(() => {
        throw chainDown();
      });
      if (other === null) throw new NotFoundException(`no player is called ${target.name}`);
    } else {
      other = target.playerId;
      const card = await this.rankings.card(other).catch(() => null);
      if (!card || card.since === 0) throw new NotFoundException("no such player");
      if (!card.ranked) throw new ConflictException("this player has not signed in yet: guests cannot have friends");
    }
    this.friends.request(id, other);
    return this.view(me);
  }

  @Post("friends/accept")
  async accept(@Caller() me: string, @Body("playerId", PlayerId) playerId: number) {
    this.friends.accept(await this.signedIn(me), playerId);
    return this.view(me);
  }

  /** Declines a request, cancels one sent, or removes a friend. */
  @Post("friends/drop")
  async drop(@Caller() me: string, @Body("playerId", PlayerId) playerId: number) {
    this.friends.drop(await this.signedIn(me), playerId);
    return this.view(me);
  }

  /** Opens a match only for the player and a friend: the other team in a 1v1, theirs in a 2v2. */
  @Post("friends/invite")
  async invite(
    @Caller() me: string,
    @Body(MatchChoiceBody) choice: MatchChoice,
    @Body("playerId", PlayerId) friend: number,
  ) {
    const id = await this.signedIn(me);
    if (!this.friends.areFriends(id, friend))
      throw new ConflictException("invite a friend: this player is not one yet");
    const [mine, theirs] = await Promise.all([
      this.rankings.card(id).catch(() => null),
      this.rankings.card(friend).catch(() => null),
    ]);
    const nameOf = (n: number, card: { name: string } | null) => card?.name || `Player #${n}`;
    const matchId = this.games.createInvite(me, choice.format, choice.length, choice.race, {
      from: id,
      fromName: nameOf(id, mine),
      to: [friend],
      names: [nameOf(friend, theirs)],
    });
    return { id: matchId };
  }

  /** Says no to an invite: the inviter sees it, and may play a bot instead. */
  @Post("friends/decline")
  async decline(@Caller() me: string, @Body("matchId", MatchId) matchId: number) {
    this.games.declineInvite(matchId, await this.signedIn(me));
    return this.view(me);
  }

  /** The session's player on chain, and why they cannot have friends yet: a guest signs in, a new account plays a match first. */
  private async whoIs(me: string): Promise<{ id: number | null; need: FriendsView["need"] | null }> {
    const id = await this.chainIds.kept(me).catch(() => {
      throw chainDown();
    });
    if (id !== null) this.presence.mark(id, me);
    const signedIn =
      this.accounts.pendingOf(me) !== null ||
      (id !== null && !!(await this.rankings.card(id).catch(() => null))?.ranked);
    if (!signedIn) return { id, need: "signin" };
    if (id === null) return { id, need: "match" };
    return { id, need: null };
  }

  /** The player of the chain of a session who can have friends; refuses the others, saying why. */
  private async signedIn(me: string): Promise<number> {
    const { id, need } = await this.whoIs(me);
    if (need === "match") throw new ForbiddenException("play one match first: then the chain knows you");
    if (need === "signin" || id === null) throw new ForbiddenException("sign in to have friends");
    return id;
  }

  private async view(me: string): Promise<FriendsView> {
    const { id, need } = await this.whoIs(me);
    return friendsView(this.viewDeps, id, need);
  }
}
