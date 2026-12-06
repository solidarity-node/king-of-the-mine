// What a player earns off chain: the challenges,
// nuggets and looks; and the story mode, its levels on chain, the
// stars here.

import { ChainReader, type KeyValueStorage, messageOf, readString } from "@kingofthemine/core";
import { Inject, Module, type OnModuleInit } from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module.ts";
import { Homes } from "../accounts/homes.ts";
import { BotPool } from "../bots/pool.ts";
import { BotsModule } from "../bots/bots.module.ts";
import { ensureCampaign } from "../chain/setup.ts";
import { ServerKey } from "../chain/serverKey.ts";
import { Config } from "../config/config.ts";
import { STORE } from "../db/db.module.ts";
import { GamesModule } from "../game/games.module.ts";
import { Games } from "../game/games.ts";
import { PlayersModule } from "../players/players.module.ts";
import { Profiles } from "../players/profiles.ts";
import { Campaign } from "./campaign.ts";
import { Challenges } from "./challenges.ts";
import { ProgressController } from "./progress.controller.ts";
import { Settlement } from "./settlement.ts";

@Module({
  imports: [GamesModule, BotsModule, AccountsModule, PlayersModule],
  controllers: [ProgressController],
  providers: [
    {
      provide: Challenges,
      inject: [STORE, Games, Profiles, BotPool, Homes],
      useFactory: (store: KeyValueStorage, games: Games, profiles: Profiles, pool: BotPool, homes: Homes) =>
        new Challenges({
          store,
          clock: () => games.clock(),
          levelOf: (address) => profiles.get(address).level,
          botLevelOf: (matchId) => pool.levelOf(matchId),
          home: (address) => homes.of(address),
        }),
    },
    {
      provide: Campaign,
      inject: [STORE, Challenges, ChainReader, Config, Games, Homes],
      useFactory: (
        store: KeyValueStorage,
        challenges: Challenges,
        reader: ChainReader,
        config: Config,
        games: Games,
        homes: Homes,
      ) =>
        new Campaign({
          store,
          challenges,
          readChain: () => readString(reader, config.campaignPath, "LevelsJSON()"),
          realm: config.campaignPath,
          clock: () => games.clock(),
          home: (address) => homes.of(address),
        }),
    },
    {
      provide: Settlement,
      inject: [Campaign, Challenges, Profiles],
      useFactory: (campaign: Campaign, challenges: Challenges, profiles: Profiles) =>
        new Settlement({ campaign, challenges, profiles }),
    },
  ],
  exports: [Challenges],
})
export class ProgressModule implements OnModuleInit {
  constructor(
    @Inject(Games) private readonly games: Games,
    @Inject(Campaign) private readonly campaign: Campaign,
    @Inject(Settlement) private readonly settlement: Settlement,
    @Inject(ServerKey) private readonly serverKey: ServerKey,
  ) {}

  onModuleInit(): void {
    this.games.onSettle = (match) => this.settlement.countSettled(match);
    // On gnodev the server key writes the story's levels on chain; the server reads them again if they changed.
    this.serverKey.whenConnected((admin) =>
      ensureCampaign(admin)
        .then((changed) => {
          if (changed) this.campaign.forget();
        })
        .catch((err) => console.warn(`campaign: ${messageOf(err)}`)),
    );
  }
}
