// The miner's card: it shows the player's level
// (PlayersModule), their look (ProgressModule and ShopModule), and a
// signed-in player saves their name and avatar on chain with GNOT the
// server sends their key.

import { Module } from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module.ts";
import { ServerKey } from "../chain/serverKey.ts";
import { Config } from "../config/config.ts";
import { PlayersModule } from "../players/players.module.ts";
import { ProgressModule } from "../progress/progress.module.ts";
import { ShopModule } from "../shop/shop.module.ts";
import { CardController } from "./card.controller.ts";
import { TopUps } from "./cards.ts";

@Module({
  imports: [AccountsModule, PlayersModule, ProgressModule, ShopModule],
  controllers: [CardController],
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
  ],
})
export class CardsModule {}
