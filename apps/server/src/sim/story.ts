// The story levels in the simulator: each level is
// played many times by a bot set up like a human player, against the
// level's own bot, with the real referee. It reports how often a level is
// cleared and with how many stars, for three players: a casual one, a
// skilled one, and a beginner who is slower at everything. Run it with `pnpm --filter @kingofthemine/server sim story [runs]`.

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
import { decide, remember, type BotAction, type BotMemory, type BotStyle } from "../bots/brain.ts";
import { toMoves } from "../bots/pool.ts";
import { seedLevels } from "../progress/campaignLevels.ts";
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
  {
    // Someone who has just found the game: taps half as fast as the casual player, decides and reacts slower, and sets no traps or Guard posts.
    name: "beginner",
    acts: 0.33,
    style: (random) => ({
      tapping: 0.3,
      react: 4 + 2 * random(),
      chase: 4,
      answers: 0.4,
      calmFor: 45,
      margin: 3,
      heroes: 1,
      levels: false,
      troll: 0.3,
      traps: false,
      guards: false,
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
function goalMove(def: LevelDef, view: MatchView, me: SeatView): BotAction | null {
  if (view.status !== "running") return null;
  const guardCost = me.nextCost[Building.GuardPost] ?? 0;
  if (
    me.allowed?.chase === false &&
    (me.buildings[Building.GuardPost] ?? 0) === 0 &&
    guardCost > 0 &&
    me.stock >= guardCost
  ) {
    return { kind: "build", building: Building.GuardPost };
  }
  if ((me.buildings[Building.Prospector] ?? 0) >= prospectorsWanted(def)) return null;
  const cost = me.nextCost[Building.Prospector] ?? 0;
  return cost > 0 && me.stock >= cost && view.status === "running"
    ? { kind: "build", building: Building.Prospector }
    : null;
}

/** The races a level lets the player play: the one it imposes, or all four. */
export const racesOf = (def: LevelDef): Race[] =>
  def.you !== undefined && def.you !== AnyRace ? [def.you] : [Race.Gnome, Race.Goblin, Race.Dwarf, Race.Sprite];

export interface LevelRun {
  cleared: boolean;
  stars: number;
  hoard: number;
  value: number;
  /** The second goal's value, 0 without one. */
  value2: number;
  won: boolean;
}

/** Plays level `def` once: the player in seat 0, the level's bot in seat 1; the race the level imposes, if any, over `race`. `botTweak` changes the bot's style, to try a pace before setting it. */
export function playLevel(
  def: LevelDef,
  profile: Profile,
  race: Race,
  random: () => number,
  botTweak?: Partial<BotStyle>,
): LevelRun {
  if (def.you !== undefined && def.you !== AnyRace) race = def.you;
  let now = 1_000_000;
  const store: GameStore = { load: () => null, save: () => undefined };
  const games = new Games(store, () => now);
  games.player("player", false, "Player");
  games.player("bot", true, "Bot");
  const id = games.createLevel("player", race, def);
  games.join(id, "bot", def.race, -1);
  const style = { ...profile.style(random), ...forGoal(def) };
  const seats: Array<{
    address: string;
    level: BotLevel;
    tweak?: Partial<BotStyle>;
    acts: number;
    memory: BotMemory;
  }> = [
    { address: "player", level: BotLevel.Normal, tweak: style, acts: profile.acts, memory: {} },
    { address: "bot", level: def.bot, tweak: botTweak, acts: 0.67, memory: {} },
  ];
  const end = () => games.view(id).endAt + 15;
  while (games.view(id).status !== "settled" && now < end() + 5) {
    now++;
    for (const [i, seat] of seats.entries()) {
      if (random() > seat.acts) continue;
      const botView = games.view(id);
      const me = botView.players?.find((seatView) => seatView.seat === i);
      if (!me) continue;
      try {
        const action =
          (i === 0 ? goalMove(def, botView, me) : null) ?? decide(botView, me, seat.level, seat.tweak, seat.memory);
        games.play(id, seat.address, toMoves(action).slice(0, 16));
        remember(seat.memory, action, now);
      } catch {
        // refused: it tries something else later
      }
    }
    games.sweep();
  }
  const match = games.match(id);
  const result = match.level?.result ?? { cleared: false, stars: 0, hoard: 0, value: 0 };
  return {
    cleared: result.cleared,
    stars: result.stars,
    hoard: result.hoard,
    value: result.value,
    value2: ("value2" in result ? result.value2 : 0) ?? 0,
    won: match.winner === 0,
  };
}

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The floors that keep the story playable: each level cleared by a
 * casual player at least 30 % of the time, and by a skilled one 85 %, with
 * every race it allows; the last level, the final boss, 10 % for a casual
 * player. A beginner clears the first three chapters (four levels each)
 * at least 70, 50 and 30 % of the time on average over the races, then
 * learns: no floor after.
 */
export const floors = { casual: 0.3, skilled: 0.85, finalCasual: 0.1, beginner: [0.7, 0.5, 0.3] };

/** The beginner's floor on level `n`, 0 where there is none. */
export const beginnerFloor = (n: number) => floors.beginner[Math.floor((n - 1) / 4)] ?? 0;

export interface LevelCheck {
  n: number;
  name: string;
  /** By profile (casual, skilled, beginner), then race allowed: the share of runs cleared; none for the beginner where it has no floor. */
  clears: Array<Array<{ race: Race; rate: number }>>;
  /** By profile (casual, skilled): the hoards at the end, sorted (MG), for the stars. */
  hoards: number[][];
  ok: boolean;
}

/**
 * Plays one level `runs` times per race and profile, each with its own
 * seed, so that a level gives the same result alone or with the others.
 */
export function checkLevel(def: LevelDef, runs: number, last: boolean): LevelCheck {
  const floor = [last ? floors.finalCasual : floors.casual, floors.skilled, beginnerFloor(def.n)];
  const clears = profiles.map((profile, profileIndex) =>
    (floor[profileIndex]! > 0 ? racesOf(def) : []).map((race) => {
      const random = rng(1_000 * def.n + 10 * race + profileIndex);
      let cleared = 0;
      for (let run = 0; run < runs; run++) {
        if (playLevel(def, profile, race, random).cleared) cleared++;
      }
      return { race, rate: cleared / runs };
    }),
  );
  const hoards = profiles.slice(0, 2).map((profile, profileIndex) => {
    const random = rng(7 + 1_000 * def.n + profileIndex);
    return Array.from({ length: runs }, (_, run) => playLevel(def, profile, (run % 4) as Race, random).hoard).sort(
      (left, right) => left - right,
    );
  });
  // The beginner's floor holds on average over the races, the race they like; the others' with every race.
  const ok = clears.every((byRace, profileIndex) =>
    profileIndex === 2
      ? byRace.length === 0 || byRace.reduce((sum, cell) => sum + cell.rate, 0) / byRace.length >= floor[profileIndex]!
      : byRace.every((cell) => cell.rate >= floor[profileIndex]!),
  );
  return { n: def.n, name: def.name, clears, hoards, ok };
}

/**
 * The feasibility check: every level of `levels` (the numbers in
 * `only`, or all), `runs` times per race and profile. Prints one line per
 * level and returns whether every level holds its floors.
 */
export function storyCheck(runs: number, levels: LevelDef[] = seedLevels, only?: Set<number>): boolean {
  const lastN = Math.max(...levels.map((level) => level.n));
  const names = ["Gno", "Gob", "Dwa", "Spr"];
  console.log(
    `Story check: ${runs} runs per race and player; floors casual ${floors.casual * 100} % (last level ${floors.finalCasual * 100} %), skilled ${floors.skilled * 100} %, beginner ${floors.beginner.map((share) => share * 100).join("/")} % in chapters 1 to ${floors.beginner.length}.`,
  );
  console.log(
    `${"level".padEnd(26)}${"casual".padEnd(33)}${"skilled".padEnd(33)}${"beginner".padEnd(33)}hoard p50 casual/skilled · stars`,
  );
  let all = true;
  for (const def of levels) {
    if (only && !only.has(def.n)) continue;
    const check = checkLevel(def, runs, def.n === lastN);
    all &&= check.ok;
    const cell = (profileIndex: number) =>
      check.clears[profileIndex]!.map(
        (clear) => `${names[clear.race]} ${String(Math.round(100 * clear.rate)).padStart(3)}`,
      ).join(" ");
    const p50 = (profileIndex: number) =>
      Math.round(check.hoards[profileIndex]![Math.floor(check.hoards[profileIndex]!.length / 2)]! / 1000);
    console.log(
      `${`${def.n} ${def.name}`.slice(0, 25).padEnd(26)}${cell(0).padEnd(33)}${cell(1).padEnd(33)}${(cell(2) || "—").padEnd(33)}${p50(0)}/${p50(1)} · ${def.stars.map((stars) => stars / 1000).join("/")}${check.ok ? "" : "  ← under the floor"}`,
    );
  }
  console.log(all ? "Every level holds its floors." : "Some levels are under their floors.");
  return all;
}

const pct = (part: number, whole: number) => `${whole === 0 ? "—" : Math.round((100 * part) / whole)} %`.padStart(6);

/** Every level, `runs` times for each profile, races in turn. */
export function storyReport(runs: number, random: () => number, levels: LevelDef[] = seedLevels) {
  for (const profile of profiles) {
    console.log(`\nStory levels, ${runs} runs each, a ${profile.name} player:`);
    console.log(
      `${"level".padEnd(24)}${"clears".padStart(7)}${"won".padStart(7)}${"0★".padStart(6)}${"1★".padStart(6)}${"2★".padStart(6)}${"3★".padStart(6)}${"★ avg".padStart(7)}${"hoard".padStart(8)}${"goal".padStart(9)}  stars at`,
    );
    for (const def of levels) {
      const out: LevelRun[] = [];
      for (let run = 0; run < runs; run++) out.push(playLevel(def, profile, (run % 4) as Race, random));
      const count = (pick: (levelRun: LevelRun) => boolean) => out.filter(pick).length;
      const avg = (pick: (levelRun: LevelRun) => number) =>
        out.reduce((sum, levelRun) => sum + pick(levelRun), 0) / runs;
      const goal =
        def.goal === Goal.HandMined || def.goal === Goal.RaidLoss
          ? Math.round(avg((levelRun) => levelRun.value) / 1000)
          : Math.round(avg((levelRun) => levelRun.value) * 10) / 10;
      const hoards = out.map((levelRun) => Math.round(levelRun.hoard / 1000)).sort((left, right) => left - right);
      const at = (share: number) => hoards[Math.min(hoards.length - 1, Math.floor(share * hoards.length))];
      console.log(
        `${`${def.n} ${def.name}`.padEnd(24)}${pct(
          count((levelRun) => levelRun.cleared),
          runs,
        )} ${pct(
          count((levelRun) => levelRun.won),
          runs,
        )}` +
          [0, 1, 2, 3]
            .map((stars) =>
              pct(
                count((levelRun) => levelRun.stars === stars),
                runs,
              ),
            )
            .join("") +
          `${avg((levelRun) => levelRun.stars)
            .toFixed(1)
            .padStart(
              7,
            )}${String(Math.round(avg((levelRun) => levelRun.hoard) / 1000)).padStart(8)}${String(goal).padStart(9)}  ${def.stars.map((stars) => stars / 1000).join("/")}  hoard p20/50/80 ${at(0.2)}/${at(0.5)}/${at(0.8)}`,
      );
    }
  }
}
