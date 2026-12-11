// The balance simulator: plays thousands of matches
// between bots, with the real referee (game/) and the real brain (bot/),
// and reports who wins, race against race, and what each race does.
// Run it with `pnpm --filter @kingofthemine/server sim [matches] [length]`;
// `sim human [duels] [length]` plays people (a beginner, a player who knows
// the game: see `people`) against each bot level, and says when they first
// buy each thing.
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
import { decide, heroPlan, remember, type BotMemory, type BotStyle } from "../bots/brain.ts";
import { toMoves } from "../bots/pool.ts";
import { storyCheck, storyReport } from "./story.ts";

const raceNames = ["Gnome", "Goblin", "Dwarf", "Sprite"];

/** A small seeded random generator, so that a run can be repeated. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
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
  /** When each seat first bought each thing, in seconds from the start: "build:2" for a Mine Shaft, "upgrade:1" for the Instinct, "hire". */
  firstAt: Array<Record<string, number>>;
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
  const firstAt = races.map(() => ({}) as Record<string, number>);
  const memories = races.map((): BotMemory => ({}));
  while (view.status !== "settled" && now <= end() + 5) {
    now++;
    view = games.view(id);
    for (let i = 0; i < races.length; i++) {
      if (random() > reacting[i]!) continue;
      const botView = games.view(id);
      const me = botView.players?.find((seatView) => seatView.seat === i);
      if (!me) continue;
      const action = decide(botView, me, levels?.[i] ?? BotLevel.Hard, reflexes[i], memories[i]);
      if (action.kind === "mine") action.gems = Math.max(1000, Math.floor(action.gems * tapping[i]!));
      const list = toMoves(action);
      if (list.length === 0) continue;
      try {
        games.play(id, addresses[i]!, list.slice(0, 16));
        remember(memories[i]!, action, now);
        for (const move of list) {
          if (move.kind === "path") paths[i]![move.fork] = move.path;
          const key = moveKey(move);
          moves[i]![key] = (moves[i]![key] ?? 0) + (move.kind === "chase" ? move.hits : 1);
          const bought = purchaseKey(move);
          if (bought) firstAt[i]![bought] ??= now - view.startAt;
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
    teams: summary.map((line) => line.team),
    winner: view.winner ?? -1,
    scores: summary.map((line) => line.score),
    moves,
    took,
    could,
    paths,
    firstAt,
  };
}

/** What a move buys, for MatchOutcome.firstAt: a building or a tap upgrade by kind, a hero; null for the rest. */
function purchaseKey(move: Move): string | null {
  if (move.kind === "build") return `build:${move.building}`;
  if (move.kind === "upgrade") return `upgrade:${move.upgrade}`;
  if (move.kind === "hire") return "hire";
  return null;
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

function pct(part: number, whole: number) {
  return whole === 0 ? "  —  " : `${((100 * part) / whole).toFixed(0).padStart(3)} %`;
}

/** Bots of each level against each other, any race: the stronger level should win. */
function levels(perPair: number, length: Length) {
  const random = rng(7);
  const names = ["Easy", "Normal", "Hard"];
  console.log(`\nBot levels, ${perPair} duels per pair, races at random:`);
  for (const [firstRace, secondRace] of [
    [0, 1],
    [1, 2],
    [0, 2],
  ] as const) {
    let wins = 0;
    for (let run = 0; run < perPair; run++) {
      const outcome = playMatch([Math.floor(random() * 4), Math.floor(random() * 4)], length, random, [
        firstRace,
        secondRace,
      ]);
      if (outcome.winner === 0) wins++;
    }
    console.log(`${names[firstRace]} beats ${names[secondRace]} in ${pct(wins, perPair)} of the duels`);
  }
}

/**
 * People, the reference of the balance: how fast they tap, how often they
 * look at the shop, how fast they see intruders and how much they dare.
 * A beginner taps 1.5 times a second and looks at the shop every 12 s; a
 * player who knows the game, 2.5 times and every 6 s. They play with the
 * brain's choices, at their own pace.
 */
export const people: Array<{ name: string; style: Partial<BotStyle> }> = [
  {
    name: "beginner",
    style: {
      tapping: 0.25,
      shopEvery: 12,
      react: 4,
      chase: 6,
      answers: 0.4,
      margin: 3,
      calmFor: 60,
      heroes: 1,
      levels: false,
      troll: 0.35,
      traps: false,
      guards: false,
    },
  },
  {
    name: "player",
    style: {
      tapping: 0.42,
      shopEvery: 6,
      react: 2.5,
      chase: 10,
      answers: 0.7,
      margin: 2,
      calmFor: 20,
      heroes: 2,
      levels: true,
      troll: 0.6,
      traps: true,
      guards: true,
    },
  },
];

/** What each person buys, and when, and how often they beat bots of each level; races at random. */
function humans(perLevel: number, length: Length) {
  const random = rng(13);
  const levelNames = ["Easy", "Normal", "Hard"];
  const things: Array<[string, string]> = [
    ["upgrade:0", "Pickaxe"],
    ["build:1", "Prospector"],
    ["build:2", "Mine Shaft"],
    ["upgrade:1", "Instinct"],
    ["hire", "Hero"],
    ["build:3", "Forge"],
  ];
  console.log(`\nPeople against bots, ${perLevel} duels of ${lengthNames[length]} per level, races at random:`);
  for (const person of people) {
    const wins: number[] = [];
    const firsts = things.map(() => ({ sum: 0, n: 0 }));
    let score = 0;
    for (const level of [BotLevel.Easy, BotLevel.Normal, BotLevel.Hard]) {
      let won = 0;
      for (let run = 0; run < perLevel; run++) {
        const races = [Math.floor(random() * 4), Math.floor(random() * 4)] as Race[];
        const outcome = playMatch(races, length, random, [BotLevel.Hard, level], [person.style]);
        if (outcome.winner === 0) won++;
        score += outcome.scores[0] ?? 0;
        things.forEach(([key], i) => {
          const at = outcome.firstAt[0]?.[key];
          if (at !== undefined) {
            firsts[i]!.sum += at;
            firsts[i]!.n++;
          }
        });
      }
      wins.push(won);
    }
    const games = 3 * perLevel;
    const when = (i: number) => {
      const { sum, n } = firsts[i]!;
      if (n === 0) return "never";
      const at = Math.round(sum / n);
      return `${Math.floor(at / 60)}:${String(at % 60).padStart(2, "0")}${n < games ? ` (${Math.round((100 * n) / games)} %)` : ""}`;
    };
    console.log(
      `${person.name.padEnd(9)} wins ${levelNames.map((name, i) => `${name} ${pct(wins[i]!, perLevel).trim()}`).join(", ")}; score ${Math.round(score / games / 1000)}`,
    );
    console.log(`${"".padEnd(9)} first ${things.map(([, name], i) => `${name} ${when(i)}`).join(", ")}`);
  }
}

export function main() {
  if (process.argv[2] === "human") {
    return humans(Number(process.argv[3] ?? 40), Number(process.argv[4] ?? 0) as Length);
  }
  if (process.argv[2] === "levels") {
    return levels(Number(process.argv[3] ?? 40), Number(process.argv[4] ?? 0) as Length);
  }
  if (process.argv[2] === "story" && process.argv[3] === "check") {
    // sim story check [runs] [levels, as 5 or 13-16 or 1,4,9]
    const only = process.argv[5]
      ? new Set(
          process.argv[5].split(",").flatMap((pair) => {
            const [firstRace, secondRace] = pair.split("-").map(Number);
            return Array.from({ length: (secondRace ?? firstRace!) - firstRace! + 1 }, (_, i) => firstRace! + i);
          }),
        )
      : undefined;
    if (!storyCheck(Number(process.argv[4] ?? 40), undefined, only)) process.exitCode = 1;
    return;
  }
  if (process.argv[2] === "story") return storyReport(Number(process.argv[3] ?? 40), rng(11));
  if (process.argv[2] === "heroes") {
    return heroDuels(Number(process.argv[3] ?? 20), Number(process.argv[4] ?? 0) as Length);
  }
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
  for (let firstRace = 0; firstRace < 4; firstRace++) {
    for (let secondRace = 0; secondRace < 4; secondRace++) {
      for (let run = 0; run < perPair; run++) {
        const outcome = playMatch([firstRace, secondRace], length, random);
        for (const [seat, race] of [
          [0, firstRace],
          [1, secondRace],
        ] as const) {
          played[race]!++;
          if (outcome.winner === seat) wins[race]!++;
          totals[race]!.score += outcome.scores[seat] ?? 0;
          totals[race]!.n++;
          totals[race]!.took += outcome.took[seat] ?? 0;
          totals[race]!.could += outcome.could[seat] ?? 0;
          for (const [move, count] of Object.entries(outcome.moves[seat]!)) {
            totals[race]!.moves[move] = (totals[race]!.moves[move] ?? 0) + count;
          }
        }
        if (outcome.winner === -1) draws[0]!++;
        pathNames.forEach((_, fork) => {
          const [p0 = 0, p1 = 0] = [outcome.paths[0]?.[fork], outcome.paths[1]?.[fork]];
          for (const path of [p0, p1]) {
            if (path > 0) paths[fork]![path - 1]!.taken++;
          }
          if (p0 > 0 && p1 > 0 && p0 !== p1) {
            for (const [seat, path] of [
              [0, p0],
              [1, p1],
            ] as const) {
              paths[fork]![path - 1]!.duels++;
              if (outcome.winner === seat) paths[fork]![path - 1]!.wins++;
            }
          }
        });
        if (firstRace !== secondRace) {
          matrix[firstRace]![secondRace]!.games++;
          if (outcome.winner === 0) matrix[firstRace]![secondRace]!.wins++;
        }
      }
    }
  }
  const lengthName = lengthNames[length];
  console.log(
    `\n${perPair * 16} duels of ${lengthName} between bots, in ${((Date.now() - t0) / 1000).toFixed(1)} s (${draws[0]} draws)\n`,
  );
  console.log("Win rate of the row against the column (mirror matches left out):");
  console.log(`          ${raceNames.map((raceName) => raceName.padStart(8)).join("")}`);
  for (const [row, raceName] of raceNames.entries()) {
    console.log(
      `${raceName.padEnd(10)}${matrix[row]!.map((cell, column) => (row === column ? "       ·" : pct(cell.wins, cell.games).padStart(8))).join("")}`,
    );
  }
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
    `${"".padEnd(10)}${"wins".padStart(7)}${"gems".padStart(9)}${kinds.map((kind) => kind.replace("attack:5:0", "jaws").replace("attack:5:1", "glue").replace("attack:5:2", "bramble").replace("attack:0", "rats").replace("attack:1", "raids").replace("attack:2", "caveins").padStart(8)).join("")}${"took".padStart(9)}`,
  );
  raceNames.forEach((raceName, race) => {
    const total = totals[race]!;
    const per = (kind: string) => ((total.moves[kind] ?? 0) / Math.max(1, total.n)).toFixed(1).padStart(8);
    console.log(
      `${raceName.padEnd(10)}${pct(wins[race]!, played[race]!).padStart(7)}${String(Math.round(total.score / Math.max(1, total.n) / 1000)).padStart(9)}${kinds.map(per).join("")}${pct(total.took, total.could).padStart(9)}`,
    );
  });
  console.log(
    "\n(moves are per match, chase in taps; gems is the average final hoard; took is what its attacks took of what they could, unchased)",
  );
  console.log(
    `\nPaths${options.randomPaths ? ", taken at random" : ""} (taken: share of the bots; wins: when the two bots took different paths at that fork):`,
  );
  for (const [fork, names] of pathNames.entries()) {
    for (const [pathIndex, name] of names.entries()) {
      const path = paths[fork]![pathIndex]!;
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
    process.env.SIM_HEROES === "plan"
      ? [first, ...heroPlan[race].filter((hero) => hero !== first)].slice(0, 3)
      : [first];
  const wins = all.map(() => 0),
    games = all.map(() => 0),
    used = all.map(() => 0);
  const matrix = all.map(() => all.map(() => ({ wins: 0, games: 0 })));
  const t0 = Date.now();
  for (const firstHero of all) {
    for (const secondHero of all) {
      if (firstHero === secondHero) continue;
      for (let run = 0; run < perPair; run++) {
        const races = [Math.floor(random() * 4), Math.floor(random() * 4)] as Race[];
        const outcome = playMatch(races, length, random, undefined, [
          { hireOrder: plan(races[0]!, firstHero) },
          { hireOrder: plan(races[1]!, secondHero) },
        ]);
        for (const [seat, hero] of [
          [0, firstHero],
          [1, secondHero],
        ] as const) {
          games[hero]!++;
          used[hero]! += outcome.moves[seat]?.useHero ?? 0;
          if (outcome.winner === seat) wins[hero]!++;
        }
        matrix[firstHero]![secondHero]!.games++;
        if (outcome.winner === 0) matrix[firstHero]![secondHero]!.wins++;
      }
    }
  }
  const short = (hero: Hero) =>
    heroName[hero]
      .split(" ")
      .map((word) => word.slice(0, 4))
      .join("")
      .padStart(9);
  console.log(
    `\n${perPair * 30} duels of ${lengthNames[length]}, each bot hiring the hero shown${process.env.SIM_HEROES === "plan" ? " first" : " alone"}, in ${((Date.now() - t0) / 1000).toFixed(1)} s\n`,
  );
  console.log("Win rate of the row's hero against the column's:");
  console.log(`${"".padEnd(16)}${all.map(short).join("")}`);
  for (const row of all) {
    console.log(
      `${heroName[row].padEnd(16)}${all.map((column) => (row === column ? "        ·" : pct(matrix[row]![column]!.wins, matrix[row]![column]!.games).padStart(9))).join("")}`,
    );
  }
  console.log(`\nBy hero, hired ${process.env.SIM_HEROES === "plan" ? "first" : "alone"}:`);
  for (const hero of all) {
    console.log(
      `${heroName[hero].padEnd(16)}wins ${pct(wins[hero]!, games[hero]!)}   actives used ${(used[hero]! / Math.max(1, games[hero]!)).toFixed(1)} a match (all heroes)`,
    );
  }
}

const pathNames = [
  ["Deep Veins", "Cheap Picks"],
  ["Golden Pick", "Steady Hand"],
  ["Sharp Instinct", "Final Rush"],
];

if (import.meta.url === `file://${process.argv[1]}`) main();
