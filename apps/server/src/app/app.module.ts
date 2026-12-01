// The NestJS application: the controllers of the
// HTTP routes, the server's context they share, and the error filter.

import { type DynamicModule, Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import type { Context } from "./context.ts";
import { FriendsController } from "./controllers/friends.controller.ts";
import { MatchesController } from "./controllers/matches.controller.ts";
import { PlayerController } from "./controllers/player.controller.ts";
import { ProgressController } from "./controllers/progress.controller.ts";
import { SessionController } from "./controllers/session.controller.ts";
import { ShopController } from "./controllers/shop.controller.ts";
import { CTX, ErrorFilter, SessionGuard } from "./http.ts";

@Module({})
export class AppModule {
  static with(ctx: Context): DynamicModule {
    return {
      module: AppModule,
      controllers: [SessionController, PlayerController, ProgressController, ShopController, MatchesController, FriendsController],
      providers: [{ provide: CTX, useValue: ctx }, SessionGuard, { provide: APP_FILTER, useClass: ErrorFilter }],
    };
  }
}
