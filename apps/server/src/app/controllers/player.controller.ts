// A player: their level, the rankings, the miner's cards, the name check,
// the GNOT a card's save costs, and the faucet.

import { Controller, Inject, Param, Query, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { qevalValues, type RankingBoard } from "@clickerwars/core";
import { addressPattern } from "../../auth.ts";
import { TopUpRefused, checkName, saveNeeds } from "../../cards.ts";
import { avatarLevels, heroLevels, raceLevels } from "../../progression.ts";
import { rankingBoards } from "../../ranking.ts";
import type { Context } from "../context.ts";
import { CTX, Caller, Get, HttpError, Post, SessionGuard, bodyOf, ipOf, reply } from "../http.ts";

@Controller()
export class PlayerController {
  constructor(@Inject(CTX) private readonly ctx: Context) {}

  @Get("me")
  @UseGuards(SessionGuard)
  me(@Caller() me: string) {
    const { profiles, games } = this.ctx;
    profiles.refreshSoon(me);
    return { playerId: games.player(me).id, address: me, ...profiles.get(me), raceLevels, heroLevels, avatarLevels };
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

  private async card(me: string, of: number | null, fresh: boolean) {
    const { accounts, challenges, rankings } = this.ctx;
    const mine = of === null;
    try {
      const id = mine ? await this.ctx.chainIdOf(me) : of;
      if (id === null) {
        // A new email account has no player on chain until its first action: an empty card it can fill.
        if (accounts.pendingOf(me)) return { card: { ...(await rankings.card(0)), ranked: true }, look: challenges.look(me) };
        return { card: null, look: challenges.look(me) }; // a guest the chain has not seen yet
      }
      if (mine) challenges.learn(id, me);
      if (fresh) rankings.forgetCard(id);
      let card = await rankings.card(id);
      // An email account is ranked once its key is bound, at its first action on chain.
      if (mine && accounts.pendingOf(me)) card = { ...card, ranked: true };
      if (!mine && card.since === 0) return reply(404, { error: "no such player" });
      const owner = mine ? me : challenges.addressOf(id);
      return { card, look: owner ? challenges.look(owner) : null };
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
  async cardGas(@Caller() me: string) {
    const { accounts, rankings, reader, topUps } = this.ctx;
    if (!this.ctx.provider) return reply(503, { error: "the chain cannot be reached right now" });
    // The key of an email account is bound to its player before it signs the card.
    if (accounts.pendingOf(me)) {
      await accounts.ensureBound(me);
      rankings.forget();
    }
    const id = await reader.playerIdOf(me);
    const card = id === null ? null : await rankings.card(id);
    if (!card?.ranked) return reply(403, { error: "sign in to choose a name and an avatar" });
    try {
      return await topUps.topUp(me, saveNeeds(card));
    } catch (err) {
      if (err instanceof TopUpRefused) return reply(429, { error: err.message });
      throw err;
    }
  }

  @Post("faucet")
  async faucet(@Req() req: Request) {
    const address = String(bodyOf(req).address ?? "");
    if (!addressPattern.test(address)) return reply(400, { error: "invalid address" });
    const out = await this.ctx.faucet(address, ipOf(req));
    return reply(out.status, out.body);
  }
}
