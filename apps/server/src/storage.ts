import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { KeyValueStorage } from "@clickerwars/core";

/** A key-value store kept in one JSON file, written atomically. It holds the
 * bot keys, the sessions and the click statistics, so that a restart loses
 * nothing. */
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

/** One JSON document in a file, written atomically: the matches the server referees. */
export class JsonFile {
  constructor(private readonly path: string) {}

  load(): string | null {
    try {
      return readFileSync(this.path, "utf8");
    } catch {
      return null;
    }
  }

  save(json: string): void {
    mkdirSync(dirname(this.path), { recursive: true });
    const tmp = `${this.path}.tmp`;
    writeFileSync(tmp, json, { mode: 0o600 });
    renameSync(tmp, this.path);
  }
}
