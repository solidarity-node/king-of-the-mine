// The matches: "Find a player", creating and
// joining a match, the moves, the bots that fill the seats, the views and
// journals, and the click statistics.

import type { BotLevel, Move, Race } from "@kingofthemine/core";
import {
  Body,
  ConflictException,
  Controller,
  Inject,
  NotFoundException,
  Param,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ChainIds } from "../accounts/chainIds.ts";
import { addressPattern } from "../auth/auth.ts";
import { Caller, SessionGuard } from "../auth/session.guard.ts";
import { BotPool } from "../bots/pool.ts";
import { Config } from "../config/config.ts";
import { Games } from "../game/games.ts";
import { ClientIp } from "../http/clientIp.ts";
import { TooManyRequestsException } from "../http/errors.ts";
import { RateLimit } from "../http/limits.ts";
import {
  BotLevelField,
  IdParam,
  type MatchChoice,
  MatchChoiceBody,
  MovesField,
  RaceField,
  TeamField,
  WholeBody,
  positiveId,
  queryNumber,
} from "../http/pipes.ts";
import { Get, Post } from "../http/routes.ts";
import { Matchmaking } from "./matchmaking.ts";
import { ClickStats } from "./stats.ts";

const MatchId = positiveId("invalid match id");
const MatchIdQuery = queryNumber("invalid match id", { min: 1 });

@Controller()
export class MatchesController {
  /** Bots asked for a match, per network. */
  private readonly fills: RateLimit;

  constructor(
    @Inject(Config) config: Config,
    @Inject(Games) private readonly games: Games,
    @Inject(Matchmaking) private readonly queue: Matchmaking,
    @Inject(BotPool) private readonly pool: BotPool,
    @Inject(ClickStats) private readonly clickStats: ClickStats,
    @Inject(ChainIds) private readonly chainIds: ChainIds,
  ) {
    this.fills = new RateLimit(config.fillsPerIpPerHour, 3600_000);
  }

  // ── "Find a player" ──

  @Get("queue")
  @UseGuards(SessionGuard)
  queueStatus(@Caller() me: string) {
    return this.queue.status(me);
  }

  @Post("queue")
  @UseGuards(SessionGuard)
  joinQueue(@Caller() me: string, @Body(MatchChoiceBody) choice: MatchChoice) {
    return this.queue.enter(me, choice);
  }

  @Post("queue/leave")
  @UseGuards(SessionGuard)
  leaveQueue(@Caller() me: string) {
    this.queue.leave(me);
    return { status: "none" };
  }

  // ── Reading matches ──

  @Get("matches/open")
  open() {
    return this.games.openMatches();
  }

  @Get("matches/:id/journal")
  journal(@Param("id", IdParam) id: number) {
    const journal = this.games.journal(id);
    if (!journal) throw new ConflictException("the journal is published once the match is settled");
    return journal;
  }

  @Get("matches/:id")
  view(@Param("id", IdParam) id: number) {
    return this.games.view(id);
  }

  @Get("players/:id/matches")
  playerMatches(@Param("id", IdParam) id: number) {
    return this.games.playerMatches(id);
  }

  /** The server's number of a player (PlayerRecord.id), by address. */
  @Get("players/of/:address")
  playerOf(@Param("address") address: string) {
    if (!addressPattern.test(address)) throw new NotFoundException("not found");
    return { playerId: this.games.playerOf(address)?.id ?? null };
  }

  @Get("stats/clicks")
  clicks(@Query("match", MatchIdQuery) matchId: number) {
    return { matchId, clicks: this.clickStats.forMatch(matchId) };
  }

  // ── Playing ──

  @Post("matches")
  @UseGuards(SessionGuard)
  create(@Caller() me: string, @Body(MatchChoiceBody) { format, length, race }: MatchChoice) {
    return { id: this.games.create(me, format, length, race) };
  }

  @Post("matches/:id/join")
  @UseGuards(SessionGuard)
  async join(
    @Caller() me: string,
    @Param("id", IdParam) id: number,
    @Body("race", RaceField) race: Race,
    @Body("team", TeamField) team: number,
  ) {
    // A match only for friends lets in the players invited, by their number on chain.
    const invite = this.games.match(id).invite;
    const chainId = invite ? ((await this.chainIds.kept(me).catch(() => null)) ?? undefined) : undefined;
    this.games.join(id, me, race, team, chainId);
    return {};
  }

  @Post("matches/:id/race")
  @UseGuards(SessionGuard)
  race(@Caller() me: string, @Param("id", IdParam) id: number, @Body("race", RaceField) race: Race) {
    this.games.changeRace(id, me, race);
    return {};
  }

  @Post("matches/:id/leave")
  @UseGuards(SessionGuard)
  leave(@Caller() me: string, @Param("id", IdParam) id: number) {
    this.games.leave(id, me);
    return {};
  }

  /** Moves sent together apply all or none; the referee checks each of them. */
  @Post("matches/:id/moves")
  @UseGuards(SessionGuard)
  moves(@Caller() me: string, @Param("id", IdParam) id: number, @Body("moves", MovesField) moves: Move[]) {
    return { results: this.games.play(id, me, moves) };
  }

  @Post("bots/fill")
  @UseGuards(SessionGuard)
  async fill(
    @ClientIp() ip: string,
    @Body("matchId", MatchId) matchId: number,
    @Body("level", BotLevelField) level: BotLevel,
  ) {
    if (!this.fills.take(ip)) throw new TooManyRequestsException("too many bot requests from this network");
    return { added: await this.pool.fill(matchId, level) };
  }

  @Post("stats/clicks")
  @UseGuards(SessionGuard)
  reportClicks(@Caller() me: string, @Body(WholeBody) report: Record<string, unknown>) {
    return this.clickStats.record(me, report);
  }
}
