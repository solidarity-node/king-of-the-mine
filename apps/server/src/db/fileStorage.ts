import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { KeyValueStorage } from "@kingofthemine/core";
import { isString, parseJson, recordOf } from "../shape.ts";

/** A key-value store kept in one JSON file of the server's data folder,
 * written atomically and readable by the server's user only. It holds the
 * bots' keys: secrets stay out of the database. */
export class FileStorage implements KeyValueStorage {
  private values: Record<string, string> = {};

  constructor(private readonly path: string) {
    // No file yet: an empty store. A file of another shape stops the server, rather than being written over.
    if (existsSync(path)) this.values = parseJson(readFileSync(path, "utf8"), recordOf(isString), path);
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
