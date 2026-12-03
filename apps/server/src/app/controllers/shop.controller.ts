// The shop and the ad break between matches.

import { Controller, Inject, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import type { AdsView } from "@clickerwars/core";
import type { Context } from "../context.ts";
import { CTX, Caller, Get, Post, SessionGuard, bodyOf, ipOf, reply } from "../http.ts";

@Controller()
@UseGuards(SessionGuard)
export class ShopController {
  constructor(@Inject(CTX) private readonly ctx: Context) {}

  @Get("shop")
  shop(@Caller() me: string) {
    return this.ctx.shop.view(me);
  }

  /** Which ads play, and whether the player owns No ads. */
  @Get("ads")
  async ads(@Caller() me: string): Promise<AdsView> {
    const mode = this.ctx.config.ads;
    return { mode, noAds: mode !== "off" && (await this.ctx.shop.noAds(me)) };
  }

  /** The demo payment page, for a pack of diamonds: free during the test. */
  @Post("shop/demo")
  async demoBuy(@Caller() me: string, @Req() req: Request) {
    const { config, recentCount, limits, accounts, shop } = this.ctx;
    const pack = String(bodyOf(req).pack ?? "");
    const recent = recentCount(limits.demoBuysByIp, ipOf(req, config.trustProxy), 3600_000);
    if (recent.length >= config.demoBuysPerIpPerHour) return reply(429, { error: "too many demo purchases from this network; try again in an hour" });
    recent.push(Date.now());
    // Diamonds are kept under the player: the key of an email account is bound first.
    await accounts.ensureBound(me);
    return shop.demoBuy(me, pack);
  }

  /** A premium item, bought with the player's diamonds: the server buys it for them on chain. */
  @Post("shop/diamonds")
  async buyWithDiamonds(@Caller() me: string, @Req() req: Request) {
    await this.ctx.accounts.ensureBound(me);
    return this.ctx.shop.buyWithDiamonds(me, String(bodyOf(req).item ?? ""));
  }

  @Post("shop/nuggets")
  buyWithNuggets(@Caller() me: string, @Req() req: Request) {
    return this.ctx.shop.buyWithNuggets(me, String(bodyOf(req).item ?? ""));
  }

  /** Reads the shop again after a purchase made with a wallet. */
  @Post("shop/refresh")
  refresh(@Caller() me: string) {
    return this.ctx.shop.view(me);
  }

  @Post("shop/wear")
  wear(@Caller() me: string, @Req() req: Request) {
    const b = bodyOf(req);
    return this.ctx.shop.wear(me, String(b.category ?? ""), String(b.item ?? ""));
  }
}
