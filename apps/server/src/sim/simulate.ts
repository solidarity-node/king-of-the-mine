// The balance simulator: plays thousands of matches
// between bots, with the real referee (game/) and the real brain (bot/),
// and reports who wins, race against race, and what each race does.
// Run it with `pnpm --filter @kingofthemine/server sim [matches] [length]`.
//
// Bots act at random moments, about every 1.5 s as in the server, and each
// one, like a player, taps the crystal at its own pace (92 to 100 % of the
// limit, or its level's pace) and reacts at its own speed: so that a small
// edge shows as a win rate, not as a certain win.

import {
  AttackKind,
  BotLevel,
  Building,
  Format,
  Hero,
  Length,
  type Race,
  heroName,
  type MatchView,
  type Move,
} from "@kingofthemine/core";
import { Games, type GameStore } from "../game/games.ts";
import { decide, heroPlan, type BotStyle } from "../bots/brain.ts";
import { toMoves } from "../bots/pool.ts";
import { storyCheck, storyReport } from "./story.ts";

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
  /** The path each seat took at each fork, by Fork: 0 for none. */
  paths: number[][];
}

/**
 * Traps and Guard posts, as each level uses them; SIM_TRAPS=0 or SIM_GUARDS=0
 * takes them from every bot. SIM_PATHS=random makes each bot take its paths
 * at random, to compare the paths themselves rather than the bot's choice;
 * SIM_PATHS=0 takes none.
 */
export const options = {
  traps: process.env.SIM_TRAPS !== "0",
  guards: process.env.SIM_GUARDS !== "0",
  randomPaths: process.env.SIM_PATHS === "random",
  noPaths: process.env.SIM_PATHS === "0",
  /** SIM_PATHS=-1,1,-1: the same paths for every bot, by Fork. */
  forcedPaths: /^-?\d,-?\d,-?\d$/.test(process.env.SIM_PATHS ?? "")
    ? process.env.SIM_PATHS!.split(",").map(Number)
    : null,
};

/** Plays one match between bots of the given races (seats in order, teams 0, 1, 0, 1… by halves). */
export function playMatch(
  races: Race[],
  length: Length,
  random: () => number,
  levels?: BotLevel[],
  seatStyles?: Array<Partial<BotStyle>>,
): MatchOutcome {
  let now = 1_000_000;
  const store: GameStore = { load: () => null, save: () => undefined };
  const games = new Games(store, () => now);
  const format = races.length === 4 ? Format.Teams : Format.Duel;
  const addresses = races.map((_, i) => `bot${i}`);
  for (const [i, address] of addresses.entries()) games.player(address, true, `Bot ${i}`);
  const perTeam = races.length / 2;
  const id = games.create(addresses[0]!, format, length, races[0]!);
  for (let i = 1; i < races.length; i++) games.join(id, addresses[i]!, races[i]!, i < perTeam ? 0 : 1);
  const moves = races.map(() => ({}) as Record<string, number>);
  // With levels, the level sets the pace of tapping.
  const tapping = races.map(() => (levels ? 1 : 0.92 + 0.08 * random()));
  const reacting = races.map(() => 0.45 + 0.35 * random());
  // Without levels, each bot gets a player's reflexes: it notices intruders 1 to 3.5 s after they land, and taps 8 to 14 of them a turn (6 taps a second).
  const reflexes = races.map(() => ({
    ...(levels ? {} : { react: 1 + 2.5 * random(), chase: 8 + 2 * Math.floor(4 * random()) }),
    ...(options.traps ? {} : { traps: false }),
    ...(options.guards ? {} : { guards: false }),
    ...(options.randomPaths ? { paths: [0, 1, 2].map(() => 1 + Math.floor(random() * 2)) } : {}),
    ...(options.noPaths ? { paths: [-1, -1, -1] } : {}),
    ...(options.forcedPaths ? { paths: options.forcedPaths } : {}),
  }));
  for (const [i, style] of (seatStyles ?? []).entries()) Object.assign(reflexes[i]!, style);
  let view: MatchView = games.view(id);
  const end = () => view.endAt + view.mineGrace + 1;
  const seen = new Set<number>();
  const took = races.map(() => 0),
    could = races.map(() => 0);
  const paths = races.map(() => [0, 0, 0]);
  while (view.status !== "settled" && now <= end() + 5) {
    now++;
    view = games.view(id);
    for (let i = 0; i < races.length; i++) {
      if (random() > reacting[i]!) continue;
      const botView = games.view(id);
      const me = botView.players?.find((p) => p.seat === i);
      if (!me) continue;
      const action = decide(botView, me, levels?.[i] ?? BotLevel.Hard, reflexes[i]);
      if (action.kind === "mine") action.gems = Math.max(1000, Math.floor(action.gems * tapping[i]!));
      const list = toMoves(action);
      if (list.length === 0) continue;
      try {
        games.play(id, addresses[i]!, list.slice(0, 16));
        for (const move of list) {
          if (move.kind === "path") paths[i]![move.fork] = move.path;
          const key = moveKey(move);
          moves[i]![key] = (moves[i]![key] ?? 0) + (move.kind === "chase" ? move.hits : 1);
        }
      } catch {
        // refused: the bot tries again later
      }
    }
    // What each intrusion took, once it is over (the view keeps it a few seconds).
    for (const intrusion of view.intrusions ?? []) {
      if (intrusion.overAt === 0 || seen.has(intrusion.id)) continue;
      seen.add(intrusion.id);
      took[intrusion.from]! += intrusion.taken;
      could[intrusion.from]! += intrusion.potential;
    }
    games.sweep();
    view = games.view(id);
  }
  const summary = view.summary ?? [];
  return {
    races,
    teams: summary.map((p) => p.team),
    winner: view.winner ?? -1,
    scores: summary.map((p) => p.score),
    moves,
    took,
    could,
    paths,
  };
}

