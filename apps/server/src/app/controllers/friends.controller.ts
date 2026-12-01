// Friends: the friends sheet, requests by name or
// from a card, and invites to a match only for friends.

import { Controller, Inject, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { Format, type FriendsView, type Length, type Race } from "@clickerwars/core";
import { friendsView } from "../../friends.ts";
import type { Context } from "../context.ts";
import { CTX, Caller, Get, HttpError, Post, SessionGuard, bodyOf, num, reply } from "../http.ts";

@Controller()
export class FriendsController {
  constructor(@Inject(CTX) private readonly ctx: Context) {}

  /** The session's player on chain, and why they cannot have friends yet: a guest signs in, a new account plays a match first. */
  private async whoIs(me: string): Promise<{ id: number | null; need: FriendsView["need"] | null }> {
    let id: number | null;
    try {
      id = await this.ctx.chainIdKept(me);
    } catch {
      throw new HttpError(503, "the chain cannot be reached; try again in a minute");
    }
    if (id !== null) this.ctx.presence.mark(id, me);
    const signedIn = this.ctx.accounts.pendingOf(me) !== null || (id !== null && !!(await this.ctx.rankings.card(id).catch(() => null))?.ranked);
    return { id, need: !signedIn ? "signin" : id === null ? "match" : null };
  }

  /** The player of the chain of a session who can have friends; refuses the others, saying why. */
  private async signedIn(me: string): Promise<number> {
    const { id, need } = await this.whoIs(me);
    if (need === "signin" || id === null) throw new HttpError(403, need === "match" ? "play one match first: then the chain knows you" : "sign in to have friends");
    return id;
  }

  private async view(me: string): Promise<FriendsView> {
    const { id, need } = await this.whoIs(me);
    return friendsView(this.ctx.friendDeps, id, need);
  }

  @Get("friends")
  @UseGuards(SessionGuard)
  list(@Caller() me: string) {
    return this.view(me);
  }

  /** Asks a player to be friends, by `name` or `playerId`; accepts their request if they had sent one. */
  @Post("friends/add")
  @UseGuards(SessionGuard)
  async add(@Caller() me: string, @Req() req: Request) {
    const id = await this.signedIn(me);
    const b = bodyOf(req);
    let other: number | null;
    if (typeof b.name === "string") {
      const name = b.name.trim().toLowerCase();
      if (!/^[a-z0-9_]{3,16}$/.test(name)) return reply(400, { error: "a name has 3 to 16 letters, numbers or _" });
      other = await this.ctx.nameOwner(name).catch(() => {
        throw new HttpError(503, "the chain cannot be reached; try again in a minute");
      });
      if (other === null) return reply(404, { error: `no player is called ${name}` });
    } else {
      other = num(b.playerId);
      if (!(Number.isInteger(other) && other > 0)) return reply(400, { error: "name or playerId is needed" });
      const card = await this.ctx.rankings.card(other).catch(() => null);
      if (!card || card.since === 0) return reply(404, { error: "no such player" });
      if (!card.ranked) return reply(409, { error: "this player has not signed in yet: guests cannot have friends" });
    }
    this.ctx.friends.request(id, other);
    return this.view(me);
  }

  @Post("friends/accept")
  @UseGuards(SessionGuard)
  async accept(@Caller() me: string, @Req() req: Request) {
    this.ctx.friends.accept(await this.signedIn(me), num(bodyOf(req).playerId));
    return this.view(me);
  }

  /** Declines a request, cancels one sent, or removes a friend. */
  @Post("friends/drop")
  @UseGuards(SessionGuard)
  async drop(@Caller() me: string, @Req() req: Request) {
    this.ctx.friends.drop(await this.signedIn(me), num(bodyOf(req).playerId));
    return this.view(me);
  }

  /** Opens a match only for the player and a friend: the other team in a 1v1, theirs in a 2v2. */
  @Post("friends/invite")
  @UseGuards(SessionGuard)
  async invite(@Caller() me: string, @Req() req: Request) {
    const id = await this.signedIn(me);
    const b = bodyOf(req);
    const friend = num(b.playerId), format = num(b.format), length = num(b.length), race = num(b.race);
    if (![Format.Duel, Format.Teams].includes(format) || ![0, 1, 2].includes(length) || ![0, 1, 2, 3].includes(race)) return reply(400, { error: "unknown format, length or race" });
    if (!this.ctx.friends.areFriends(id, friend)) return reply(409, { error: "invite a friend: this player is not one yet" });
    const [mine, theirs] = await Promise.all([this.ctx.rankings.card(id).catch(() => null), this.ctx.rankings.card(friend).catch(() => null)]);
    const nameOf = (n: number, c: { name: string } | null) => c?.name || `Player #${n}`;
    const matchId = this.ctx.games.createInvite(me, format as Format, length as Length, race as Race, {
      from: id,
      fromName: nameOf(id, mine),
      to: [friend],
      names: [nameOf(friend, theirs)],
    });
    return { id: matchId };
  }

  /** Says no to an invite: the inviter sees it, and may play a bot instead. */
  @Post("friends/decline")
  @UseGuards(SessionGuard)
  async decline(@Caller() me: string, @Req() req: Request) {
    const matchId = num(bodyOf(req).matchId);
    if (!(Number.isInteger(matchId) && matchId > 0)) return reply(400, { error: "invalid match id" });
    this.ctx.games.declineInvite(matchId, await this.signedIn(me));
    return this.view(me);
  }
}
