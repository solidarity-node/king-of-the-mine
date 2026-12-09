// Who a player is: sessions are opened here, email
// accounts sign in here, and every key of a player shares one home, under
// which their progress is kept.

import { ChainReader, type KeyValueStorage } from "@kingofthemine/core";
import { Inject, Module, type OnModuleInit } from "@nestjs/common";
import { ServerKey } from "../chain/serverKey.ts";
import { Config } from "../config/config.ts";
import { STORE } from "../db/db.module.ts";
import { GamesModule } from "../game/games.module.ts";
import { Games } from "../game/games.ts";
import { EmailAccounts, mailer } from "./accounts.ts";
import { GnoAccountsChain } from "./gnoAccountsChain.ts";
import { ChainIds } from "./chainIds.ts";
import { Homes } from "./homes.ts";
import { SessionController } from "./session.controller.ts";

@Module({
  imports: [GamesModule],
  controllers: [SessionController],
  providers: [
    {
      provide: GnoAccountsChain,
      inject: [ChainReader, ServerKey, Config],
      useFactory: (reader: ChainReader, serverKey: ServerKey, config: Config) =>
        new GnoAccountsChain(reader, serverKey, config),
    },
    {
      provide: EmailAccounts,
      inject: [STORE, GnoAccountsChain, Config],
      useFactory: (store: KeyValueStorage, chain: GnoAccountsChain, config: Config) =>
        new EmailAccounts({
          store,
          chain,
          appUrl: config.appUrl,
          send: mailer({ keys: config.mail, from: config.mailFrom, appUrl: config.appUrl }),
        }),
    },
    {
      provide: ChainIds,
      inject: [ChainReader, EmailAccounts, Config],
      useFactory: (reader: ChainReader, accounts: EmailAccounts, config: Config) =>
        new ChainIds(reader, accounts, config),
    },
    {
      provide: Homes,
      inject: [STORE, ChainIds, EmailAccounts],
      useFactory: (store: KeyValueStorage, chainIds: ChainIds, accounts: EmailAccounts) =>
        new Homes({
          store,
          chainIdOf: (address) => chainIds.of(address),
          accountHome: (address) => accounts.pendingOf(address)?.home ?? "",
        }),
    },
  ],
  exports: [GnoAccountsChain, EmailAccounts, ChainIds, Homes],
})
export class AccountsModule implements OnModuleInit {
  constructor(
    @Inject(Games) private readonly games: Games,
    @Inject(Homes) private readonly homes: Homes,
  ) {}

  onModuleInit(): void {
    // One match at a time per player, on all their keys.
    this.games.homeOf = (address) => this.homes.of(address);
  }
}