/** How a move counts in MatchOutcome.moves: an attack by kind (a trap by setting), a Guard post apart, the others by kind. */
function moveKey(move: Move): string {
  if (move.kind === "attack") {
    const setting = move.attack === AttackKind.Trap ? `:${move.setting ?? 0}` : "";
    return `attack:${move.attack}${setting}`;
  }
  if (move.kind === "build" && move.building === Building.GuardPost) return "guard";
  return move.kind;
}

function pct(n: number, d: number) {
  return d === 0 ? "  —  " : `${((100 * n) / d).toFixed(0).padStart(3)} %`;
}

/** Bots of each level against each other, any race: the stronger level should win. */
function levels(perPair: number, length: Length) {
  const random = rng(7);
  const names = ["Easy", "Normal", "Hard"];
  console.log(`\nBot levels, ${perPair} duels per pair, races at random:`);
  for (const [a, b] of [
    [0, 1],
    [1, 2],
    [0, 2],
  ] as const) {
    let wins = 0;
    for (let k = 0; k < perPair; k++) {
      const o = playMatch([Math.floor(random() * 4), Math.floor(random() * 4)], length, random, [a, b]);
      if (o.winner === 0) wins++;
    }
    console.log(`${names[a]} beats ${names[b]} in ${pct(wins, perPair)} of the duels`);
  }
}

