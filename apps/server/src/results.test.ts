import { afterEach, describe, expect, test, vi } from "vitest";
import { Format, Length, Race, type ChainReader, type KeySigner } from "@clickerwars/core";
import { Games, type GameStore } from "./game/games.ts";
import { ResultRecorder } from "./results.ts";

afterEach(() => vi.useRealTimers());

describe("results", () => {
  test("a result that runs out of gas goes again with twice the gas, then four times", async () => {
    vi.useFakeTimers();
    let now = 1_000_000;
    let saved: string | null = null;
    const store: GameStore = { load: () => saved, save: (json) => (saved = json) };
    const games = new Games(store, () => now);
    const id = games.create("alice", Format.Duel, Length.Short, Race.Gnome);
    games.join(id, "bob", Race.Goblin);
    now += 400; // countdown, 4 minutes of play, and the grace for the last gems
    expect(games.sweep()).toEqual([id]);

    const asked: number[] = [];
    const signer = {
      callMany: async (_path: string, _calls: unknown, options: { gasWanted: number }) => {
        asked.push(options.gasWanted);
        if (options.gasWanted < 40_000_000) throw new Error("out of gas");
        return { height: 1, gasUsed: 35_000_000 };
      },
    } as unknown as KeySigner;
    const result = JSON.stringify({ ranked: false, players: [{ eloDelta: 0, xp: 40 }, { eloDelta: 0, xp: 60 }] });
    const reader = {
      config: { gamePath: "gno.land/r/test/clickerwars/v1", playersPath: "gno.land/r/test/players" },
      playerIdOf: async () => 1, // both players are known: no marks
      qeval: async () => `(${JSON.stringify(result)} string)`,
    } as unknown as ChainReader;
    const recorder = new ResultRecorder({ games, reader, signer, gasWanted: () => 10_000_000 });

    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    await recorder.run();
    vi.advanceTimersByTime(10_000);
    await recorder.run();
    vi.advanceTimersByTime(20_000);
    await recorder.run();
    expect(asked).toEqual([10_000_000, 20_000_000, 40_000_000]);
    expect(games.toRecord()).toEqual([]);
    expect(games.view(id).summary?.map((p) => p.xp)).toEqual([40, 60]);
  });
});
