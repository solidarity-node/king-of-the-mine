// Whether a key signed in: a player the chain marks
// ranked (a wallet, or an email account whose key is bound), or the key of an
// email account the chain does not know yet. Only they play ranked matches
// and have friends.

import type { PlayerCard } from "@kingofthemine/core";
import type { EmailAccounts } from "../accounts/accounts.ts";

export class SignIns {
  constructor(
    private readonly accounts: Pick<EmailAccounts, "pendingOf">,
    /** The cards of the chain (Rankings): only whether a player is ranked counts here. */
    private readonly rankings: { card(chainPlayerId: number): Promise<Pick<PlayerCard, "ranked">> },
  ) {}

  /**
   * Whether the key at `address`, whose player on chain is `chainPlayerId`
   * (null when it has none), signed in. A card the chain cannot give counts
   * as not signed in.
   */
  async signedIn(address: string, chainPlayerId: number | null): Promise<boolean> {
    if (this.accounts.pendingOf(address) !== null) return true;
    if (chainPlayerId === null) return false;
    const card = await this.rankings.card(chainPlayerId).catch(() => null);
    return !!card?.ranked;
  }
}
