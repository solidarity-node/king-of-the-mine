// Sessions, given to every module: each controller
// may guard its routes with SessionGuard.

import type { KeyValueStorage } from "@kingofthemine/core";
import { Global, Module } from "@nestjs/common";
import { STORE } from "../db/db.module.ts";
import { Sessions } from "./auth.ts";
import { RequestLimit, SessionGuard } from "./session.guard.ts";

@Global()
@Module({
  providers: [
    { provide: Sessions, inject: [STORE], useFactory: (store: KeyValueStorage) => new Sessions(store) },
    RequestLimit,
    SessionGuard,
  ],
  exports: [Sessions, RequestLimit, SessionGuard],
})
export class AuthModule {}
