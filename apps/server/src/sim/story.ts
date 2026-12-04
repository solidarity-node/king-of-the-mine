// The story levels in the simulator: each level is
// played many times by a bot set up like a human player, against the
// level's own bot, with the real referee. It reports how often a level is
// cleared and with how many stars, for two players: a casual one and a
// skilled one. Run it with `pnpm --filter @clickerwars/server sim story [runs]`.

import { BotLevel, Building, Goal, Race, type LevelDef, type MatchView, type SeatView } from "@clickerwars/core";
import { decide, type BotAction, type BotStyle } from "../bot/brain.ts";
import { toMoves } from "../bot/pool.ts";
import { seedLevels } from "../campaign.ts";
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
    style: (random) => ({ tapping: 0.6, react: 2 + 2 * random(), chase: 6 + 2 * Math.floor(3 * random()), answers: 0.7, calmFor: 30, margin: 2, heroes: 1, levels: false, troll: 0.5, traps: true, guards: true }),
  },
  {
    name: "skilled",
    acts: 0.75,
    style: (random) => ({ tapping: 0.9, react: 0.8 + 1.2 * random(), chase: 12 + 2 * Math.floor(3 * random()), answers: 0.95, calmFor: 15, margin: 1.6, heroes: 3, levels: true, troll: 0.8, traps: true, guards: true }),
  },
];

/** A player who knows the goal leans on it: every troll hit for a level about trolls, every raid answered for a level about raids, every intruder chased for a level about chasing, even when the taps would mine more. */
function forGoal(def: LevelDef): Partial<BotStyle> {
  if (def.goal === Goal.Trolls) return { troll: 1 };
  if (def.goal === Goal.Chase) return { answers: 1, chaseAll: true };
  if (def.goal === Goal.RaidLoss) return { answers: 1 };
  if (def.goal === Goal.WinWithHero) return { heroes: 1 };
  return {};
}

/** What a player who knows the goal does first: a level about Prospectors, the next Prospector as soon as they can pay it. */
function goalMove(def: LevelDef, v: MatchView, me: SeatView): BotAction | null {
  if (def.goal !== Goal.Prospectors || (me.buildings[Building.Prospector] ?? 0) >= def.target) return null;
  const cost = me.nextCost[Building.Prospector] ?? 0;
  return cost > 0 && me.stock >= cost && v.status === "running" ? { kind: "build", building: Building.Prospector } : null;
}

export interface LevelRun {
  cleared: boolean;
  stars: number;
  hoard: number;
  value: number;
  won: boolean;
}

/** Plays level `def` once: the player in seat 0, the level's bot in seat 1. */
export function playLevel(def: LevelDef, profile: Profile, race: Race, random: () => number): LevelRun {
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
      const v = games.view(id);
      const me = v.players?.find((p) => p.seat === i);
      if (!me) continue;
      try {
        const action = (i === 0 ? goalMove(def, v, me) : null) ?? decide(v, me, s.level, s.tweak);
        games.play(id, s.address, toMoves(action).slice(0, 16));
      } catch {
        // refused: it tries something else later
      }
    }
    games.sweep();
  }
  const m = games.match(id);
  const r = m.level?.result ?? { cleared: false, stars: 0, hoard: 0, value: 0 };
  return { cleared: r.cleared, stars: r.stars, hoard: r.hoard, value: r.value, won: m.winner === 0 };
}

const pct = (n: number, d: number) => `${d === 0 ? "—" : Math.round((100 * n) / d)} %`.padStart(6);

/** Every level, `runs` times for each profile, races in turn. */
export function storyReport(runs: number, random: () => number, levels: LevelDef[] = seedLevels) {
  for (const profile of profiles) {
    console.log(`\nStory levels, ${runs} runs each, a ${profile.name} player:`);
    console.log(`${"level".padEnd(24)}${"clears".padStart(7)}${"won".padStart(7)}${"0★".padStart(6)}${"1★".padStart(6)}${"2★".padStart(6)}${"3★".padStart(6)}${"★ avg".padStart(7)}${"hoard".padStart(8)}${"goal".padStart(9)}  stars at`);
    for (const def of levels) {
      const out: LevelRun[] = [];
      for (let k = 0; k < runs; k++) out.push(playLevel(def, profile, (k % 4) as Race, random));
      const n = (f: (r: LevelRun) => boolean) => out.filter(f).length;
      const avg = (f: (r: LevelRun) => number) => out.reduce((s, r) => s + f(r), 0) / runs;
      const goal = def.goal === Goal.HandMined || def.goal === Goal.RaidLoss ? Math.round(avg((r) => r.value) / 1000) : Math.round(avg((r) => r.value) * 10) / 10;
      const hoards = out.map((r) => Math.round(r.hoard / 1000)).sort((a, b) => a - b);
      const at = (q: number) => hoards[Math.min(hoards.length - 1, Math.floor(q * hoards.length))];
      console.log(
        `${`${def.n} ${def.name}`.padEnd(24)}${pct(n((r) => r.cleared), runs)} ${pct(n((r) => r.won), runs)}` +
          [0, 1, 2, 3].map((k) => pct(n((r) => r.stars === k), runs)).join("") +
          `${avg((r) => r.stars).toFixed(1).padStart(7)}${String(Math.round(avg((r) => r.hoard) / 1000)).padStart(8)}${String(goal).padStart(9)}  ${def.stars.map((x) => x / 1000).join("/")}  hoard p20/50/80 ${at(0.2)}/${at(0.5)}/${at(0.8)}`,
      );
    }
  }
}
