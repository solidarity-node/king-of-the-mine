// The story levels in the simulator: each level is
// played many times by a bot set up like a human player, against the
// level's own bot, with the real referee. It reports how often a level is
// cleared and with how many stars, for two players: a casual one and a
// skilled one. Run it with `pnpm --filter @kingofthemine/server sim story [runs]`.

import {
  AnyRace,
  BotLevel,
  Building,
  Goal,
  NoGoal,
  Race,
  type LevelDef,
  type MatchView,
  type SeatView,
} from "@kingofthemine/core";
import { decide, type BotAction, type BotStyle } from "../bot/brain.ts";
import { toMoves } from "../bot/pool.ts";
import { seedLevels } from "../progress/campaign.ts";
import { Games, type GameStore } from "../game/games.ts";

export interface Profile {
  name: string;
  /** How often the player acts in a second, and its style: how fast it taps and reacts, and how much it dares. */
  acts: number;
  style: (random: () => number) => Partial<BotStyle>;
}

export const profiles: Profile[] = [
  {
    name: "casual",
    acts: 0.5,
    style: (random) => ({
      tapping: 0.6,
      react: 2 + 2 * random(),
      chase: 6 + 2 * Math.floor(3 * random()),
      answers: 0.7,
      calmFor: 30,
      margin: 2,
      heroes: 1,
      levels: false,
      troll: 0.5,
      traps: true,
      guards: true,
    }),
  },
  {
    name: "skilled",
    acts: 0.75,
    style: (random) => ({
      tapping: 0.9,
      react: 0.8 + 1.2 * random(),
      chase: 12 + 2 * Math.floor(3 * random()),
      answers: 0.95,
      calmFor: 15,
      margin: 1.6,
      heroes: 3,
      levels: true,
      troll: 0.8,
      traps: true,
      guards: true,
    }),
  },
];

/** A player who knows the goal leans on it: every troll hit for a level about trolls, every raid answered for a level about raids, every intruder chased for a level about chasing, even when the taps would mine more. Both goals count. */
function forGoal(def: LevelDef): Partial<BotStyle> {
  const lean = (goal: Goal): Partial<BotStyle> => {
    if (goal === Goal.Trolls) return { troll: 1 };
    if (goal === Goal.Chase) return { answers: 1, chaseAll: true };
    if (goal === Goal.RaidLoss) return { answers: 1 };
    if (goal === Goal.WinWithHero) return { heroes: 1 };
    return {};
  };
  return { ...lean(def.goal), ...(def.goal2 !== undefined && def.goal2 !== NoGoal ? lean(def.goal2) : {}) };
}

/** The Prospectors a level's goal asks for, its first or its second; 0 when neither is about them. */
function prospectorsWanted(def: LevelDef): number {
  if (def.goal === Goal.Prospectors) return def.target;
  if (def.goal2 === Goal.Prospectors) return def.target2;
  return 0;
}

/**
 * What a player who knows the level does first: where only Guard posts
 * chase (NoChase), a Guard post as soon as they can pay it; in a level about
 * Prospectors (first or second goal), the next Prospector.
 */
function goalMove(def: LevelDef, v: MatchView, me: SeatView): BotAction | null {
  if (v.status !== "running") return null;
  const guardCost = me.nextCost[Building.GuardPost] ?? 0;
  if (
    me.allowed?.chase === false &&
    (me.buildings[Building.GuardPost] ?? 0) === 0 &&
    guardCost > 0 &&
    me.stock >= guardCost
  )
    return { kind: "build", building: Building.GuardPost };
  if ((me.buildings[Building.Prospector] ?? 0) >= prospectorsWanted(def)) return null;
  const cost = me.nextCost[Building.Prospector] ?? 0;
  return cost > 0 && me.stock >= cost && v.status === "running"
    ? { kind: "build", building: Building.Prospector }
    : null;
}

/** The races a level lets the player play: the one it imposes, or all four. */
export const racesOf = (def: LevelDef): Race[] =>
  def.you !== undefined && def.you !== AnyRace ? [def.you as Race] : [Race.Gnome, Race.Goblin, Race.Dwarf, Race.Sprite];

