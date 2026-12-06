// The results of the ranked matches, sent to the chain with the server key
// once it answers: one transaction per match, oldest
// first, after the key's other transactions.

import { type ChainReader, Format } from "@kingofthemine/core";
import type { OnModuleInit } from "@nestjs/common";
import type { EmailAccounts } from "../accounts/accounts.ts";
import type { ServerKey } from "../chain/serverKey.ts";
import type { Config } from "../config/config.ts";
import type { Games } from "../game/games.ts";
import type { Profiles } from "../players/progression.ts";
import type { Rankings } from "../players/ranking.ts";
import type { Challenges } from "../progress/challenges.ts";
import { ResultRecorder } from "./results.ts";

export class ResultsToChain implements OnModuleInit {
  private recorder: ResultRecorder | null = null;

  constructor(
    private readonly deps: {
      games: Games;
      reader: ChainReader;
      serverKey: ServerKey;
      accounts: EmailAccounts;
      profiles: Profiles;
      challenges: Challenges;
      rankings: Rankings;
      config: Config;
    },
  ) {}

  onModuleInit(): void {
    const { games, reader, serverKey, accounts, profiles, challenges, rankings, config } = this.deps;
    serverKey.whenConnected(async (_admin, signer) => {
      this.recorder = new ResultRecorder({
        games,
        reader,
        signer,
        gasWanted: (m) => (m.format === Format.Teams ? config.recordGas2v2 : config.recordGas),
        accounts,
        carry: profiles,
        onRecorded: (addresses, chainPlayerIds) => {
          addresses.forEach((address, i) => {
            const id = chainPlayerIds[i];
            if (id) challenges.learn(id, address);
          });
          rankings.forget();
        },
      });
    });
  }

  /** Sends the results not on chain yet; nothing until the chain answers. */
  async send(): Promise<void> {
    const recorder = this.recorder;
    if (!recorder) return;
    await this.deps.serverKey.send("Record results", () => recorder.run());
  }
}
