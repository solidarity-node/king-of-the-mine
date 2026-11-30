// The balance simulator: plays thousands of matches
// between bots, with the real referee (game/) and the real brain (bot/),
// and reports who wins, race against race, and what each race does.
// Run it with `pnpm --filter @clickerwars/server sim [matches] [length]`.
//
// Bots act at random moments, about every 1.5 s as in the server, and each
// one, like a player, taps the crystal at its own pace (60 to 100 % of the
// limit) and reacts at its own speed: so that a small edge shows as a win
// rate, not as a certain win.

import { AttackKind, BotLevel, Building, Format, Length, Race, type MatchView } from "@clickerwars/core";
import { Games, type GameStore } from "../game/games.ts";
import { decide } from "../bot/brain.ts";
import { toMoves } from "../bot/pool.ts";

const raceNames = ["Gnome", "Goblin", "Dwarf", "Sprite"];

/** A small seeded random generator, so that a run can be repeated. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface MatchOutcome {
  races: number[];
  teams: number[];
  winner: number;
  scores: number[];
  /** Moves played by each seat, by kind ("attack:2" for a cave-in, "chase" counts taps). */
  moves: Array<Record<string, number>>;
  /** What the attacks each seat sent took, against what they would have taken unchased, in MG. */
  took: number[];
  could: number[];
}

/** Plays one match between bots of the given races (seats in order, teams 0, 1, 0, 1… by halves). */
/** Traps and Guard posts, as each level uses them; SIM_TRAPS=0 or SIM_GUARDS=0 takes them from every bot. */
export const options = { traps: process.env.SIM_TRAPS !== "0", guards: process.env.SIM_GUARDS !== "0" };

export function playMatch(races: Race[], length: Length, random: () => number, levels?: BotLevel[]): MatchOutcome {
  let now = 1_000_000;
  const store: GameStore = { load: () => null, save: () => undefined };
  const games = new Games(store, () => now);
  const format = races.length === 4 ? Format.Teams : Format.Duel;
  const addresses = races.map((_, i) => `bot${i}`);
  addresses.forEach((a, i) => games.player(a, true, `Bot ${i}`));
  const perTeam = races.length / 2;
  const id = games.create(addresses[0]!, format, length, races[0]!);
  for (let i = 1; i < races.length; i++) games.join(id, addresses[i]!, races[i]!, i < perTeam ? 0 : 1);
  const moves = races.map(() => ({}) as Record<string, number>);
  // With levels, the level sets the pace of tapping.
  const tapping = races.map(() => (levels ? 1 : 0.92 + 0.08 * random()));
  const reacting = races.map(() => 0.45 + 0.35 * random());
  // Without levels, each bot gets a player's reflexes: it notices intruders 1 to 3.5 s after they land, and taps 4 to 7 of them a turn.
  const reflexes = races.map(() => ({
    ...(levels ? {} : { react: 1 + 2.5 * random(), chase: 4 + Math.floor(4 * random()) }),
    ...(options.traps ? {} : { traps: false }),
    ...(options.guards ? {} : { guards: false }),
  }));
  let view: MatchView = games.view(id);
  const end = () => view.endAt + view.mineGrace + 1;
  const seen = new Set<number>();
  const took = races.map(() => 0), could = races.map(() => 0);
  while (view.status !== "settled" && now <= end() + 5) {
    now++;
    view = games.view(id);
    for (let i = 0; i < races.length; i++) {
      if (random() > reacting[i]!) continue;
      const v = games.view(id);
      const me = v.players?.find((p) => p.seat === i);
      if (!me) continue;
      const action = decide(v, me, levels?.[i] ?? BotLevel.Hard, reflexes[i]);
      if (action.kind === "mine") action.gems = Math.max(1000, Math.floor(action.gems * tapping[i]!));
      const list = toMoves(action);
      if (list.length === 0) continue;
      try {
        games.play(id, addresses[i]!, list.slice(0, 16));
        for (const move of list) {
          const key = move.kind === "attack" ? `attack:${move.attack}${move.attack === AttackKind.Trap ? `:${move.setting ?? 0}` : ""}` : move.kind === "build" && move.building === Building.GuardPost ? "guard" : move.kind;
          moves[i]![key] = (moves[i]![key] ?? 0) + (move.kind === "chase" ? move.hits : 1);
        }
      } catch {
        // refused: the bot tries again later
      }
    }
    // What each intrusion took, once it is over (the view keeps it a few seconds).
    for (const x of view.intrusions ?? []) {
      if (x.overAt === 0 || seen.has(x.id)) continue;
      seen.add(x.id);
      took[x.from]! += x.taken;
      could[x.from]! += x.potential;
    }
    games.sweep();
    view = games.view(id);
  }
  const summary = view.summary ?? [];
  return { races, teams: summary.map((p) => p.team), winner: view.winner ?? -1, scores: summary.map((p) => p.score), moves, took, could };
}

