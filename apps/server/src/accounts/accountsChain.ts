// What the email accounts need from the chain (AccountChain, accounts.ts):
// who a key is, and binding a new key to its player, with the experience it
// gained off chain.

import { type ChainReader, type RealmCall, qevalValues } from "@kingofthemine/core";
import type { ServerKey } from "../chain/serverKey.ts";
import type { Config } from "../config/config.ts";
import type { AccountChain } from "./accounts.ts";

/** MarkGuest and BindAddress, plus CarryXP when there is experience to carry: 6.3 to 8.5 M gas used, about twice asked. */
const BIND_GAS = 15_000_000;

export class AccountsChain implements AccountChain {
  /** The experience of a player that the chain does not have yet: given by PlayersModule, which counts it. */
  xpToCarry: (address: string, playerId: number) => Promise<number> = async () => 0;

  constructor(
    private readonly reader: ChainReader,
    private readonly serverKey: ServerKey,
    private readonly config: Config,
  ) {}

  playerIdOf(address: string): Promise<number | null> {
    return this.reader.playerIdOf(address);
  }

  async markOf(address: string): Promise<number> {
    const [mark] = qevalValues(await this.reader.qeval(this.config.playersPath, `MarkOf("${address}")`));
    return Number(mark?.[0] ?? 0);
  }

  async bind(playerId: number, address: string): Promise<number> {
    this.serverKey.mustBeConnected();
    // The experience the player gained off chain goes on chain with their key.
    const carry = await this.xpToCarry(address, playerId);
    const calls: RealmCall[] = [
      { func: "MarkGuest", args: [address] },
      { func: "BindAddress", args: [String(playerId), address] },
    ];
    if (carry > 0) calls.push({ pkgPath: this.config.gamePath, func: "CarryXP", args: [address, String(carry)] });
    await this.serverKey.call("Bind address", this.config.playersPath, calls, BIND_GAS);
    const id = await this.reader.playerIdOf(address);
    if (id === null) throw new Error("the address was not bound");
    return id;
  }
}
