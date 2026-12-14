// The shop: premium items on chain, bought with
// diamonds; the rest, bought with nuggets, and what each player wears, here.

import { ChainReader, type KeyValueStorage, messageOf, readString } from "@kingofthemine/core";
import { Inject, Module, type OnModuleInit } from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module.ts";
import { EmailAccounts } from "../accounts/accounts.ts";
import { Homes } from "../accounts/homes.ts";
import { WalletAccounts } from "../accounts/wallets.ts";
import { ensureCatalogue } from "../chain/setup.ts";
import { ServerKey } from "../chain/serverKey.ts";
import { Config } from "../config/config.ts";
import { STORE } from "../db/db.module.ts";
import { GamesModule } from "../game/games.module.ts";
import { Games } from "../game/games.ts";
import { Challenges } from "../progress/challenges.ts";
import { ProgressModule } from "../progress/progress.module.ts";
import { parseJson } from "../shape.ts";
import { isChainCatalog, Shop, type ShopChain } from "./shop.ts";
import { ShopController } from "./shop.controller.ts";

/** A grant of the shop: GrantDiamonds after a demo payment, or BuyFor; 5.8 to 7.6 M gas used, about twice asked. */
const grantGas = 15_000_000;

@Module({
  imports: [GamesModule, AccountsModule, ProgressModule],
  controllers: [ShopController],
  providers: [
    {
      provide: Shop,
      inject: [STORE, Challenges, ServerKey, ChainReader, EmailAccounts, WalletAccounts, Homes, Games, Config],
      useFactory: (
        store: KeyValueStorage,
        challenges: Challenges,
        serverKey: ServerKey,
        reader: ChainReader,
        accounts: EmailAccounts,
        wallets: WalletAccounts,
        homes: Homes,
        games: Games,
        config: Config,
      ) => {
        const chain: ShopChain = {
          // The key of an email account not bound yet reads what its account's player owns;
          // a key of a wallet signed in off chain buys and reads under its wallet.
          catalog: async (address) => {
            const at = accounts.pendingOf(address)?.chainAddress || wallets.chainAddressOf(address);
            return parseJson(
              await readString(reader, config.shopPath, `CatalogJSON("${at}")`),
              isChainCatalog,
              "CatalogJSON",
            );
          },
          grantDiamonds: async (address, pack, payment) =>
            void (await serverKey.call(
              "Grant diamonds",
              config.shopPath,
              [{ func: "GrantDiamonds", args: [wallets.chainAddressOf(address), pack, String(payment)] }],
              grantGas,
            )),
          buyFor: async (address, item) =>
            void (await serverKey.call(
              "Buy a shop item",
              config.shopPath,
              [{ func: "BuyFor", args: [wallets.chainAddressOf(address), item] }],
              grantGas,
            )),
        };
        return new Shop({
          store,
          challenges,
          chain: () => (serverKey.connected ? chain : null),
          shopPath: config.shopPath,
          demo: config.shopDemo,
          clock: () => games.clock(),
          home: (address) => homes.of(address),
        });
      },
    },
  ],
  exports: [Shop],
})
export class ShopModule implements OnModuleInit {
  constructor(
    @Inject(Games) private readonly games: Games,
    @Inject(Shop) private readonly shop: Shop,
    @Inject(ServerKey) private readonly serverKey: ServerKey,
  ) {}

  onModuleInit(): void {
    // A player brings into a match the skins and decorations they wear and the emotes they own.
    this.games.seatExtras = (address) => this.shop.seatExtras(address);
    // On gnodev the server key writes the shop's catalogue on chain.
    this.serverKey.whenConnected((admin) =>
      ensureCatalogue(admin).catch((err) => console.warn(`shop: ${messageOf(err)}`)),
    );
  }
}
