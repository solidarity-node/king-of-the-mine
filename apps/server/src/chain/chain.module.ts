// The chain, given to every module: its reader, and the server's key that
// sends transactions (serverKey.ts).

import { ChainReader } from "@kingofthemine/core";
import { Global, Module } from "@nestjs/common";
import { Config } from "../config/config.ts";
import { ServerKey } from "./serverKey.ts";

@Global()
@Module({
  providers: [
    {
      provide: ChainReader,
      inject: [Config],
      useFactory: (config: Config) =>
        new ChainReader({ rpcUrl: config.rpcUrl, gamePath: config.gamePath, playersPath: config.playersPath }),
    },
    { provide: ServerKey, inject: [Config, ChainReader], useFactory: ServerKey.open },
  ],
  exports: [ChainReader, ServerKey],
})
export class ChainModule {}
