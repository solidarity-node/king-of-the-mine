// A player: their level, and the rankings.

import { type RankingBoard, messageOf } from "@kingofthemine/core";
import { Controller, Inject, Query, ServiceUnavailableException, UseGuards } from "@nestjs/common";
import { ChainIds } from "../accounts/chainIds.ts";
import { Caller, SessionGuard } from "../auth/session.guard.ts";
import { Games } from "../game/games.ts";
import { queryNumber } from "../http/pipes.ts";
import { Get } from "../http/routes.ts";
import { avatarLevels, heroLevels, raceLevels, rankedLevel } from "../game/unlocks.ts";
import { Profiles } from "./profiles.ts";
import { Rankings, rankingBoards } from "./ranking.ts";

const RankingBoardQuery = queryNumber("unknown ranking", { min: 0, below: rankingBoards, missing: 0 });

@Controller()
@UseGuards(SessionGuard)
export class PlayersController {
  constructor(
    @Inject(Games) private readonly games: Games,
    @Inject(Profiles) private readonly profiles: Profiles,
    @Inject(Rankings) private readonly rankings: Rankings,
    @Inject(ChainIds) private readonly chainIds: ChainIds,
  ) {}

  @Get("me")
  me(@Caller() me: string) {
    return {
      playerId: this.games.player(me).id,
      address: me,
      ...this.profiles.get(me),
      raceLevels,
      heroLevels,
      avatarLevels,
      rankedLevel,
    };
  }

  @Get("ranking")
  async ranking(@Caller() me: string, @Query("board", RankingBoardQuery) board: RankingBoard) {
    try {
      const id = await this.chainIds.of(me);
      const [top, season, you] = await Promise.all([
        this.rankings.top(board),
        this.rankings.season(),
        id === null ? null : this.rankings.card(id),
      ]);
      return { ...top, season, you };
    } catch (err) {
      console.warn("ranking:", messageOf(err));
      throw new ServiceUnavailableException("the ranking cannot be read right now; try again in a moment");
    }
  }
}
