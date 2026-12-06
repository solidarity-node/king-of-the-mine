// The miner's card: who a player is on chain, their
// level and their look; the name check, and the GNOT a card's save costs.

import { ChainReader, messageOf, qevalValues } from "@kingofthemine/core";
import {
  Controller,
  ForbiddenException,
  HttpException,
  Inject,
  NotFoundException,
  Param,
  Query,
  ServiceUnavailableException,
  UseGuards,
} from "@nestjs/common";
import { EmailAccounts } from "../accounts/accounts.ts";
import { ChainIds } from "../accounts/chainIds.ts";
import { Caller, SessionGuard } from "../auth/session.guard.ts";
import { ServerKey } from "../chain/serverKey.ts";
import { Config } from "../config/config.ts";
import { ClientIp } from "../http/clientIp.ts";
import { TooManyRequestsException } from "../http/errors.ts";
import { RateLimit } from "../http/limits.ts";
import { Flag, IdParam } from "../http/pipes.ts";
import { Get, Post } from "../http/routes.ts";
import { Profiles } from "../players/progression.ts";
import { Rankings } from "../players/ranking.ts";
import { XpCarry } from "../players/xpCarry.ts";
import { Challenges } from "../progress/challenges.ts";
import { Shop } from "../shop/shop.ts";
import { TopUpRefused, TopUps, checkName, saveNeeds } from "./cards.ts";

@Controller()
@UseGuards(SessionGuard)
export class CardController {
  /** What costs the server GNOT here (a key bound, GNOT sent) happens a few times a day per network. */
  private readonly savesByNetwork: RateLimit;
  private readonly playersPath: string;

  constructor(
    @Inject(Config) config: Config,
    @Inject(Profiles) private readonly profiles: Profiles,
    @Inject(Rankings) private readonly rankings: Rankings,
    @Inject(TopUps) private readonly topUps: TopUps,
    @Inject(XpCarry) private readonly xpCarry: XpCarry,
    @Inject(EmailAccounts) private readonly accounts: EmailAccounts,
    @Inject(ChainIds) private readonly chainIds: ChainIds,
    @Inject(ChainReader) private readonly reader: ChainReader,
    @Inject(ServerKey) private readonly serverKey: ServerKey,
    @Inject(Challenges) private readonly challenges: Challenges,
    @Inject(Shop) private readonly shop: Shop,
  ) {
    this.savesByNetwork = new RateLimit(config.topUpsPerIpPerDay, 24 * 3600_000);
    this.playersPath = config.playersPath;
  }

  /** The session's own card. */
  @Get("card")
  myCard(@Caller() me: string, @Query("fresh", Flag) fresh: boolean) {
    return this.card(me, null, fresh);
  }

  /** Another player's card, by their number on chain. */
  @Get("cards/:id")
  playerCard(@Caller() me: string, @Param("id", IdParam) id: number, @Query("fresh", Flag) fresh: boolean) {
    return this.card(me, id, fresh);
  }

  @Get("names/check")
  async checkName(@Caller() me: string, @Query("name") name?: string) {
    const read = async (expression: string) => qevalValues(await this.reader.qeval(this.playersPath, expression));
    return checkName(read, name ?? "", await this.chainIds.of(me));
  }

  @Post("card/gas")
  async cardGas(@Caller() me: string, @ClientIp() ip: string) {
    if (!this.serverKey.connected) throw new ServiceUnavailableException("the chain cannot be reached right now");
    if (!this.savesByNetwork.take(ip))
      throw new TooManyRequestsException("many cards were saved from this network today; try again tomorrow");
    let spent = false;
    try {
      // The key of an email account is bound to its player before it signs the card.
      if (this.accounts.pendingOf(me)) {
        await this.accounts.ensureBound(me);
        spent = true;
        this.rankings.forget();
      }
      const id = await this.reader.playerIdOf(me);
      const card = id === null ? null : await this.rankings.card(id);
      if (id === null || !card?.ranked) throw new ForbiddenException("sign in to choose a name and an avatar");
      // The chain gets the experience gained off chain first: SetAvatar checks the level there.
      await this.xpCarry.carry(me);
      this.rankings.forgetCard(id);
      const out = await this.topUps.topUp(me, saveNeeds(card));
      if (out.sent > 0) spent = true;
      return out;
    } catch (err) {
      if (err instanceof TopUpRefused) throw new TooManyRequestsException(err.message);
      throw err;
    } finally {
      // A save that cost the server nothing does not count.
      if (!spent) this.savesByNetwork.giveBack(ip);
    }
  }

  /** A player's frame, title and medals, with the card's background from the shop. */
  private look(address: string) {
    const background = this.shop.decorations(address).card;
    return { ...this.challenges.look(address), ...(background ? { background } : {}) };
  }

  private async card(me: string, of: number | null, fresh: boolean) {
    const mine = of === null;
    try {
      const id = mine ? await this.chainIds.of(me) : of;
      if (id === null) {
        // A new email account has no player on chain until its first action: an empty card it can fill.
        if (this.accounts.pendingOf(me))
          return { card: { ...(await this.rankings.card(0)), ranked: true }, look: this.look(me) };
        return { card: null, look: this.look(me) }; // a guest the chain has not seen yet
      }
      if (mine) this.challenges.learn(id, me);
      if (fresh) this.rankings.forgetCard(id);
      let card = await this.rankings.card(id);
      // An email account is ranked once its key is bound, at its first action on chain.
      if (mine && this.accounts.pendingOf(me)) card = { ...card, ranked: true };
      // The chain gets the experience of the unranked matches later: a player sees on their card the level the server counted.
      const counted = mine ? this.profiles.get(me) : null;
      if (counted && counted.xp > card.xp) card = { ...card, ...counted };
      if (!mine && card.since === 0) throw new NotFoundException("no such player");
      const owner = mine ? me : this.challenges.addressOf(id);
      return { card, look: owner ? this.look(owner) : null };
    } catch (err) {
      if (err instanceof HttpException) throw err;
      console.warn("card:", messageOf(err));
      throw new ServiceUnavailableException("the card cannot be read right now; try again in a moment");
    }
  }
}
