// The miner's card: it shows the player's level
// (PlayersModule), their look (ProgressModule and ShopModule), and the
// server saves a signed-in player's name and avatar on chain, in a
// transaction its key signs and pays.

import { ChainReader, qevalValues } from "@kingofthemine/core";
import { Module } from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module.ts";
import { EmailAccounts } from "../accounts/accounts.ts";
import { ChainIds } from "../accounts/chainIds.ts";
import { WalletAccounts } from "../accounts/wallets.ts";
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
import { Cards } from "./cards.ts";

/** The most gas a card's save asks: a first name or a new one, and an avatar, ~20 M used in all. */
const cardGas = 50_000_000;

@Module({
  imports: [AccountsModule, PlayersModule, ProgressModule, ShopModule],
  controllers: [CardsController],
  providers: [
    {
      provide: Cards,
      inject: [
        ChainIds,
        Rankings,
        EmailAccounts,
        WalletAccounts,
        Profiles,
        Challenges,
        Shop,
        XpCarry,
        ServerKey,
        ChainReader,
        Config,
      ],
      useFactory: (
        chainIds: ChainIds,
        rankings: Rankings,
        accounts: EmailAccounts,
        wallets: WalletAccounts,
        profiles: Profiles,
        challenges: Challenges,
        shop: Shop,
        xpCarry: XpCarry,
        serverKey: ServerKey,
        reader: ChainReader,
        config: Config,
      ) =>
        new Cards({
          chainIds,
          rankings,
          accounts,
          wallets,
          profiles,
          challenges,
          shop,
          xpCarry,
          serverKey,
          savesByNetwork: new RateLimit(config.cardSavesPerIpPerDay, 24 * 3600_000),
          playerIdOnChain: (address) => reader.playerIdOf(address),
          readPlayers: async (expression) => qevalValues(await reader.qeval(config.playersPath, expression)),
          send: (calls) => serverKey.call("Save a card", config.gamePath, calls, cardGas),
          gamePath: config.gamePath,
          shopPath: config.shopPath,
        }),
    },
  ],
})
export class CardsModule {}
