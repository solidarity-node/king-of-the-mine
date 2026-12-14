// The player on chain of a key: the one the chain
// knows for it, its wallet's for a key of a wallet, or, for the key of an
// email account that has not acted on chain yet, its account's player.

import { qevalValues } from "@kingofthemine/core";
import type { ChainReads } from "../chain/serverKey.ts";
import type { Config } from "../config/config.ts";
import type { EmailAccounts } from "./accounts.ts";
import type { WalletAccounts } from "./wallets.ts";

export class ChainIds {
  /** The players found, by key: a key's player never changes. */
  private readonly found = new Map<string, number>();

  constructor(
    private readonly reader: Pick<ChainReads, "playerIdOf" | "qeval">,
    private readonly accounts: Pick<EmailAccounts, "pendingOf">,
    private readonly wallets: Pick<WalletAccounts, "chainAddressOf">,
    private readonly config: Pick<Config, "playersPath">,
  ) {}

  /** The player of a key; null when there is none yet. */
  async of(address: string): Promise<number | null> {
    const id = await this.reader.playerIdOf(this.wallets.chainAddressOf(address));
    if (id !== null) return id;
    return this.accounts.pendingOf(address)?.chainPlayerId || null;
  }

  /** The player of a key, read once and then kept. */
  async kept(address: string): Promise<number | null> {
    const kept = this.found.get(address);
    if (kept !== undefined) return kept;
    const id = await this.of(address);
    if (id !== null) this.found.set(address, id);
    return id;
  }

  /** The player of a key when the server found it already; no chain read. */
  known(address: string): number | undefined {
    return this.found.get(address);
  }

  /** The player who holds a name, or null. */
  async ofName(name: string): Promise<number | null> {
    const [owner, held] = qevalValues(
      await this.reader.qeval(this.config.playersPath, `NameOwner(${JSON.stringify(name.slice(0, 40))})`),
    );
    return held?.[0] === "true" && owner ? Number(owner[0]) : null;
  }
}
