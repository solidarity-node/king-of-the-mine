// The referee: every match, played by the rules of this
// folder and kept in Postgres.
//
// Games has hooks the other modules fill in their onModuleInit, each in one
// place: the home of a key (AccountsModule), a player's level
// (PlayersModule), what a settled match counts for (ProgressModule, with
// Settlement), what a seat wears (ShopModule). Their services need Games, so
// Games cannot need them when it is made.

import { ChainReader } from "@kingofthemine/core";
import { type BeforeApplicationShutdown, Inject, Module, type OnModuleInit } from "@nestjs/common";
import { GAME_STORE } from "../db/db.module.ts";
import { Games, type GameStore } from "./games.ts";

@Module({
  providers: [{ provide: Games, inject: [GAME_STORE], useFactory: (store: GameStore) => new Games(store) }],
  exports: [Games],
})
export class GamesModule implements OnModuleInit, BeforeApplicationShutdown {
  constructor(
    @Inject(Games) private readonly games: Games,
    @Inject(ChainReader) private readonly reader: ChainReader,
  ) {}

  onModuleInit(): void {
    // Once a lobby is full, each seat keeps the player the chain knows for its
    // key, or for its wallet: a loser who detaches the key during the match (RevokeKey) cannot
    // move the result away. A chain that does not answer leaves the
    // seats as they are.
    this.games.onFull = (match) =>
      void (async () => {
        for (const seat of match.seats) {
          if (seat.bot || seat.chainId !== undefined) continue;
          const id = await this.reader.playerIdOf(this.games.chainAddressOf(seat.address)).catch(() => null);
          if (id !== null) this.games.freezeChainId(match.id, seat.address, id);
        }
      })();
  }

  /** Saves the matches before the database closes (DbModule). */
  beforeApplicationShutdown(): void {
    this.games.flush();
  }
}
