/**
 * Sends transactions one at a time. An account's sequence number grows with
 * each transaction, so a second one sent before the first is committed can be
 * rejected.
 */
export interface PendingTx {
  id: number;
  label: string;
}

type Listener = (pending: PendingTx[]) => void;

export class TxQueue {
  private tail: Promise<unknown> = Promise.resolve();
  private pending: PendingTx[] = [];
  private nextId = 1;
  private listeners = new Set<Listener>();

  /**
   * Runs `send` after every transaction queued before it. A quiet one (the
   * taps the app saves on its own) waits its turn like the others, but is not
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

  /** Subscribes to the list of pending transactions; returns an unsubscribe. */
  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.pending);
    return () => this.listeners.delete(listener);
  }

  private done(id: number) {
    if (!this.pending.some((p) => p.id === id)) return;
    this.pending = this.pending.filter((p) => p.id !== id);
    this.emit();
  }

  private emit() {
    for (const l of this.listeners) l(this.pending);
  }
}