export function main() {
  if (process.argv[2] === "levels")
    return levels(Number(process.argv[3] ?? 40), Number(process.argv[4] ?? 0) as Length);
  if (process.argv[2] === "story" && process.argv[3] === "check") {
    // sim story check [runs] [levels, as 5 or 13-16 or 1,4,9]
    const only = process.argv[5]
      ? new Set(
          process.argv[5].split(",").flatMap((r) => {
            const [a, b] = r.split("-").map(Number);
            return Array.from({ length: (b ?? a!) - a! + 1 }, (_, i) => a! + i);
          }),
        )
      : undefined;
    if (!storyCheck(Number(process.argv[4] ?? 40), undefined, only)) process.exitCode = 1;
    return;
  }
  if (process.argv[2] === "story") return storyReport(Number(process.argv[3] ?? 40), rng(11));
  if (process.argv[2] === "heroes")
    return heroDuels(Number(process.argv[3] ?? 20), Number(process.argv[4] ?? 0) as Length);
  const perPair = Number(process.argv[2] ?? 30);
  const length = Number(process.argv[3] ?? Length.Short) as Length;
  const random = rng(42);
  const wins = [0, 0, 0, 0],
    played = [0, 0, 0, 0],
    draws = [0];
  const matrix = raceNames.map(() => raceNames.map(() => ({ wins: 0, games: 0 })));
  const totals = raceNames.map(() => ({ score: 0, n: 0, moves: {} as Record<string, number>, took: 0, could: 0 }));
  // By fork, then path: how many bots took it, and its wins when the two bots took different paths there.
  const paths = pathNames.map((names) => names.map(() => ({ taken: 0, duels: 0, wins: 0 })));
  const t0 = Date.now();
  for (let a = 0; a < 4; a++) {
    for (let b = 0; b < 4; b++) {
      for (let k = 0; k < perPair; k++) {
        const o = playMatch([a, b], length, random);
        for (const [seat, race] of [
          [0, a],
          [1, b],
        ] as const) {
          played[race]!++;
          if (o.winner === seat) wins[race]!++;
          totals[race]!.score += o.scores[seat] ?? 0;
          totals[race]!.n++;
          totals[race]!.took += o.took[seat] ?? 0;
          totals[race]!.could += o.could[seat] ?? 0;
          for (const [m, c] of Object.entries(o.moves[seat]!))
            totals[race]!.moves[m] = (totals[race]!.moves[m] ?? 0) + c;
        }
        if (o.winner === -1) draws[0]!++;
        pathNames.forEach((_, f) => {
          const [p0 = 0, p1 = 0] = [o.paths[0]?.[f], o.paths[1]?.[f]];
          for (const p of [p0, p1]) if (p > 0) paths[f]![p - 1]!.taken++;
          if (p0 > 0 && p1 > 0 && p0 !== p1) {
            for (const [seat, p] of [
              [0, p0],
              [1, p1],
            ] as const) {
              paths[f]![p - 1]!.duels++;
              if (o.winner === seat) paths[f]![p - 1]!.wins++;
            }
          }
        });
        if (a !== b) {
          matrix[a]![b]!.games++;
          if (o.winner === 0) matrix[a]![b]!.wins++;
        }
      }
    }
  }
  const lengthName = lengthNames[length];
  console.log(
    `\n${perPair * 16} duels of ${lengthName} between bots, in ${((Date.now() - t0) / 1000).toFixed(1)} s (${draws[0]} draws)\n`,
  );
  console.log("Win rate of the row against the column (mirror matches left out):");
  console.log(`          ${raceNames.map((n) => n.padStart(8)).join("")}`);
  for (const [a, n] of raceNames.entries())
    console.log(
      `${n.padEnd(10)}${matrix[a]!.map((c, b) => (a === b ? "       ·" : pct(c.wins, c.games).padStart(8))).join("")}`,
    );
  console.log("\nBy race, over all its matches:");
  const kinds = [
    "build",
    "upgrade",
    "hire",
    "useHero",
    `attack:${AttackKind.Rats}`,
    `attack:${AttackKind.Raid}`,
    `attack:${AttackKind.CaveIn}`,
    "attack:5:0",
    "attack:5:1",
    "attack:5:2",
    "guard",
    "chase",
    "mine",
  ];
  console.log(
    `${"".padEnd(10)}${"wins".padStart(7)}${"gems".padStart(9)}${kinds.map((k) => k.replace("attack:5:0", "jaws").replace("attack:5:1", "glue").replace("attack:5:2", "bramble").replace("attack:0", "rats").replace("attack:1", "raids").replace("attack:2", "caveins").padStart(8)).join("")}${"took".padStart(9)}`,
  );
  raceNames.forEach((n, r) => {
    const t = totals[r]!;
    const per = (k: string) => ((t.moves[k] ?? 0) / Math.max(1, t.n)).toFixed(1).padStart(8);
    console.log(
      `${n.padEnd(10)}${pct(wins[r]!, played[r]!).padStart(7)}${String(Math.round(t.score / Math.max(1, t.n) / 1000)).padStart(9)}${kinds.map(per).join("")}${pct(t.took, t.could).padStart(9)}`,
    );
  });
  console.log(
    "\n(moves are per match, chase in taps; gems is the average final hoard; took is what its attacks took of what they could, unchased)",
  );
  console.log(
    `\nPaths${options.randomPaths ? ", taken at random" : ""} (taken: share of the bots; wins: when the two bots took different paths at that fork):`,
  );
  for (const [f, names] of pathNames.entries()) {
    for (const [p, name] of names.entries()) {
      const path = paths[f]![p]!;
      console.log(
        `${name.padEnd(16)}taken ${pct(path.taken, perPair * 32)}   wins ${pct(path.wins, path.duels)} of ${path.duels}`,
      );
    }
  }
}

