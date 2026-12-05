// What a player earns off chain: the challenges, nuggets and looks,
// and the story mode.

import { Controller, Inject, Param, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { AnyRace, type BotLevel, type Race } from "@clickerwars/core";
import type { Context } from "../context.ts";
import { CTX, Caller, Get, HttpError, Post, SessionGuard, bodyOf, num, reply } from "../http.ts";

@Controller()
@UseGuards(SessionGuard)
export class ProgressController {
  constructor(@Inject(CTX) private readonly ctx: Context) {}

  @Get("challenges")
  challenges(@Caller() me: string) {
    return this.ctx.challenges.view(me);
  }

  /** What a match did for the player's challenges, for the end of the match. */
  @Get("challenges/match/:id")
  matchChallenges(@Caller() me: string, @Param("id") id: string) {
    if (!/^\d+$/.test(id)) throw new HttpError(404, "not found");
    const report = this.ctx.challenges.report(me, Number(id));
    return report ?? reply(404, { error: "this match is not counted yet" });
  }

  @Post("challenges/chest")
  chest(@Caller() me: string) {
    return this.ctx.challenges.openChest(me);
  }

  @Post("looks/buy")
  buyLook(@Caller() me: string, @Req() req: Request) {
    return this.ctx.challenges.buy(me, String(bodyOf(req).look ?? ""));
  }

  @Post("looks/wear")
  wearLook(@Caller() me: string, @Req() req: Request) {
    const b = bodyOf(req);
    const kind = b.kind === "title" ? "title" : b.kind === "frame" ? "frame" : null;
    if (!kind) return reply(400, { error: "a look is a frame or a title" });
    return this.ctx.challenges.wear(me, String(b.look ?? ""), kind);
  }

  @Get("campaign")
  campaign(@Caller() me: string) {
    return this.ctx.campaign.view(me);
  }

  /** Starts an opened story level against its bot, with the race the player chose, or the one the level imposes. */
  @Post("campaign/play")
  async playLevel(@Caller() me: string, @Req() req: Request) {
    const b = bodyOf(req);
    const def = await this.ctx.campaign.opened(me, num(b.level));
    const race = def.you !== undefined && def.you !== AnyRace ? def.you : num(b.race);
    const id = this.ctx.games.createLevel(me, race as Race, def);
    await this.ctx.pool.fill(id, def.bot as BotLevel, def.race as Race);
    return { id };
  }
}
