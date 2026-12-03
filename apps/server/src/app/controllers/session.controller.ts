// Sessions and sign-in by email, the server's health,
// and the numbers of How to play, read from the rules.

import { Controller, Inject, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import type { HelpFacts } from "@clickerwars/core";
import { helpFacts } from "../../game/rules.ts";
import type { Context } from "../context.ts";
import { CTX, Caller, Get, Post, SessionGuard, bodyOf, ipOf, reply } from "../http.ts";

@Controller()
export class SessionController {
  constructor(@Inject(CTX) private readonly ctx: Context) {}

  @Get("health")
  health() {
    const { serverAddress, provider, pool, games } = this.ctx;
    return { ok: true, server: serverAddress, chain: provider !== null, bots: pool.size, botsBusy: pool.busy, toRecord: games.toRecord().length };
  }

  /** The numbers of the How to play cards, from the rules: open to anyone, like the rules themselves. */
  @Get("help")
  help(): HelpFacts {
    return helpFacts();
  }

  /** A device proves which address its key holds, once; its requests then carry the token. */
  @Post("session")
  async open(@Req() req: Request) {
    const out = await this.ctx.sessions.open(bodyOf(req));
    if ("error" in out) return reply(401, out);
    await this.ctx.homes.settle(out.address);
    return { token: out.token, playerId: this.ctx.games.player(out.address).id };
  }

  @Post("auth/email/start")
  @UseGuards(SessionGuard)
  async startEmail(@Req() req: Request, @Caller() me: string) {
    const { config, accounts, recentCount, limits } = this.ctx;
    if (!config.brevoKey && !config.dev) return reply(503, { error: "sign-in by email is not set up on this server yet" });
    const recent = recentCount(limits.signinsByIp, ipOf(req, config.trustProxy), 3600_000);
    if (recent.length >= config.signinsPerIpPerHour) return reply(429, { error: "too many sign-in emails from this network; try again later" });
    // Counted before the email goes, so that requests at the same time cannot all pass.
    recent.push(Date.now());
    const out = await accounts.start(me, bodyOf(req).email);
    if ("error" in out) return reply(out.status, { error: out.error });
    // Without an email service, in development, the app shows the link itself.
    return { sent: true, ...(config.dev && !config.brevoKey ? { devLink: out.link } : {}) };
  }

  @Post("auth/email/finish")
  @UseGuards(SessionGuard)
  async finishEmail(@Req() req: Request, @Caller() me: string) {
    // A key in a match keeps its account until the result is on chain: a loser cannot move it to another.
    if (this.ctx.games.inMatch(me)) return reply(409, { error: "finish your match first, then sign in" });
    const out = await this.ctx.accounts.finish(me, bodyOf(req).token);
    if ("error" in out) return reply(out.status, { error: out.error });
    await this.ctx.homes.settle(me);
    return { email: out.email };
  }
}