export interface LevelRun {
  cleared: boolean;
  stars: number;
  hoard: number;
  value: number;
  /** The second goal's value, 0 without one. */
  value2: number;
  won: boolean;
}

/** Plays level `def` once: the player in seat 0, the level's bot in seat 1; the race the level imposes, if any, over `race`. */
export function playLevel(def: LevelDef, profile: Profile, race: Race, random: () => number): LevelRun {
  if (def.you !== undefined && def.you !== AnyRace) race = def.you as Race;
  let now = 1_000_000;
  const store: GameStore = { load: () => null, save: () => undefined };
  const games = new Games(store, () => now);
  games.player("player", false, "Player");
  games.player("bot", true, "Bot");
  const id = games.createLevel("player", race, def);
  games.join(id, "bot", def.race as Race, -1);
  const style = { ...profile.style(random), ...forGoal(def) };
  const seats: Array<{ address: string; level: BotLevel; tweak?: Partial<BotStyle>; acts: number }> = [
    { address: "player", level: BotLevel.Normal, tweak: style, acts: profile.acts },
    { address: "bot", level: def.bot as BotLevel, acts: 0.67 },
  ];
  const end = () => games.view(id).endAt + 15;
  while (games.view(id).status !== "settled" && now < end() + 5) {
    now++;
    for (const [i, s] of seats.entries()) {
      if (random() > s.acts) continue;
      const botView = games.view(id);
      const me = botView.players?.find((p) => p.seat === i);
      if (!me) continue;
      try {
        const action = (i === 0 ? goalMove(def, botView, me) : null) ?? decide(botView, me, s.level, s.tweak);
        games.play(id, s.address, toMoves(action).slice(0, 16));
      } catch {
        // refused: it tries something else later
      }
    }
    games.sweep();
  }
  const m = games.match(id);
  const r = m.level?.result ?? { cleared: false, stars: 0, hoard: 0, value: 0 };
  return {
    cleared: r.cleared,
    stars: r.stars,
    hoard: r.hoard,
    value: r.value,
    value2: ("value2" in r ? r.value2 : 0) ?? 0,
    won: m.winner === 0,
  };
}

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The floors that keep the story playable: each level cleared by a
 * casual player at least 30 % of the time, and by a skilled one 85 %, with
 * every race it allows; the last level, the final boss, 10 % for a casual
 * player.
 */
export const floors = { casual: 0.3, skilled: 0.85, finalCasual: 0.1 };

export interface LevelCheck {
  n: number;
  name: string;
  /** By profile (casual, skilled), then race allowed: the share of runs cleared. */
  clears: Array<Array<{ race: Race; rate: number }>>;
  /** By profile: the hoards at the end, sorted (MG), for the stars. */
  hoards: number[][];
  ok: boolean;
}

/**
 * Plays one level `runs` times per race and profile, each with its own
 * seed, so that a level gives the same result alone or with the others.
 */
export function checkLevel(def: LevelDef, runs: number, last: boolean): LevelCheck {
  const clears = profiles.map((profile, p) =>
    racesOf(def).map((race) => {
      const random = rng(1_000 * def.n + 10 * race + p);
      let n = 0;
      for (let k = 0; k < runs; k++) if (playLevel(def, profile, race, random).cleared) n++;
      return { race, rate: n / runs };
    }),
  );
  const hoards = profiles.map((profile, p) => {
    const random = rng(7 + 1_000 * def.n + p);
    return Array.from({ length: runs }, (_, k) => playLevel(def, profile, (k % 4) as Race, random).hoard).sort(
      (a, b) => a - b,
    );
  });
  const floor = [last ? floors.finalCasual : floors.casual, floors.skilled];
  const ok = clears.every((byRace, p) => byRace.every((c) => c.rate >= floor[p]!));
  return { n: def.n, name: def.name, clears, hoards, ok };
}

