// What a player earns off chain: the challenges, nuggets and looks,
// and the story mode.

import { AnyRace, type BotLevel, type Race } from "@kingofthemine/core";
import { Body, Controller, Inject, NotFoundException, Param, UseGuards } from "@nestjs/common";
import { Caller, SessionGuard } from "../auth/session.guard.ts";
import { BotPool } from "../bot/pool.ts";
import { Games } from "../game/games.ts";
import { IdParam, Text, positiveId, raceOf, word } from "../http/pipes.ts";
import { Get, Post } from "../http/routes.ts";
import { Campaign } from "./campaign.ts";
import { Challenges } from "./challenges.ts";

const LookKind = word(["frame", "title"], "a look is a frame or a title");
const LevelNumber = positiveId("no such level");

@Controller()
@UseGuards(SessionGuard)
export class ProgressController {
  constructor(
    @Inject(Challenges) private readonly challenges: Challenges,
    @Inject(Campaign) private readonly campaign: Campaign,
    @Inject(Games) private readonly games: Games,
    @Inject(BotPool) private readonly pool: BotPool,
  ) {}

  @Get("challenges")
  challengesView(@Caller() me: string) {
    return this.challenges.view(me);
  }

  /** What a match did for the player's challenges, for the end of the match. */
  @Get("challenges/match/:id")
  matchChallenges(@Caller() me: string, @Param("id", IdParam) id: number) {
    const report = this.challenges.report(me, id);
    if (!report) throw new NotFoundException("this match is not counted yet");
    return report;
  }

  @Post("challenges/chest")
  chest(@Caller() me: string) {
    return this.challenges.openChest(me);
  }

  @Post("looks/buy")
  buyLook(@Caller() me: string, @Body("look", Text) look: string) {
    return this.challenges.buy(me, look);
  }

  @Post("looks/wear")
  wearLook(@Caller() me: string, @Body("kind", LookKind) kind: "frame" | "title", @Body("look", Text) look: string) {
    return this.challenges.wear(me, look, kind);
  }

  @Get("campaign")
  campaignView(@Caller() me: string) {
    return this.campaign.view(me);
  }

  /** Starts an opened story level against its bot, with the race the player chose, or the one the level imposes. */
  @Post("campaign/play")
  async playLevel(@Caller() me: string, @Body("level", LevelNumber) level: number, @Body("race") raceAsked: unknown) {
    const def = await this.campaign.opened(me, level);
    const race = def.you !== undefined && def.you !== AnyRace ? def.you : raceOf(raceAsked);
    const id = this.games.createLevel(me, race as Race, def);
    await this.pool.fill(id, def.bot as BotLevel, def.race as Race);
    return { id };
  }
}
