// A player: their experience and level, counted here
// under their home, and the rankings, read on chain.

import { ChainReader, type KeyValueStorage, readString } from "@kingofthemine/core";
import { Inject, Module, type OnModuleInit } from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module.ts";
import { AccountsChain } from "../accounts/accountsChain.ts";
import { Homes } from "../accounts/homes.ts";
import { ServerKey } from "../chain/serverKey.ts";
import { Config } from "../config/config.ts";
import { STORE } from "../db/db.module.ts";
import { GamesModule } from "../game/games.module.ts";
import { Games } from "../game/games.ts";
import { PlayerController } from "./player.controller.ts";
import { Profiles } from "./progression.ts";
import { Rankings } from "./ranking.ts";
import { XpCarry } from "./xpCarry.ts";

@Module({
  imports: [GamesModule, AccountsModule],
  controllers: [PlayerController],
  providers: [
    {
      provide: Profiles,
      inject: [STORE, Homes],
      useFactory: (store: KeyValueStorage, homes: Homes) => new Profiles(store, (address) => homes.of(address)),
    },
    {
      // The server keeps each answer of the chain a few seconds.
      provide: Rankings,
      inject: [ChainReader, Config],
      useFactory: (reader: ChainReader, config: Config) =>
        new Rankings((expression) => readString(reader, config.gamePath, expression)),
    },
    {
      provide: XpCarry,
      inject: [ChainReader, Profiles, Games, ServerKey, Config],
      useFactory: (reader: ChainReader, profiles: Profiles, games: Games, serverKey: ServerKey, config: Config) =>
        new XpCarry(reader, profiles, games, serverKey, config),
    },
  ],
  exports: [Profiles, Rankings, XpCarry],
})
export class PlayersModule implements OnModuleInit {
  constructor(
    @Inject(Games) private readonly games: Games,
    @Inject(Profiles) private readonly profiles: Profiles,
    @Inject(AccountsChain) private readonly accountsChain: AccountsChain,
    @Inject(XpCarry) private readonly xpCarry: XpCarry,
  ) {}

  onModuleInit(): void {
    // A player's level opens races and heroes.
    this.games.levelOf = (address) => this.profiles.get(address).level;
    // A key bound to its player on chain takes along the experience gained off chain.
    this.accountsChain.xpToCarry = (address, playerId) => this.xpCarry.owed(address, playerId);
  }
}
