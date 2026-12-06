// The experience a player gained off chain, carried on chain: the server counts it for every match; the chain gets it
// with the ranked results, and the rest when the player binds a key or saves
// their card.

import { readJSON, type ChainReader } from "@kingofthemine/core";
import type { ServerKey } from "../chain/serverKey.ts";
import type { Config } from "../config/config.ts";
import type { Games } from "../game/games.ts";
import type { MatchState } from "../game/match.ts";
import type { Profiles } from "./profiles.ts";

/** CarryXP alone, about twice the gas used. */
const carryGas = 15_000_000;

/**
 * The experience of a player that the chain does not have yet: what the server
 * `counted`, less what the `queued` results of the same home will bring, less what the chain has.
 */
export async function xpToCarry(
  reader: ChainReader,
  homeOf: (address: string) => string,
  player: { address: string; counted: number; chainPlayerId: number },
  queued: MatchState[],
): Promise<number> {
  const home = homeOf(player.address);
  const waiting = queued
    .flatMap((m) => m.seats)
    .filter((s) => !s.bot && homeOf(s.address) === home)
    .reduce((n, s) => n + (s.xp ?? 0), 0);
  const onChain = player.chainPlayerId
    ? (await readJSON<{ xp: number }>(reader, reader.config.gamePath, `ProfileJSON(${player.chainPlayerId})`)).xp
    : 0;
  return player.counted - waiting - onChain;
}

export class XpCarry {
  constructor(
    private readonly reader: ChainReader,
    private readonly profiles: Profiles,
    private readonly games: Games,
    private readonly serverKey: ServerKey,
    private readonly config: Config,
  ) {}

  /** The experience of a player that the chain does not have yet. */
  owed(address: string, chainPlayerId: number): Promise<number> {
    return xpToCarry(
      this.reader,
      (a) => this.profiles.homeOf(a),
      { address, counted: this.profiles.get(address).xp, chainPlayerId },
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
        gasWanted: carryGas,
        simulate: true,
      });
      console.log(`${xp} XP of player ${id} carried on chain at height ${res.height} (${res.gasUsed} gas)`);
    });
  }
}
