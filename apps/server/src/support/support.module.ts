// Support tickets: kept in the database,
// and sent by email to SUPPORT_EMAIL when an email service is set up.

import type { KeyValueStorage } from "@kingofthemine/core";
import { Module } from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module.ts";
import { Config } from "../config/config.ts";
import { STORE } from "../db/db.module.ts";
import { GamesModule } from "../game/games.module.ts";
import { Games } from "../game/games.ts";
import { sendEmail } from "../mail.ts";
import { ShopModule } from "../shop/shop.module.ts";
import { SupportController } from "./support.controller.ts";
import { Support } from "./support.ts";

@Module({
  imports: [GamesModule, AccountsModule, ShopModule],
  controllers: [SupportController],
  providers: [
    {
      provide: Support,
      inject: [STORE, Games, Config],
      useFactory: (store: KeyValueStorage, games: Games, config: Config) =>
        new Support({
          store,
          clock: () => games.clock(),
          send: async (email) => {
            const { mail, supportEmail } = config;
            if (!mail || !supportEmail) {
              console.log(
                `support: ${email.subject}, kept in the database (no SUPPORT_EMAIL or email service to send it)`,
              );
              return;
            }
            await sendEmail(mail, config.mailFrom, { ...email, to: supportEmail });
          },
        }),
    },
  ],
})
export class SupportModule {}
