// The server's own routes: its health, and the numbers of How to play, read
// from the rules. Both are open to anyone.

import type { HelpFacts } from "@kingofthemine/core";
import { Controller, Inject } from "@nestjs/common";
import { BotPool } from "./bots/pool.ts";
import { ServerKey } from "./chain/serverKey.ts";
import { Games } from "./game/games.ts";
import { helpFacts } from "./game/rules.ts";
import { Get } from "./http/routes.ts";

@Controller()
export class AppController {
  constructor(
    @Inject(ServerKey) private readonly serverKey: ServerKey,
    @Inject(Games) private readonly games: Games,
    @Inject(BotPool) private readonly pool: BotPool,
  ) {}

  @Get("health")
  health() {
    return {
      ok: true,
      server: this.serverKey.address,
      chain: this.serverKey.connected,
      bots: this.pool.size,
      botsBusy: this.pool.busy,
      toRecord: this.games.toRecord().length,
    };
  }

  /** The numbers of the How to play cards: open to anyone, like the rules themselves. */
  @Get("help")
  help(): HelpFacts {
    return helpFacts();
  }
}
