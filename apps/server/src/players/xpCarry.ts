// The experience a player gained off chain, carried on chain: the server counts it for every match; the chain gets it
// with the ranked results, and the rest when the player binds a key or saves
// their card.

import type { ChainReader } from "@kingofthemine/core";
import type { ServerKey } from "../chain/serverKey.ts";
import type { Config } from "../config/config.ts";
import type { Games } from "../game/games.ts";
import { xpToCarry } from "../matches/results.ts";
import type { Profiles } from "./progression.ts";

/** CarryXP alone, about twice the gas used. */
const CARRY_GAS = 15_000_000;

export class XpCarry {
  constructor(
    private readonly reader: ChainReader,
    private readonly profiles: Profiles,
    private readonly games: Games,
    private readonly serverKey: ServerKey,
    private readonly config: Config,
  ) {}

  /** The experience of a player that the chain does not have yet. */
  owed(address: string, playerId: number): Promise<number> {
    return xpToCarry(
      this.reader,
      (a) => this.profiles.homeOf(a),
      { address, counted: this.profiles.get(address).xp, playerId },
      this.games.toRecord(),
    );
  }

  /** Sends it before the player saves their card: SetAvatar checks their level on chain. Nothing while the chain does not answer. */
  async carry(address: string): Promise<void> {
    if (!this.serverKey.connected) return;
    await this.serverKey.send("Carry experience", async (signer) => {
      const id = await this.reader.playerIdOf(address);
      if (id === null) return;
      const xp = await this.owed(address, id);
      if (xp <= 0) return;
      const res = await signer.callMany(this.config.gamePath, [{ func: "CarryXP", args: [address, String(xp)] }], {
        gasWanted: CARRY_GAS,
        simulate: true,
      });
      console.log(`${xp} XP of player ${id} carried on chain at height ${res.height} (${res.gasUsed} gas)`);
    });
  }
}
