// The matches: "Find a player", the moves, the
// click counts, and the clocks that settle the ended matches and send the
// ranked results to the chain.

import { ChainReader, Format, type KeyValueStorage, messageOf } from "@kingofthemine/core";
import { Inject, Module, type OnApplicationBootstrap, type OnModuleDestroy } from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module.ts";
import { EmailAccounts } from "../accounts/accounts.ts";
import { ChainIds } from "../accounts/chainIds.ts";
import { BotsModule } from "../bots/bots.module.ts";
import { BotPool } from "../bots/pool.ts";
import { ServerKey } from "../chain/serverKey.ts";
import { Config } from "../config/config.ts";
import { STORE } from "../db/db.module.ts";
import { GamesModule } from "../game/games.module.ts";
import { Games } from "../game/games.ts";
import { PlayersModule } from "../players/players.module.ts";
import { Profiles } from "../players/profiles.ts";
import { Rankings } from "../players/ranking.ts";
import { SignIns } from "../players/signIns.ts";
import { Challenges } from "../progress/challenges.ts";
import { ProgressModule } from "../progress/progress.module.ts";
import { MatchesController } from "./matches.controller.ts";
import { Matchmaking } from "./matchmaking.ts";
import { ResultRecorder } from "./results.ts";
import { ClickStats } from "./stats.ts";

@Module({
  imports: [GamesModule, BotsModule, AccountsModule, PlayersModule, ProgressModule],
  controllers: [MatchesController],
  providers: [
    {
      // "Find a player": players who want the same match meet; bots fill the seats after a while.
      provide: Matchmaking,
      inject: [Games, BotPool, Profiles, ChainIds, SignIns],
      useFactory: (games: Games, pool: BotPool, profiles: Profiles, chainIds: ChainIds, signIns: SignIns) =>
        new Matchmaking(
          {
            create: (address, format, length, race) => games.create(address, format, length, race),
            join: (id, address, race, team) => games.join(id, address, race, team),
            fillWithBots: (id) => pool.fill(id),
            markOnChain: (id) => games.markOnChain(id),
            busy: (address) => games.busy(address),
            levelOf: (address) => profiles.get(address).level,
            queueWait: (address) => games.queueWait(address),
            signedIn: async (address) => signIns.signedIn(address, await chainIds.of(address).catch(() => null)),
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
            return games.match(id).seats.some((seat) => seat.address === address);
          } catch {
            return false;
          }
        }),
    },
    {
      // The results of the ranked matches, sent with the server key once the chain answers.
      provide: ResultRecorder,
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
      ) =>
        new ResultRecorder({
          games,
          reader,
          serverKey,
          gasWanted: (match) => (match.format === Format.Teams ? config.recordGas2v2 : config.recordGas),
          accounts,
          carry: profiles,
          onRecorded: (addresses, chainPlayerIds) => {
            addresses.forEach((address, i) => {
              const id = chainPlayerIds[i];
              if (id) challenges.learn(id, address);
            });
            rankings.forget();
          },
        }),
    },
  ],
})
export class MatchesModule implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly timers: Array<ReturnType<typeof setInterval>> = [];

  constructor(
    @Inject(Games) private readonly games: Games,
    @Inject(Matchmaking) private readonly queue: Matchmaking,
    @Inject(ResultRecorder) private readonly results: ResultRecorder,
  ) {}

  onApplicationBootstrap(): void {
    this.timers.push(
      setInterval(() => void this.queue.tick().catch((err) => console.warn("queue:", messageOf(err))), 1000),
      setInterval(() => {
        // An error thrown in a timer would stop the whole server: it is logged instead.
        try {
          const settled = this.games.sweep();
          if (settled.length > 0) console.log(`settled ${settled.map((id) => `#${id}`).join(", ")}`);
        } catch (err) {
          console.error("sweep:", err);
        }
        void this.results.send().catch((err) => console.warn("results:", messageOf(err)));
      }, 2000),
    );
  }

  onModuleDestroy(): void {
    for (const timer of this.timers) clearInterval(timer);
  }
}
