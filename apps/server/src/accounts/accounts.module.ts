// Who a player is: sessions are opened here, email
// and wallet accounts sign in here, and every key of a player shares one
// home, under which their progress is kept.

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
import { WalletAccounts } from "./wallets.ts";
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
      provide: WalletAccounts,
      inject: [STORE, GnoAccountsChain, Config],
      useFactory: (store: KeyValueStorage, chain: GnoAccountsChain, config: Config) =>
        new WalletAccounts({ store, chain, appUrl: config.appUrl, dev: config.dev }),
    },
    {
      provide: ChainIds,
      inject: [ChainReader, EmailAccounts, WalletAccounts, Config],
      useFactory: (reader: ChainReader, accounts: EmailAccounts, wallets: WalletAccounts, config: Config) =>
        new ChainIds(reader, accounts, wallets, config),
    },
    {
      provide: Homes,
      inject: [STORE, ChainIds, EmailAccounts, WalletAccounts],
      useFactory: (store: KeyValueStorage, chainIds: ChainIds, accounts: EmailAccounts, wallets: WalletAccounts) =>
        new Homes({
          store,
          chainIdOf: (address) => chainIds.of(address),
          accountHome: (address) => accounts.pendingOf(address)?.home || wallets.homeOf(address),
        }),
    },
  ],
  exports: [GnoAccountsChain, EmailAccounts, WalletAccounts, ChainIds, Homes],
})
export class AccountsModule implements OnModuleInit {
  constructor(
    @Inject(Games) private readonly games: Games,
    @Inject(Homes) private readonly homes: Homes,
    @Inject(WalletAccounts) private readonly wallets: WalletAccounts,
  ) {}

  onModuleInit(): void {
    // One match at a time per player, on all their keys.
    this.games.homeOf = (address) => this.homes.of(address);
    // A key of a wallet is its wallet on chain.
    this.games.chainAddressOf = (address) => this.wallets.chainAddressOf(address);
  }
}
