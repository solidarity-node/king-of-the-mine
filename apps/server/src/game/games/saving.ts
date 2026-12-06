// When the referee saves: half a second after a
// change, so that a restart loses at most the last second of play, and only
// what changed since the last save: the matches played, the players created,
// the matches forgotten. The counters and the results still to record go
// with every save; the store writes them only when they changed.

import type { GameStore, PlayerRecord, SavedMatch } from "./store.ts";

/** Where the scheduler reads what it saves, when it saves. */
export interface SaveSource {
  counters(): { nextMatchId: number; nextPlayerId: number };
  player(address: string): PlayerRecord | undefined;
  /** A match with its journal; undefined once forgotten. */
  savedMatch(matchId: number): SavedMatch | undefined;
  unrecorded(): number[];
}

/** Waits this long after a change before saving. */
const saveDelayMs = 500;

export class SaveScheduler {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly changedMatches = new Set<number>();
  private readonly forgottenMatches = new Set<number>();
  private readonly newPlayers = new Set<string>();

  constructor(
    private readonly store: GameStore,
    private readonly source: SaveSource,
  ) {}

  matchChanged(matchId: number) {
    this.forgottenMatches.delete(matchId);
    this.changedMatches.add(matchId);
    this.schedule();
  }

  matchForgotten(matchId: number) {
    this.changedMatches.delete(matchId);
    this.forgottenMatches.add(matchId);
    this.schedule();
  }

  playerAdded(address: string) {
    this.newPlayers.add(address);
    this.schedule();
  }

  /** The counters or the results to record changed: they go with every save. */
  countersChanged() {
    this.schedule();
  }

  private schedule() {
    if (this.timer) return;
    this.timer = setTimeout(() => this.flush(), saveDelayMs);
    this.timer.unref?.();
  }

  /** Saves what changed now. */
  flush() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const matches = [...this.changedMatches].flatMap((matchId) => this.source.savedMatch(matchId) ?? []);
    const players = [...this.newPlayers].flatMap((address) => this.source.player(address) ?? []);
    const forgotten = [...this.forgottenMatches];
    this.changedMatches.clear();
    this.forgottenMatches.clear();
    this.newPlayers.clear();
    this.store.save({ ...this.source.counters(), players, matches, forgotten, unrecorded: this.source.unrecorded() });
  }
}
