// The matches: "Find a player", the moves, the
// click counts, and the clocks that settle the ended matches and send the
// ranked results to the chain.

import { ChainReader, type KeyValueStorage, messageOf } from "@kingofthemine/core";
import { Inject, Module, type OnApplicationBootstrap, type OnModuleDestroy } from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module.ts";
import { EmailAccounts } from "../accounts/accounts.ts";
import { BotsModule } from "../bot/bots.module.ts";
import { BotPool } from "../bot/pool.ts";
import { ServerKey } from "../chain/serverKey.ts";
import { Config } from "../config/config.ts";
import { STORE } from "../db/db.module.ts";
import { GamesModule } from "../game/games.module.ts";
import { Games } from "../game/games.ts";
import { PlayersModule } from "../players/players.module.ts";
import { Profiles } from "../players/progression.ts";
import { Rankings } from "../players/ranking.ts";
import { Challenges } from "../progress/challenges.ts";
import { ProgressModule } from "../progress/progress.module.ts";
import { MatchesController } from "./matches.controller.ts";
import { Queue } from "./matchmaking.ts";
import { ResultsToChain } from "./resultsToChain.ts";
import { ClickStats } from "./stats.ts";

@Module({
  imports: [GamesModule, BotsModule, AccountsModule, PlayersModule, ProgressModule],
  controllers: [MatchesController],
  providers: [
    {
      // "Find a player": players who want the same match meet; bots fill the seats after a while.
      provide: Queue,
      inject: [Games, BotPool],
      useFactory: (games: Games, pool: BotPool) =>
        new Queue(
          {
            create: (address, format, length, race) => games.create(address, format, length, race),
            join: (id, address, race, team) => games.join(id, address, race, team),
            fillWithBots: (id) => pool.fill(id),
            ranked: (id) => games.recordOnChain(id),
            busy: (address) => games.busy(address),
          },
          () => games.clock(),
        ),
    },
    {
      provide: ClickStats,
      inject: [STORE, Games],
      useFactory: (store: KeyValueStorage, games: Games) =>
        new ClickStats(store, (id, address) => {
          try {
            return games.match(id).seats.some((s) => s.address === address);
          } catch {
            return false;
          }
        }),
    },
    {
      provide: ResultsToChain,
      inject: [Games, ChainReader, ServerKey, EmailAccounts, Profiles, Challenges, Rankings, Config],
      useFactory: (
        games: Games,
        reader: ChainReader,
        serverKey: ServerKey,
        accounts: EmailAccounts,
        profiles: Profiles,
        challenges: Challenges,
        rankings: Rankings,
        config: Config,
      ) => new ResultsToChain({ games, reader, serverKey, accounts, profiles, challenges, rankings, config }),
    },
  ],
})
export class MatchesModule implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly timers: Array<ReturnType<typeof setInterval>> = [];

  constructor(
    @Inject(Games) private readonly games: Games,
    @Inject(Queue) private readonly queue: Queue,
    @Inject(ResultsToChain) private readonly results: ResultsToChain,
  ) {}

  onApplicationBootstrap(): void {
    this.timers.push(
      setInterval(() => void this.queue.tick().catch((err) => console.warn("queue:", messageOf(err))), 1000),
      setInterval(() => {
        const settled = this.games.sweep();
        if (settled.length > 0) console.log(`settled ${settled.map((id) => `#${id}`).join(", ")}`);
        void this.results.send().catch((err) => console.warn("results:", messageOf(err)));
      }, 2000),
    );
  }

  onModuleDestroy(): void {
    for (const timer of this.timers) clearInterval(timer);
  }
}
