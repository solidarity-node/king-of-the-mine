// Postgres, given to every module: the matches
// (GamesModule) and one key-value store for the rest.

import { Global, Inject, Module, type OnApplicationShutdown } from "@nestjs/common";
import { Config } from "../config/config.ts";
import { openStorage, type Storage } from "./open.ts";

/** The token of the open database (open.ts). */
export const STORAGE = "storage";
/** The token of the key-value store: sessions, accounts, homes, challenges, the story, the shop, profiles, bots, clicks. */
export const STORE = "store";

@Global()
@Module({
  providers: [
    {
      provide: STORAGE,
      inject: [Config],
      useFactory: (config: Config) => {
        if (!config.databaseUrl) throw new Error("DATABASE_URL is required (or DEV=1 with the database of `make db`)");
        return openStorage(config.databaseUrl);
      },
    },
    { provide: STORE, inject: [STORAGE], useFactory: (storage: Storage) => storage.kv },
  ],
  exports: [STORAGE, STORE],
})
export class DbModule implements OnApplicationShutdown {
  constructor(@Inject(STORAGE) private readonly storage: Storage) {}

  /** Writes what is left, then closes: last of all, once the matches are saved (GamesModule). */
  onApplicationShutdown(): Promise<void> {
    return this.storage.close();
  }
}
