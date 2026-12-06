// The miner's card: who a player is on chain, their
// level and their look; the name check, and the GNOT a card's save costs.

import { Controller, Inject, Param, Query, UseGuards } from "@nestjs/common";
import { Caller, SessionGuard } from "../auth/session.guard.ts";
import { ClientIp } from "../http/clientIp.ts";
import { Flag, IdParam } from "../http/pipes.ts";
import { Get, Post } from "../http/routes.ts";
import { Cards } from "./cards.ts";

@Controller()
@UseGuards(SessionGuard)
export class CardsController {
  constructor(@Inject(Cards) private readonly cards: Cards) {}

  /** The session's own card. */
  @Get("card")
  myCard(@Caller() me: string, @Query("fresh", Flag) fresh: boolean) {
    return this.cards.card(me, null, fresh);
  }

  /** Another player's card, by their number on chain. */
  @Get("cards/:id")
  playerCard(@Caller() me: string, @Param("id", IdParam) id: number, @Query("fresh", Flag) fresh: boolean) {
    return this.cards.card(me, id, fresh);
  }

  @Get("names/check")
  checkName(@Caller() me: string, @Query("name") name?: string) {
    return this.cards.checkName(me, name ?? "");
  }

  @Post("card/gas")
  cardGas(@Caller() me: string, @ClientIp() ip: string) {
    return this.cards.readySave(me, ip);
  }
}
