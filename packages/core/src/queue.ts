/**
 * A request on its way, as the app lists it: a move to the game server, or a
 * transaction.
 */
export interface PendingRequest {
  id: number;
  label: string;
}

type Listener = (pending: PendingRequest[]) => void;

/**
 * Sends requests one at a time, in the order they were queued: the moves of
 * a player to the game server, so that each lands on the state the one
 * before left, and the transactions of one key, whose sequence number grows
 * with each (a second one sent before the first is committed can be
 * rejected).
 */
export class RequestQueue {
  private tail: Promise<unknown> = Promise.resolve();
  private pending: PendingRequest[] = [];
  private nextId = 1;
  private listeners = new Set<Listener>();

  /**
   * Runs `send` after every request queued before it. A quiet one (the taps
   * the app saves on its own) waits its turn like the others, but is not
   * listed among the pending ones: the player did not ask for it.
   */
  enqueue<T>(label: string, send: () => Promise<T>, quiet = false): Promise<T> {
    const item = { id: this.nextId++, label };
    if (!quiet) {
      this.pending = [...this.pending, item];
      this.emit();
    }
    const run = this.tail.then(send, send);
    this.tail = run.then(
      () => this.done(item.id),
      () => this.done(item.id),
    );
    return run;
  }

  /** Subscribes to the list of pending requests; returns an unsubscribe. */
  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.pending);
    return () => this.listeners.delete(listener);
  }

  private done(id: number) {
    if (!this.pending.some((request) => request.id === id)) return;
    this.pending = this.pending.filter((request) => request.id !== id);
    this.emit();
  }

  private emit() {
    for (const listener of this.listeners) listener(this.pending);
  }
}
