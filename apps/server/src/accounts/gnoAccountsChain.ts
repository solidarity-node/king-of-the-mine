// The Gno chain's side of what the accounts need (AccountsChain, accounts.ts;
// WalletsChain, wallets.ts): who a key is, binding a new key of an email
// account to its player, with the experience it gained off chain, and the
// chain's id, which a wallet signs with.

import { type ChainReader, type RealmCall, qevalValues } from "@kingofthemine/core";
import type { ServerKey } from "../chain/serverKey.ts";
import type { Config } from "../config/config.ts";
import type { AccountsChain } from "./accounts.ts";
import type { WalletsChain } from "./wallets.ts";

/** MarkGuest and BindAddress, plus CarryXP when there is experience to carry: 6.3 to 8.5 M gas used, about twice asked. */
const bindGas = 15_000_000;

export class GnoAccountsChain implements AccountsChain, WalletsChain {
  /** The experience of a player that the chain does not have yet: given by PlayersModule, which counts it. */
  xpToCarry: (address: string, chainPlayerId: number) => Promise<number> = async () => 0;

  constructor(
    private readonly reader: ChainReader,
    private readonly serverKey: ServerKey,
    private readonly config: Config,
  ) {}

  playerIdOf(address: string): Promise<number | null> {
    return this.reader.playerIdOf(address);
  }

  private chain?: Promise<string>;

  /** The chain's id, which a wallet signs with: read once, again after a failure. */
  chainId(): Promise<string> {
    if (!this.chain) {
      this.chain = this.reader.chainId();
      this.chain.catch(() => (this.chain = undefined));
    }
    return this.chain;
  }

  async markOf(address: string): Promise<number> {
    const [mark] = qevalValues(await this.reader.qeval(this.config.playersPath, `MarkOf("${address}")`));
    return Number(mark?.[0] ?? 0);
  }

  async bind(chainPlayerId: number, address: string): Promise<number> {
    this.serverKey.mustBeConnected();
    // The experience the player gained off chain goes on chain with their key.
    const carry = await this.xpToCarry(address, chainPlayerId);
    const calls: RealmCall[] = [
      { func: "MarkGuest", args: [address] },
      { func: "BindAddress", args: [String(chainPlayerId), address] },
    ];
    if (carry > 0) calls.push({ pkgPath: this.config.gamePath, func: "CarryXP", args: [address, String(carry)] });
    await this.serverKey.call("Bind address", this.config.playersPath, calls, bindGas);
    const id = await this.reader.playerIdOf(address);
    if (id === null) throw new Error("the address was not bound");
    return id;
  }
}
