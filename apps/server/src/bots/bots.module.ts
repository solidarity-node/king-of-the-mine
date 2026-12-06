// The bots: they fill the empty seats and play, a move
// every 1.5 seconds.

import type { KeyValueStorage } from "@kingofthemine/core";
import { Inject, Module, type OnApplicationBootstrap, type OnModuleDestroy } from "@nestjs/common";
import { Config } from "../config/config.ts";
import { STORE } from "../db/db.module.ts";
import { FileStorage } from "../db/fileStorage.ts";
import { GamesModule } from "../game/games.module.ts";
import { Games } from "../game/games.ts";
import { BotPool } from "./pool.ts";

@Module({
  imports: [GamesModule],
  providers: [
    {
      provide: BotPool,
      inject: [Games, STORE, Config],
      useFactory: (games: Games, store: KeyValueStorage, config: Config) => {
        // The bots' keys are secrets: in the data folder, never in the database; the rest of their data in Postgres.
        const keys = new FileStorage(`${config.dataDir}/bots.json`);
        const storeOf = (key: string) => (key === "bots.keys" ? keys : store);
        const botStore: KeyValueStorage = {
          get: (key) => storeOf(key).get(key),
          set: (key, value) => storeOf(key).set(key, value),
          remove: (key) => storeOf(key).remove(key),
        };
        return new BotPool(games, botStore, config.bots);
      },
    },
  ],
  exports: [BotPool],
})
export class BotsModule implements OnApplicationBootstrap, OnModuleDestroy {
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(@Inject(BotPool) private readonly pool: BotPool) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.pool.init();
    this.timer = setInterval(() => this.pool.tick(), 1500);
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
