import { describe, expect, test } from "vitest";
import { BotLevel, Building, Format, Length, type MatchView, Race } from "@kingofthemine/core";
import { decide } from "../../src/bots/brain.ts";
import { toMoves } from "../../src/bots/pool.ts";
import { MemoryGameStore } from "../../src/db/games.ts";
import { Games } from "../../src/game/games.ts";
import * as MatchEngine from "../../src/game/match.ts";
import { differences, readJournal, type RecordedResult, replay } from "../../src/verify/replay.ts";

/** A small seeded random generator, so that every run plays the same match. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Plays a whole match between Hard bots, as the server does, and returns its
 * journal and the result RecordMatch would put on chain (results.ts).
 */
function playedMatch(races: Race[], length: Length, seed: number) {
  let now = 1_000_000;
  const random = rng(seed);
  const games = new Games(new MemoryGameStore(), () => now);
  const addresses = races.map((_, index) => `bot${index}`);
  for (const [index, address] of addresses.entries()) games.player(address, true, `Bot ${index}`);
  const perTeam = races.length / 2;
  const id = games.create(addresses[0]!, races.length === 4 ? Format.Teams : Format.Duel, length, races[0]!);
  for (let index = 1; index < races.length; index++) {
    games.join(id, addresses[index]!, races[index]!, index < perTeam ? 0 : 1);
  }
  let view: MatchView = games.view(id);
  while (view.status !== "settled") {
    now++;
    for (const [index, address] of addresses.entries()) {
      if (random() > 0.6) continue;
      const me = view.players?.find((seat) => seat.seat === index);
      if (!me) continue;
      const moves = toMoves(decide(view, me, BotLevel.Hard, { react: 1 + 2 * random(), chase: 10 }));
      if (moves.length === 0) continue;
      try {
        games.play(id, address, moves.slice(0, 16));
      } catch {
        // refused: the bot tries again later
      }
      view = games.view(id);
    }
    games.sweep();
    view = games.view(id);
  }
  const match = games.match(id);
  const result: RecordedResult = {
    id,
    format: match.format,
    length: match.length,
    startAt: match.startAt,
    endedAt: MatchEngine.endOf(match),
    winner: match.winner,
    surrenderTeam: match.surrenderTeam,
    proof: match.proof ?? "",
    players: match.seats.map((seat) => ({
      team: seat.team,
      race: seat.race,
      score: seat.stock,
      produced: seat.produced,
    })),
  };
  return { lines: games.journal(id)!.lines, result };
}

describe("replaying a match from its journal", () => {
  test("a 1v1 between bots ends as recorded", () => {
    const { lines, result } = playedMatch([Race.Gnome, Race.Goblin], Length.Short, 7);
    expect(lines.length).toBeGreaterThan(50);
    expect(lines.some((line) => line.includes('"kind":"attack"'))).toBe(true);
    expect(differences(result, replay(result, lines))).toEqual([]);
  });

  test("a 5-minute 2v2 between bots ends as recorded", () => {
    const { lines, result } = playedMatch([Race.Dwarf, Race.Sprite, Race.Goblin, Race.Gnome], Length.Medium, 11);
    expect(lines.some((line) => line.includes('"kind":"send"') || line.includes('"kind":"chase"'))).toBe(true);
    expect(differences(result, replay(result, lines))).toEqual([]);
  });

  test("a result changed on chain, or a journal cut short, shows", () => {
    const { lines, result } = playedMatch([Race.Gnome, Race.Dwarf], Length.Short, 3);
    const richer = {
      ...result,
      players: result.players.map((player, i) => (i === 0 ? { ...player, score: player.score + 1 } : player)),
    };
    expect(differences(richer, replay(richer, lines))).toEqual([
      `seat 1 score: ${result.players[0]!.score + 1} on chain, ${result.players[0]!.score} replayed`,
    ]);
    const cut = lines.slice(0, -10);
    expect(differences(result, replay(result, cut))[0]).toMatch(/^proof: /);
  });

  test("a move the referee refuses stops the replay", () => {
    const { lines, result } = playedMatch([Race.Gnome, Race.Goblin], Length.Short, 5);
    const at = lines[0]!.split(" ")[0];
    const forged = [`${at} 0 {"kind":"build","building":${Building.CrystalForge}}`, ...lines]; // with the starting 100 gems
    expect(() => replay(result, forged)).toThrow(/journal line 1 \(build\) is refused/);
  });

  test("a line that is not a journal line is named", () => {
    expect(() => readJournal(["12 0 not json"])).toThrow('journal line 1 is not "<second> <seat> <move>"');
    expect(() => readJournal(['12 0 {"kind":}'])).toThrow("journal line 1: the move is not JSON");
    expect(() => readJournal(['12 0 {"kind":"fly"}'])).toThrow("move 1: unknown kind of move");
  });
});
