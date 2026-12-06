// Friends: kept here, by number on chain; who is
// in the app, noted at each request of a session (PresenceInterceptor).

import type { KeyValueStorage } from "@kingofthemine/core";
import { Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { AccountsModule } from "../accounts/accounts.module.ts";
import { STORE } from "../db/db.module.ts";
import { GamesModule } from "../game/games.module.ts";
import { Games } from "../game/games.ts";
import { PlayersModule } from "../players/players.module.ts";
import { FriendsController } from "./friends.controller.ts";
import { Friends, Presence } from "./friends.ts";
import { PresenceInterceptor } from "./presence.interceptor.ts";

@Module({
  imports: [GamesModule, AccountsModule, PlayersModule],
  controllers: [FriendsController],
  providers: [
    {
      provide: Friends,
      inject: [STORE, Games],
      useFactory: (store: KeyValueStorage, games: Games) => new Friends(store, () => games.clock()),
    },
    { provide: Presence, inject: [Games], useFactory: (games: Games) => new Presence(() => games.clock()) },
    { provide: APP_INTERCEPTOR, useClass: PresenceInterceptor },
  ],
})
export class FriendsModule {}
