import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { KeyValueStorage } from "@clickerwars/core";

/** A key-value store kept in one JSON file, written atomically. It holds the
 * bot keys and their race secrets, so that a restart loses nothing. */
export class FileStorage implements KeyValueStorage {
  private values: Record<string, string> = {};

  constructor(private readonly path: string) {
    try {
      this.values = JSON.parse(readFileSync(path, "utf8")) as Record<string, string>;
    } catch {
      this.values = {};
    }
  }

  get(key: string): string | null {
    return this.values[key] ?? null;
  }

  set(key: string, value: string): void {
    this.values[key] = value;
    this.flush();
  }

  remove(key: string): void {
    delete this.values[key];
    this.flush();
  }

  private flush() {
    mkdirSync(dirname(this.path), { recursive: true });
    const tmp = `${this.path}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.values, null, 2), { mode: 0o600 });
    renameSync(tmp, this.path);
  }
}

/** A view of a store where every key gets a prefix: one per bot, so that two
 * bots in the same match keep separate race secrets. */
export class PrefixedStorage implements KeyValueStorage {
  constructor(
    private readonly base: KeyValueStorage,
    private readonly prefix: string,
  ) {}
  get(key: string) {
    return this.base.get(this.prefix + key);
  }
  set(key: string, value: string) {
    this.base.set(this.prefix + key, value);
  }
  remove(key: string) {
    this.base.remove(this.prefix + key);
  }
}
