// The support page: what a ticket may name, and the
// tickets a player sends to the team.

import type { SupportView, TicketSent } from "@kingofthemine/core";
import { Body, Controller, Inject, UseGuards } from "@nestjs/common";
import { EmailAccounts } from "../accounts/accounts.ts";
import { ChainIds } from "../accounts/chainIds.ts";
import { Homes } from "../accounts/homes.ts";
import { Caller, SessionGuard } from "../auth/session.guard.ts";
import { Config } from "../config/config.ts";
import { Games } from "../game/games.ts";
import { ClientIp } from "../http/clientIp.ts";
import { TooManyRequestsException } from "../http/errors.ts";
import { RateLimit } from "../http/limits.ts";
import { WholeBody } from "../http/pipes.ts";
import { Get, Post } from "../http/routes.ts";
import { Shop } from "../shop/shop.ts";
import { type Sender, Support } from "./support.ts";

/** The demo payments a ticket may name. */
const purchasesListed = 10;

@Controller()
@UseGuards(SessionGuard)
export class SupportController {
  private readonly perPlayer: RateLimit;
  private readonly perNetwork: RateLimit;

  constructor(
    @Inject(Config) config: Config,
    @Inject(Support) private readonly support: Support,
    @Inject(Homes) private readonly homes: Homes,
    @Inject(ChainIds) private readonly chainIds: ChainIds,
    @Inject(EmailAccounts) private readonly accounts: EmailAccounts,
    @Inject(Games) private readonly games: Games,
    @Inject(Shop) private readonly shop: Shop,
  ) {
    this.perPlayer = new RateLimit(config.ticketsPerPlayerPerHour, 3600_000);
    this.perNetwork = new RateLimit(config.ticketsPerIpPerHour, 3600_000);
  }

  @Get("support")
  async view(@Caller() me: string): Promise<SupportView> {
    return this.support.view(await this.sender(me));
  }

  /** Sends a ticket: `topic` and `message`, and what it names (`matchId`, `payment`) or where to answer (`email`). */
  @Post("support")
  async send(
    @Caller() me: string,
    @ClientIp() ip: string,
    @Body(WholeBody) body: Record<string, unknown>,
  ): Promise<TicketSent> {
    const sender = await this.sender(me);
    if (!this.perPlayer.take(sender.home)) {
      throw new TooManyRequestsException("you sent many tickets this hour: the team reads them all, try again later");
    }
    if (!this.perNetwork.take(ip)) {
      this.perPlayer.giveBack(sender.home);
      throw new TooManyRequestsException("too many tickets from this network; try again in an hour");
    }
    try {
      return this.support.submit(sender, body);
    } catch (err) {
      // A ticket refused (a message too short, say) costs nothing.
      this.perPlayer.giveBack(sender.home);
      this.perNetwork.giveBack(ip);
      throw err;
    }
  }

  /** Who sends: their key, home and player on chain (null when the chain cannot say), their email, matches and payments. */
  private async sender(me: string): Promise<Sender> {
    const playerId = await this.chainIds.kept(me).catch(() => null);
    const player = this.games.playerOf(me);
    return {
      address: me,
      home: this.homes.of(me),
      playerId,
      accountEmail: this.accounts.emailOf(me, playerId),
      matches: player ? this.games.playerMatches(player.id) : [],
      purchases: this.shop.payments(me, purchasesListed),
    };
  }
}