function pct(n: number, d: number) {
  return d === 0 ? "  —  " : `${((100 * n) / d).toFixed(0).padStart(3)} %`;
}

/** Bots of each level against each other, any race: the stronger level should win. */
function levels(perPair: number, length: Length) {
  const random = rng(7);
  const names = ["Easy", "Normal", "Hard"];
  console.log(`\nBot levels, ${perPair} duels per pair, races at random:`);
  for (const [a, b] of [[0, 1], [1, 2], [0, 2]] as const) {
    let wins = 0;
    for (let k = 0; k < perPair; k++) {
      const o = playMatch([Math.floor(random() * 4), Math.floor(random() * 4)], length, random, [a, b]);
      if (o.winner === 0) wins++;
    }
    console.log(`${names[a]} beats ${names[b]} in ${pct(wins, perPair)} of the duels`);
  }
}

export function main() {
  if (process.argv[2] === "levels") return levels(Number(process.argv[3] ?? 40), Number(process.argv[4] ?? 0) as Length);
  const perPair = Number(process.argv[2] ?? 30);
  const length = Number(process.argv[3] ?? Length.Short) as Length;
  const random = rng(42);
  const wins = [0, 0, 0, 0], played = [0, 0, 0, 0], draws = [0];
  const matrix = raceNames.map(() => raceNames.map(() => ({ wins: 0, games: 0 })));
  const totals = raceNames.map(() => ({ score: 0, n: 0, moves: {} as Record<string, number>, took: 0, could: 0 }));
  const t0 = Date.now();
  for (let a = 0; a < 4; a++) {
    for (let b = 0; b < 4; b++) {
      for (let k = 0; k < perPair; k++) {
        const o = playMatch([a, b], length, random);
        for (const [seat, race] of [[0, a], [1, b]] as const) {
          played[race]!++;
          if (o.winner === seat) wins[race]!++;
          totals[race]!.score += o.scores[seat] ?? 0;
          totals[race]!.n++;
          totals[race]!.took += o.took[seat] ?? 0;
          totals[race]!.could += o.could[seat] ?? 0;
          for (const [m, c] of Object.entries(o.moves[seat]!)) totals[race]!.moves[m] = (totals[race]!.moves[m] ?? 0) + c;
        }
        if (o.winner === -1) draws[0]!++;
        if (a !== b) {
          matrix[a]![b]!.games++;
          if (o.winner === 0) matrix[a]![b]!.wins++;
        }
      }
    }
  }
  const lengthName = ["4 min", "8 min", "15 min"][length];
  console.log(`\n${perPair * 16} duels of ${lengthName} between bots, in ${((Date.now() - t0) / 1000).toFixed(1)} s (${draws[0]} draws)\n`);
  console.log("Win rate of the row against the column (mirror matches left out):");
  console.log(`          ${raceNames.map((n) => n.padStart(8)).join("")}`);
  raceNames.forEach((n, a) => console.log(`${n.padEnd(10)}${matrix[a]!.map((c, b) => (a === b ? "       ·" : pct(c.wins, c.games).padStart(8))).join("")}`));
  console.log("\nBy race, over all its matches:");
  const kinds = ["build", "upgrade", "hire", "useHero", `attack:${AttackKind.Rats}`, `attack:${AttackKind.Raid}`, `attack:${AttackKind.CaveIn}`, "attack:5:0", "attack:5:1", "attack:5:2", "guard", "chase", "mine"];
  console.log(`${"".padEnd(10)}${"wins".padStart(7)}${"gems".padStart(9)}${kinds.map((k) => k.replace("attack:5:0", "jaws").replace("attack:5:1", "glue").replace("attack:5:2", "bramble").replace("attack:0", "rats").replace("attack:1", "raids").replace("attack:2", "caveins").padStart(8)).join("")}${"took".padStart(9)}`);
  raceNames.forEach((n, r) => {
    const t = totals[r]!;
    const per = (k: string) => ((t.moves[k] ?? 0) / Math.max(1, t.n)).toFixed(1).padStart(8);
    console.log(`${n.padEnd(10)}${pct(wins[r]!, played[r]!).padStart(7)}${String(Math.round(t.score / Math.max(1, t.n) / 1000)).padStart(9)}${kinds.map(per).join("")}${pct(t.took, t.could).padStart(9)}`);
  });
  console.log("\n(moves are per match, chase in taps; gems is the average final hoard; took is what its attacks took of what they could, unchased)");
}

if (import.meta.url === `file://${process.argv[1]}`) main();
