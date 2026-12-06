import { describe, expect, test } from "vitest";
import { Format, Length, MemoryStorage, Race, type ChainReader, type KeySigner } from "@kingofthemine/core";
import type { ServerKey } from "../../src/chain/serverKey.ts";
import type { Config } from "../../src/config/config.ts";
import { MemoryGameStore } from "../../src/db/games.ts";
import { Games } from "../../src/game/games.ts";
import { Profiles } from "../../src/players/profiles.ts";
import { XpCarry } from "../../src/players/xpCarry.ts";

describe("the experience carried on chain", () => {
  test("goes before a card's save, once, and only what the chain does not have", async () => {
    let now = 1_000_000;
    const games = new Games(new MemoryGameStore(), () => now);
    const profiles = new Profiles(new MemoryStorage(), (a) => a);
    games.onSettle = (m) => profiles.settle(m);
    // A match with a friend: on the server only.
    const id = games.create("ana", Format.Duel, Length.Short, Race.Gnome);
    games.join(id, "bob", Race.Goblin);
    now += 400;
    games.sweep();
    const counted = profiles.get("ana").xp;
    expect(counted).toBeGreaterThan(0);

    const onChain: Record<number, number> = { 3: 0 };
    const reader = {
      config: { gamePath: "gno.land/r/test/game/v1", playersPath: "gno.land/r/test/players" },
      playerIdOf: async (a: string) => (a === "ana" ? 3 : null),
      qeval: async (_path: string, expr: string) => {
        const id = Number(/^ProfileJSON\((\d+)\)$/.exec(expr)![1]);
        return `(${JSON.stringify(JSON.stringify({ playerId: id, xp: onChain[id] }))} string)`;
      },
    } as unknown as ChainReader;
    const sent: string[] = [];
    const signer = {
      callMany: async (_path: string, calls: Array<{ func: string; args: string[] }>) => {
        for (const c of calls) {
          sent.push(`${c.func}(${c.args.join(",")})`);
          onChain[3]! += Number(c.args[1]);
        }
        return { height: 1, gasUsed: 1 };
      },
    } as unknown as KeySigner;
    let connected = false;
    const serverKey = {
      get connected() {
        return connected;
      },
      send: <T>(_label: string, work: (signer: KeySigner) => Promise<T>) => work(signer),
    } as unknown as ServerKey;
    const carry = new XpCarry(reader, profiles, games, serverKey, { gamePath: reader.config.gamePath } as Config);

    expect(await carry.owed("ana", 3)).toBe(counted);
    await carry.carry("ana"); // the chain does not answer: nothing
    expect(sent).toEqual([]);
    connected = true;
    await carry.carry("bob"); // a guest: no player on chain
    await carry.carry("ana");
    await carry.carry("ana"); // nothing left
    expect(sent).toEqual([`CarryXP(ana,${counted})`]);
    expect(await carry.owed("ana", 3)).toBe(0);
  });
});
