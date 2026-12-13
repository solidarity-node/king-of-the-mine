// The miner's card: who a player is on chain, their
// level and their look; the name check, and the save of a card on chain.

import { Body, Controller, Inject, Param, Query, UseGuards } from "@nestjs/common";
import { Caller, SessionGuard } from "../auth/session.guard.ts";
import { ClientIp } from "../http/clientIp.ts";
import { Flag, IdParam, WholeBody } from "../http/pipes.ts";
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

  /** Saves the session's name and avatar on chain; the server signs and pays the transaction. */
  @Post("card")
  saveCard(@Caller() me: string, @ClientIp() ip: string, @Body(WholeBody) body: Record<string, unknown>) {
    return this.cards.save(me, ip, {
      ...(typeof body.name === "string" ? { name: body.name } : {}),
      ...(typeof body.avatar === "number" ? { avatar: body.avatar } : {}),
    });
  }
}