const lengthNames = ["3 min", "5 min", "15 min"];

/**
 * Each hero against each other one: in every duel, each bot hires only its
 * hero (or, with SIM_HEROES=plan, that hero first and then its race's plan);
 * races at random. A hero's win rate says what it is worth.
 */
function heroDuels(perPair: number, length: Length) {
  const random = rng(5);
  const all = [Hero.Foreman, Hero.Engineer, Hero.RatTamer, Hero.Pilferer, Hero.Sentinel, Hero.FerretBreeder];
  // SIM_HEROES=plan: the hero first, then the race's plan; otherwise that hero alone, to weigh it on its own.
  const plan = (race: Race, first: Hero) =>
    process.env.SIM_HEROES === "plan" ? [first, ...heroPlan[race].filter((h) => h !== first)].slice(0, 3) : [first];
  const wins = all.map(() => 0),
    games = all.map(() => 0),
    used = all.map(() => 0);
  const matrix = all.map(() => all.map(() => ({ wins: 0, games: 0 })));
  const t0 = Date.now();
  for (const a of all) {
    for (const b of all) {
      if (a === b) continue;
      for (let k = 0; k < perPair; k++) {
        const races = [Math.floor(random() * 4), Math.floor(random() * 4)] as Race[];
        const o = playMatch(races, length, random, undefined, [
          { hireOrder: plan(races[0]!, a) },
          { hireOrder: plan(races[1]!, b) },
        ]);
        for (const [seat, h] of [
          [0, a],
          [1, b],
        ] as const) {
          games[h]!++;
          used[h]! += o.moves[seat]?.useHero ?? 0;
          if (o.winner === seat) wins[h]!++;
        }
        matrix[a]![b]!.games++;
        if (o.winner === 0) matrix[a]![b]!.wins++;
      }
    }
  }
  const short = (h: Hero) =>
    heroName[h]
      .split(" ")
      .map((w) => w.slice(0, 4))
      .join("")
      .padStart(9);
  console.log(
    `\n${perPair * 30} duels of ${lengthNames[length]}, each bot hiring the hero shown${process.env.SIM_HEROES === "plan" ? " first" : " alone"}, in ${((Date.now() - t0) / 1000).toFixed(1)} s\n`,
  );
  console.log("Win rate of the row's hero against the column's:");
  console.log(`${"".padEnd(16)}${all.map(short).join("")}`);
  for (const a of all)
    console.log(
      `${heroName[a].padEnd(16)}${all.map((b) => (a === b ? "        ·" : pct(matrix[a]![b]!.wins, matrix[a]![b]!.games).padStart(9))).join("")}`,
    );
  console.log(`\nBy hero, hired ${process.env.SIM_HEROES === "plan" ? "first" : "alone"}:`);
  for (const h of all)
    console.log(
      `${heroName[h].padEnd(16)}wins ${pct(wins[h]!, games[h]!)}   actives used ${(used[h]! / Math.max(1, games[h]!)).toFixed(1)} a match (all heroes)`,
    );
}

const pathNames = [
  ["Deep Veins", "Cheap Picks"],
  ["Golden Pick", "Steady Hand"],
  ["Sharp Instinct", "Final Rush"],
];

if (import.meta.url === `file://${process.argv[1]}`) main();