/**
 * The feasibility check: every level of `levels` (the numbers in
 * `only`, or all), `runs` times per race and profile. Prints one line per
 * level and returns whether every level holds its floors.
 */
export function storyCheck(runs: number, levels: LevelDef[] = seedLevels, only?: Set<number>): boolean {
  const lastN = Math.max(...levels.map((l) => l.n));
  const names = ["Gno", "Gob", "Dwa", "Spr"];
  console.log(
    `Story check: ${runs} runs per race and player; floors casual ${floors.casual * 100} % (last level ${floors.finalCasual * 100} %), skilled ${floors.skilled * 100} %.`,
  );
  console.log(`${"level".padEnd(26)}${"casual".padEnd(33)}${"skilled".padEnd(33)}hoard p50 casual/skilled · stars`);
  let all = true;
  for (const def of levels) {
    if (only && !only.has(def.n)) continue;
    const c = checkLevel(def, runs, def.n === lastN);
    all &&= c.ok;
    const cell = (p: number) =>
      c.clears[p]!.map((x) => `${names[x.race]} ${String(Math.round(100 * x.rate)).padStart(3)}`).join(" ");
    const p50 = (p: number) => Math.round(c.hoards[p]![Math.floor(c.hoards[p]!.length / 2)]! / 1000);
    console.log(
      `${`${def.n} ${def.name}`.slice(0, 25).padEnd(26)}${cell(0).padEnd(33)}${cell(1).padEnd(33)}${p50(0)}/${p50(1)} · ${def.stars.map((x) => x / 1000).join("/")}${c.ok ? "" : "  ← under the floor"}`,
    );
  }
  console.log(all ? "Every level holds its floors." : "Some levels are under their floors.");
  return all;
}

const pct = (n: number, d: number) => `${d === 0 ? "—" : Math.round((100 * n) / d)} %`.padStart(6);

/** Every level, `runs` times for each profile, races in turn. */
export function storyReport(runs: number, random: () => number, levels: LevelDef[] = seedLevels) {
  for (const profile of profiles) {
    console.log(`\nStory levels, ${runs} runs each, a ${profile.name} player:`);
    console.log(
      `${"level".padEnd(24)}${"clears".padStart(7)}${"won".padStart(7)}${"0★".padStart(6)}${"1★".padStart(6)}${"2★".padStart(6)}${"3★".padStart(6)}${"★ avg".padStart(7)}${"hoard".padStart(8)}${"goal".padStart(9)}  stars at`,
    );
    for (const def of levels) {
      const out: LevelRun[] = [];
      for (let k = 0; k < runs; k++) out.push(playLevel(def, profile, (k % 4) as Race, random));
      const n = (f: (r: LevelRun) => boolean) => out.filter(f).length;
      const avg = (f: (r: LevelRun) => number) => out.reduce((s, r) => s + f(r), 0) / runs;
      const goal =
        def.goal === Goal.HandMined || def.goal === Goal.RaidLoss
          ? Math.round(avg((r) => r.value) / 1000)
          : Math.round(avg((r) => r.value) * 10) / 10;
      const hoards = out.map((r) => Math.round(r.hoard / 1000)).sort((a, b) => a - b);
      const at = (q: number) => hoards[Math.min(hoards.length - 1, Math.floor(q * hoards.length))];
      console.log(
        `${`${def.n} ${def.name}`.padEnd(24)}${pct(
          n((r) => r.cleared),
          runs,
        )} ${pct(
          n((r) => r.won),
          runs,
        )}` +
          [0, 1, 2, 3]
            .map((k) =>
              pct(
                n((r) => r.stars === k),
                runs,
              ),
            )
            .join("") +
          `${avg((r) => r.stars)
            .toFixed(1)
            .padStart(
              7,
            )}${String(Math.round(avg((r) => r.hoard) / 1000)).padStart(8)}${String(goal).padStart(9)}  ${def.stars.map((x) => x / 1000).join("/")}  hoard p20/50/80 ${at(0.2)}/${at(0.5)}/${at(0.8)}`,
      );
    }
  }
}
