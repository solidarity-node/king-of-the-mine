// The matches: "Find a player", creating and
// joining a match, the moves, the bots that fill the seats, the views and
// journals, and the click statistics.

import { Controller, Inject, Param, Query, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { BotLevel, type Format, type Length, type Race } from "@clickerwars/core";
import type { Move } from "../../game/games.ts";
import { offeredLengths } from "../../game/rules.ts";
import { raceLocked, rankedLevel } from "../../progression.ts";
import type { Context } from "../context.ts";
import { CTX, Caller, Get, HttpError, Post, SessionGuard, bodyOf, ipOf, num, reply } from "../http.ts";

/** A match or player number in a path; anything else is not a route. */
function idOf(raw: string): number {
  if (!/^\d+$/.test(raw)) throw new HttpError(404, "not found");
  return Number(raw);
}

@Controller()
export class MatchesController {
  constructor(@Inject(CTX) private readonly ctx: Context) {}

  // ── "Find a player" ──

  @Get("queue")
  @UseGuards(SessionGuard)
  queueStatus(@Caller() me: string) {
    return this.ctx.matchQueue.status(me);
  }

  @Post("queue")
  @UseGuards(SessionGuard)
  async joinQueue(@Caller() me: string, @Req() req: Request) {
    const { profiles, rankings, accounts, matchQueue } = this.ctx;
    const b = bodyOf(req);
    const format = num(b.format), length = num(b.length), race = num(b.race);
    if (![0, 1].includes(format) || ![0, 1, 2].includes(length) || ![0, 1, 2, 3].includes(race)) return reply(400, { error: "unknown format, length or race" });
    if (!offeredLengths.includes(length as Length)) return reply(400, { error: "matches last 3 or 5 minutes for now" });
    const locked = raceLocked(profiles.get(me).level, race);
    if (locked) return reply(409, { error: locked });
    if (this.ctx.games.busy(me)) return reply(409, { error: "you are playing a match already: finish it first" });
    // Giving up a ranked match closes "Find a player" for a while.
    const wait = this.ctx.games.queueWait(me);
    if (wait > 0) return reply(409, { error: `you left a ranked match: Find a player opens again in ${Math.ceil(wait / 60)} min` });
    // Ranked players meet ranked players first: signed in, and at the ranked level.
    const id = await this.ctx.chainIdOf(me).catch(() => null);
    const card = id === null ? null : await rankings.card(id).catch(() => null);
    const ranked = (!!card?.ranked || accounts.pendingOf(me) !== null) && profiles.get(me).level >= rankedLevel;
    return matchQueue.join(me, format as Format, length as Length, race as Race, ranked);
  }

  @Post("queue/leave")
  @UseGuards(SessionGuard)
  leaveQueue(@Caller() me: string) {
    this.ctx.matchQueue.leave(me);
    return { status: "none" };
  }

  // ── Reading matches ──

  @Get("matches/open")
  open() {
    return this.ctx.games.openMatches();
  }

  @Get("matches/:id/journal")
  journal(@Param("id") id: string) {
    const out = this.ctx.games.journal(idOf(id));
    return out ?? reply(409, { error: "the journal is published once the match is settled" });
  }

  @Get("matches/:id")
  view(@Param("id") id: string) {
    return this.ctx.games.view(idOf(id));
  }

  @Get("players/:id/matches")
  playerMatches(@Param("id") id: string) {
    return this.ctx.games.playerMatches(idOf(id));
  }

  @Get("players/of/:address")
  playerOf(@Param("address") address: string) {
    if (!/^g1[0-9a-z]{38}$/.test(address)) throw new HttpError(404, "not found");
    return { playerId: this.ctx.games.playerOf(address)?.id ?? null };
  }

  @Get("stats/clicks")
  clicks(@Query("match") match?: string) {
    const id = Number(match);
    if (!(id > 0)) return reply(400, { error: "invalid match id" });
    return { matchId: id, clicks: this.ctx.clickStats.forMatch(id) };
  }

  // ── Playing ──

  @Post("matches")
  @UseGuards(SessionGuard)
  create(@Caller() me: string, @Req() req: Request) {
    const b = bodyOf(req);
    return { id: this.ctx.games.create(me, num(b.format) as Format, num(b.length) as Length, num(b.race) as Race) };
  }

  @Post("matches/:id/join")
  @UseGuards(SessionGuard)
  async join(@Caller() me: string, @Param("id") id: string, @Req() req: Request) {
    const b = bodyOf(req);
    // A match only for friends lets in the players invited, by their number on chain.
    const invite = this.ctx.games.match(idOf(id)).invite;
    const chainId = invite ? ((await this.ctx.chainIdKept(me).catch(() => null)) ?? undefined) : undefined;
    this.ctx.games.join(idOf(id), me, num(b.race) as Race, b.team === undefined ? -1 : num(b.team), chainId);
    return {};
  }

  @Post("matches/:id/race")
  @UseGuards(SessionGuard)
  race(@Caller() me: string, @Param("id") id: string, @Req() req: Request) {
    this.ctx.games.changeRace(idOf(id), me, num(bodyOf(req).race) as Race);
    return {};
  }

  @Post("matches/:id/leave")
  @UseGuards(SessionGuard)
  leave(@Caller() me: string, @Param("id") id: string) {
    this.ctx.games.leave(idOf(id), me);
    return {};
  }

  /** Moves sent together apply all or none. */
  @Post("matches/:id/moves")
  @UseGuards(SessionGuard)
  moves(@Caller() me: string, @Param("id") id: string, @Req() req: Request) {
    return { results: this.ctx.games.play(idOf(id), me, bodyOf(req).moves as Move[]) };
  }

  @Post("bots/fill")
  @UseGuards(SessionGuard)
  async fill(@Req() req: Request) {
    const { limits, config, pool } = this.ctx;
    const b = bodyOf(req);
    const id = num(b.matchId);
    if (!(id > 0)) return reply(400, { error: "invalid match id" });
    if (!limits.fills.take(ipOf(req, config.trustProxy))) return reply(429, { error: "too many bot requests from this network" });
    const level = b.level === undefined ? BotLevel.Normal : num(b.level);
    if (level !== BotLevel.Easy && level !== BotLevel.Normal && level !== BotLevel.Hard) return reply(400, { error: "unknown bot level" });
    return { added: await pool.fill(id, level) };
  }

  @Post("stats/clicks")
  @UseGuards(SessionGuard)
  reportClicks(@Caller() me: string, @Req() req: Request) {
    const out = this.ctx.clickStats.record(me, bodyOf(req));
    return reply(out.status, out.body);
  }
}
