// The shop and the ad break between matches.

import type { AdsView } from "@kingofthemine/core";
import { Body, Controller, Inject, UseGuards } from "@nestjs/common";
import { EmailAccounts } from "../accounts/accounts.ts";
import { Caller, SessionGuard } from "../auth/session.guard.ts";
import { Config } from "../config/config.ts";
import { ClientIp } from "../http/clientIp.ts";
import { TooManyRequestsException } from "../http/errors.ts";
import { RateLimit } from "../http/limits.ts";
import { Text } from "../http/pipes.ts";
import { Get, Post } from "../http/routes.ts";
import { adEvery, Shop } from "./shop.ts";

@Controller()
@UseGuards(SessionGuard)
export class ShopController {
  private readonly demoBuys: RateLimit;

  constructor(
    @Inject(Config) private readonly config: Config,
    @Inject(Shop) private readonly shop: Shop,
    @Inject(EmailAccounts) private readonly accounts: EmailAccounts,
  ) {
    this.demoBuys = new RateLimit(config.demoBuysPerIpPerHour, 3600_000);
  }

  @Get("shop")
  view(@Caller() me: string) {
    return this.shop.view(me);
  }

  /** Which ads play, whether the player owns No ads, and how often a break comes. */
  @Get("ads")
  async ads(@Caller() me: string): Promise<AdsView> {
    const mode = this.config.ads;
    return { mode, noAds: mode !== "off" && (await this.shop.noAds(me)), every: adEvery };
  }

  /** The demo payment page, for a pack of diamonds: free during the test. */
  @Post("shop/demo")
  async demoBuy(@Caller() me: string, @ClientIp() ip: string, @Body("pack", Text) pack: string) {
    if (!this.demoBuys.take(ip)) {
      throw new TooManyRequestsException("too many demo purchases from this network; try again in an hour");
    }
    // Diamonds are kept under the player: the key of an email account is bound first.
    await this.accounts.ensureBound(me);
    return this.shop.demoBuy(me, pack);
  }

  /** A premium item, bought with the player's diamonds: the server buys it for them on chain. */
  @Post("shop/diamonds")
  async buyWithDiamonds(@Caller() me: string, @Body("item", Text) item: string) {
    await this.accounts.ensureBound(me);
    return this.shop.buyWithDiamonds(me, item);
  }

  @Post("shop/nuggets")
  buyWithNuggets(@Caller() me: string, @Body("item", Text) item: string) {
    return this.shop.buyWithNuggets(me, item);
  }

  /** Reads the shop again after a purchase made with a wallet. */
  @Post("shop/refresh")
  refresh(@Caller() me: string) {
    return this.shop.view(me);
  }

  @Post("shop/wear")
  wear(@Caller() me: string, @Body("category", Text) category: string, @Body("item", Text) item: string) {
    return this.shop.wear(me, category, item);
  }
}
