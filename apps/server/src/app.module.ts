// The King of the Mine server, one NestJS
// module per part:
//
//   ConfigModule    the settings, from the environment           config/
//   DbModule        Postgres                                     db/
//   ChainModule     the chain's reader and the server's key      chain/
//   AuthModule      sessions, and the guard of every route       auth/
//   GamesModule     the referee: every match, by the rules       game/
//   BotsModule      the bots                                     bots/
//   AccountsModule  sign-in by email, a player's keys and home   accounts/
//   PlayersModule   experience and level, the rankings           players/
//   ProgressModule  challenges, nuggets, looks, the story        progress/
//   ShopModule      the shop                                     shop/
//   CardsModule     the miner's card                             cards/
//   FriendsModule   friends, and who is in the app               friends/
//   MatchesModule   Find a player, moves, results on chain       matches/
//   SupportModule   tickets to the team                          support/
//
// The first four are global: every module gets them without importing them.
// The first three are what the server runs on; AppModule.on() takes others,
// for the tests. Every dependency is given with @Inject(token), never found
// by its type: tsx and Vitest compile with esbuild, which does not write the
// type metadata NestJS would need for that.

import { type DynamicModule, type MiddlewareConsumer, Module, type NestModule, type Type } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { AccountsModule } from "./accounts/accounts.module.ts";
import { AppController } from "./app.controller.ts";
import { AuthModule } from "./auth/auth.module.ts";
import { BotsModule } from "./bots/bots.module.ts";
import { CardsModule } from "./cards/cards.module.ts";
import { ChainModule } from "./chain/chain.module.ts";
import { ConfigModule } from "./config/config.module.ts";
import { DbModule } from "./db/db.module.ts";
import { FriendsModule } from "./friends/friends.module.ts";
import { GamesModule } from "./game/games.module.ts";
import { ClientIpMiddleware } from "./http/clientIp.ts";
import { ErrorFilter } from "./http/errors.ts";
import { MatchesModule } from "./matches/matches.module.ts";
import { PlayersModule } from "./players/players.module.ts";
import { ProgressModule } from "./progress/progress.module.ts";
import { ShopModule } from "./shop/shop.module.ts";
import { SupportModule } from "./support/support.module.ts";

/** The settings, Postgres and the chain of the environment. */
const infrastructure: Array<Type | DynamicModule> = [ConfigModule, DbModule, ChainModule];

@Module({})
export class AppModule implements NestModule {
  /**
   * The server on `base`: global modules that give Config, the stores
   * (STORE, GAME_STORE) and the chain (ChainReader, ServerKey). main.ts runs
   * it on the environment's; the tests give their own.
   */
  static on(base: Array<Type | DynamicModule> = infrastructure): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ...base,
        AuthModule,
        GamesModule,
        BotsModule,
        AccountsModule,
        PlayersModule,
        ProgressModule,
        ShopModule,
        CardsModule,
        FriendsModule,
        MatchesModule,
        SupportModule,
      ],
      controllers: [AppController],
      providers: [{ provide: APP_FILTER, useClass: ErrorFilter }],
    };
  }

  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(ClientIpMiddleware).forRoutes("*");
  }
}
