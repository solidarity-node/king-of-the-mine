// A player: their level, the rankings, the miner's cards, the name check,
// the GNOT a card's save costs. The faucet that gave
// guests GNOT is gone since 2 December: anyone could drain the server key
// with it.

import { Controller, Inject, Param, Query, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { qevalValues, type RankingBoard } from "@clickerwars/core";
import { TopUpRefused, checkName, saveNeeds } from "../../cards.ts";
import { avatarLevels, heroLevels, raceLevels, rankedLevel } from "../../progression.ts";
import { rankingBoards } from "../../ranking.ts";
import type { Context } from "../context.ts";
import { CTX, Caller, Get, HttpError, Post, SessionGuard, ipOf, reply } from "../http.ts";

@Controller()
export class PlayerController {
  constructor(@Inject(CTX) private readonly ctx: Context) {}

  @Get("me")
  @UseGuards(SessionGuard)
  me(@Caller() me: string) {
    const { profiles, games } = this.ctx;
    return { playerId: games.player(me).id, address: me, ...profiles.get(me), raceLevels, heroLevels, avatarLevels, rankedLevel };
  }

  @Get("ranking")
  @UseGuards(SessionGuard)
  async ranking(@Caller() me: string, @Query("board") boardParam?: string) {
    const board = Number(boardParam ?? 0);
    if (!(Number.isInteger(board) && board >= 0 && board < rankingBoards)) return reply(400, { error: "unknown ranking" });
    try {
      const id = await this.ctx.chainIdOf(me);
      const [top, you] = await Promise.all([this.ctx.rankings.top(board as RankingBoard), id === null ? null : this.ctx.rankings.card(id)]);
      return { ...top, you };
    } catch (err) {
      console.warn("ranking:", err instanceof Error ? err.message : err);
      return reply(503, { error: "the ranking cannot be read right now; try again in a moment" });
    }
  }

  /** The session's own card. */
  @Get("card")
  @UseGuards(SessionGuard)
  myCard(@Caller() me: string, @Query("fresh") fresh?: string) {
    return this.card(me, null, fresh === "1");
  }

  /** Another player's card, by their number on chain. */
  @Get("cards/:id")
  @UseGuards(SessionGuard)
  playerCard(@Caller() me: string, @Param("id") id: string, @Query("fresh") fresh?: string) {
    if (!/^\d+$/.test(id)) throw new HttpError(404, "not found");
    return this.card(me, Number(id), fresh === "1");
  }

  /** A player's frame, title and medals, with the card's background from the shop. */
  private look(address: string) {
    const background = this.ctx.shop.decorations(address).card;
    return { ...this.ctx.challenges.look(address), ...(background ? { background } : {}) };
  }

  private async card(me: string, of: number | null, fresh: boolean) {
    const { accounts, challenges, rankings } = this.ctx;
    const mine = of === null;
    try {
      const id = mine ? await this.ctx.chainIdOf(me) : of;
      if (id === null) {
        // A new email account has no player on chain until its first action: an empty card it can fill.
        if (accounts.pendingOf(me)) return { card: { ...(await rankings.card(0)), ranked: true }, look: this.look(me) };
        return { card: null, look: this.look(me) }; // a guest the chain has not seen yet
      }
      if (mine) challenges.learn(id, me);
      if (fresh) rankings.forgetCard(id);
      let card = await rankings.card(id);
      // An email account is ranked once its key is bound, at its first action on chain.
      if (mine && accounts.pendingOf(me)) card = { ...card, ranked: true };
      // The chain gets the experience of the unranked matches later: a player sees on their card the level the server counted.
      const counted = mine ? this.ctx.profiles.get(me) : null;
      if (counted && counted.xp > card.xp) card = { ...card, ...counted };
      if (!mine && card.since === 0) return reply(404, { error: "no such player" });
      const owner = mine ? me : challenges.addressOf(id);
      return { card, look: owner ? this.look(owner) : null };
    } catch (err) {
      if (err instanceof Error && "status" in err) throw err;
      console.warn("card:", err instanceof Error ? err.message : err);
      return reply(503, { error: "the card cannot be read right now; try again in a moment" });
    }
  }

  @Get("names/check")
  @UseGuards(SessionGuard)
  async checkName(@Caller() me: string, @Query("name") name?: string) {
    const { reader, config } = this.ctx;
    const read = async (expr: string) => qevalValues(await reader.qeval(config.playersPath, expr));
    return checkName(read, name ?? "", await this.ctx.chainIdOf(me));
  }

  @Post("card/gas")
  @UseGuards(SessionGuard)
  async cardGas(@Caller() me: string, @Req() req: Request) {
    const { accounts, rankings, reader, topUps, config, limits, recentCount } = this.ctx;
    if (!this.ctx.provider) return reply(503, { error: "the chain cannot be reached right now" });
    // What costs the server GNOT here (a key bound, GNOT sent) happens a few times a day per network:
    // every email alias is a new account. The slot is taken first, so that requests at the same time cannot all pass.
    const recent = recentCount(limits.topUpsByIp, ipOf(req, config.trustProxy), 24 * 3600_000);
    if (recent.length >= config.topUpsPerIpPerDay) return reply(429, { error: "many cards were saved from this network today; try again tomorrow" });
    const slot = Date.now();
    recent.push(slot);
    let spent = false;
    try {
      // The key of an email account is bound to its player before it signs the card.
      if (accounts.pendingOf(me)) {
        await accounts.ensureBound(me);
        spent = true;
        rankings.forget();
      }
      const id = await reader.playerIdOf(me);
      const card = id === null ? null : await rankings.card(id);
      if (!card?.ranked) return reply(403, { error: "sign in to choose a name and an avatar" });
      // The chain gets the experience gained off chain first: SetAvatar checks the level there.
      await this.ctx.carryXP(me);
      rankings.forgetCard(id!);
      const out = await topUps.topUp(me, saveNeeds(card));
      if (out.sent > 0) spent = true;
      return out;
    } catch (err) {
      if (err instanceof TopUpRefused) return reply(429, { error: err.message });
      throw err;
    } finally {
      // A save that cost the server nothing does not count.
      const i = recent.indexOf(slot);
      if (!spent && i >= 0) recent.splice(i, 1);
    }
  }
}
