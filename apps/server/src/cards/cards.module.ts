// The miner's card: it shows the player's level
// (PlayersModule), their look (ProgressModule and ShopModule), and a
// signed-in player saves their name and avatar on chain with GNOT the
// server sends their key.

import { ChainReader, qevalValues } from "@kingofthemine/core";
import { Module } from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module.ts";
import { EmailAccounts } from "../accounts/accounts.ts";
import { ChainIds } from "../accounts/chainIds.ts";
import { ServerKey } from "../chain/serverKey.ts";
import { Config } from "../config/config.ts";
import { RateLimit } from "../http/limits.ts";
import { PlayersModule } from "../players/players.module.ts";
import { Profiles } from "../players/profiles.ts";
import { Rankings } from "../players/ranking.ts";
import { XpCarry } from "../players/xpCarry.ts";
import { Challenges } from "../progress/challenges.ts";
import { ProgressModule } from "../progress/progress.module.ts";
import { ShopModule } from "../shop/shop.module.ts";
import { Shop } from "../shop/shop.ts";
import { CardsController } from "./cards.controller.ts";
import { Cards, TopUps } from "./cards.ts";

@Module({
  imports: [AccountsModule, PlayersModule, ProgressModule, ShopModule],
  controllers: [CardsController],
  providers: [
    {
      // At most 3 sends a day per key, and TOPUP_UGNOT_PER_DAY in all.
      provide: TopUps,
      inject: [ServerKey, Config],
      useFactory: (serverKey: ServerKey, config: Config) =>
        new TopUps(
          {
            balance: (address) => serverKey.balance(address),
            send: (address, ugnot) => serverKey.transfer(address, ugnot),
          },
          3,
          config.topUpBudgetPerDay,
        ),
    },
    {
      provide: Cards,
      inject: [
        ChainIds,
        Rankings,
        EmailAccounts,
        Profiles,
        Challenges,
        Shop,
        XpCarry,
        TopUps,
        ServerKey,
        ChainReader,
        Config,
      ],
      useFactory: (
        chainIds: ChainIds,
        rankings: Rankings,
        accounts: EmailAccounts,
        profiles: Profiles,
        challenges: Challenges,
        shop: Shop,
        xpCarry: XpCarry,
        topUps: TopUps,
        serverKey: ServerKey,
        reader: ChainReader,
        config: Config,
      ) =>
        new Cards({
          chainIds,
          rankings,
          accounts,
          profiles,
          challenges,
          shop,
          xpCarry,
          topUps,
          serverKey,
          savesByNetwork: new RateLimit(config.topUpsPerIpPerDay, 24 * 3600_000),
          playerIdOnChain: (address) => reader.playerIdOf(address),
          readPlayers: async (expression) => qevalValues(await reader.qeval(config.playersPath, expression)),
        }),
    },
  ],
})
export class CardsModule {}
