// Where the server keeps a player's progress: the
// stars of the story, the challenges and nuggets, the items bought with
// nuggets and what the player wears. A player plays from several keys: one
// per device for an email or a wallet account, and a new one at each sign-in
// by email. All the keys of a player share one home, the address of one of
// them, under which that progress is kept: the guest whose progress an email
// account kept, or else the first key the server saw for the player.
//
// The home of a key is found when it opens a session or signs in, and then
// remembered: reading it needs no chain. A key's progress from before it
// joined a home stays under the key, out of sight.

import type { KeyValueStorage } from "@kingofthemine/core";

export interface HomeDeps {
  store: KeyValueStorage;
  /** The player on chain of a key, or of the account of a key the chain does not know yet; null when there is none. */
  chainIdOf: (address: string) => Promise<number | null>;
  /** The home an email account keeps for a key of it the chain does not know yet; "" otherwise. */
  accountHome: (address: string) => string;
}

export class Homes {
  constructor(private readonly deps: HomeDeps) {}

  /** The address under which the progress of key `address` is kept. */
  of(address: string): string {
    return this.deps.store.get(`home/${address}`) ?? address;
  }

  /** Finds the home of a key and remembers it, at each session and sign-in. Returns it. */
  async findHome(address: string): Promise<string> {
    const { store } = this.deps;
    let home = this.of(address);
    if (home === address) {
      const kept = this.deps.accountHome(address);
      if (kept) home = this.of(kept);
    }
    let id: number | null = null;
    try {
      id = await this.deps.chainIdOf(address);
    } catch {
      // The chain does not answer: the next session will look again.
    }
    if (id !== null) {
      const holder = store.get(`player-home/${id}`);
      // Another key of this player came first: its home is the player's.
      if (holder && home === address) home = holder;
      else if (!holder) store.set(`player-home/${id}`, home);
    }
    if (home !== address && store.get(`home/${address}`) !== home) store.set(`home/${address}`, home);
    return home;
  }
}
