// The matches: "Find a player", creating and
// joining a match, the moves, the bots that fill the seats, the views and
// journals, and the click statistics.

import type { BotLevel, Length, Move, Race } from "@kingofthemine/core";
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  HttpException,
  Inject,
  NotFoundException,
  Param,
  Query,
  UseGuards,
} from "@nestjs/common";
import { EmailAccounts } from "../accounts/accounts.ts";
import { ChainIds } from "../accounts/chainIds.ts";
import { Caller, SessionGuard } from "../auth/session.guard.ts";
import { BotPool } from "../bot/pool.ts";
import { Config } from "../config/config.ts";
import { Games } from "../game/games.ts";
import { offeredLengths } from "../game/rules.ts";
import { ClientIp } from "../http/clientIp.ts";
import { TooManyRequestsException } from "../http/errors.ts";
import { RateLimit } from "../http/limits.ts";
import {
  BotLevelField,
  IdParam,
  type MatchChoice,
  MatchChoiceBody,
  RaceField,
  TeamField,
  WholeBody,
  positiveId,
  queryNumber,
} from "../http/pipes.ts";
import { Get, Post } from "../http/routes.ts";
import { Profiles, raceLocked, rankedLevel } from "../players/progression.ts";
import { Rankings } from "../players/ranking.ts";
import { Queue } from "./matchmaking.ts";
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
    @Inject(Queue) private readonly queue: Queue,
    @Inject(BotPool) private readonly pool: BotPool,
    @Inject(ClickStats) private readonly clickStats: ClickStats,
    @Inject(Profiles) private readonly profiles: Profiles,
    @Inject(Rankings) private readonly rankings: Rankings,
    @Inject(EmailAccounts) private readonly accounts: EmailAccounts,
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
  async joinQueue(@Caller() me: string, @Body(MatchChoiceBody) { format, length, race }: MatchChoice) {
    if (!offeredLengths.includes(length as Length))
      throw new BadRequestException("matches last 3 or 5 minutes for now");
    const level = this.profiles.get(me).level;
    const locked = raceLocked(level, race);
    if (locked) throw new ConflictException(locked);
    if (this.games.busy(me)) throw new ConflictException("you are playing a match already: finish it first");
    // Giving up a ranked match closes "Find a player" for a while.
    const wait = this.games.queueWait(me);
    if (wait > 0)
      throw new ConflictException(`you left a ranked match: Find a player opens again in ${Math.ceil(wait / 60)} min`);
    // Ranked players meet ranked players first: signed in, and at the ranked level.
    const id = await this.chainIds.of(me).catch(() => null);
    const card = id === null ? null : await this.rankings.card(id).catch(() => null);
    const ranked = (!!card?.ranked || this.accounts.pendingOf(me) !== null) && level >= rankedLevel;
    return this.queue.join(me, format, length, race, ranked);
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

  @Get("players/of/:address")
  playerOf(@Param("address") address: string) {
    if (!/^g1[0-9a-z]{38}$/.test(address)) throw new NotFoundException("not found");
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
  moves(@Caller() me: string, @Param("id", IdParam) id: number, @Body("moves") moves: Move[]) {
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
    const out = this.clickStats.record(me, report);
    if ("error" in out) throw new HttpException(out.error, out.status);
    return out;
  }
}
