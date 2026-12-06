// The heroes of a match: hiring one, levelling it
// up, and firing its active, which is free and then recharges.

import { AttackKind, Boost, Hero, OpenHeroes } from "@kingofthemine/core";
import * as R from "../rules.ts";
import { begin, launch, pay } from "./actions.ts";
import { chaseOut, huntable } from "./intrusions.ts";
import { record } from "./log.ts";
import { boostOn, buildingsRateOf, clickGain, rateOf } from "./seat.ts";
import { fail, type MatchState } from "./state.ts";
import { assertAttack, assertOpen } from "./story.ts";
import { pace, seatIndex } from "./time.ts";

function checkHero(hero: number): Hero {
  if (!Number.isInteger(hero) || hero < 0 || hero >= R.NumHeroes) fail("unknown hero");
  return hero as Hero;
}

export function hireHero(m: MatchState, address: string, which: number, t: number) {
  const s = begin(m, address, t);
  const hero = checkHero(which);
  assertOpen(m, OpenHeroes);
  const need = s.heroLocks?.[hero] ?? 0;
  if (need > 0) fail(`reach level ${need} to hire this hero`);
  if (s.heroes[hero]! > 0) fail("this hero is already hired");
  const hired = R.heroCount(s.heroes);
  if (hired >= R.MaxHeroes) fail("no room left in the tavern");
  pay(s, R.lengthPrice(pace(m), R.hireCost(hired)));
  s.heroes[hero] = 1;
  s.heroRank[hero] = hired + 1;
  s.heroReadyAt[hero] = t;
}

export function levelUpHero(m: MatchState, address: string, which: number, t: number) {
  const s = begin(m, address, t);
  const hero = checkHero(which);
  if (s.heroes[hero] === 0) fail("hire this hero first");
  if (s.heroes[hero]! >= R.MaxHeroLevel) fail("this hero is at the last level");
  pay(s, R.lengthPrice(pace(m), R.heroLevelCost(s.heroes[hero]!, hero)));
  s.heroes[hero]!++;
}

/** Fires the active of a hired hero, at seat `target` for the Rat Tamer's Pack. It is free; then it recharges. */
export function useHero(m: MatchState, address: string, which: number, target: number, t: number) {
  const s = begin(m, address, t);
  const hero = checkHero(which);
  const level = s.heroes[hero]!;
  if (level === 0) fail("hire this hero first");
  if (t < s.heroReadyAt[hero]!) fail("this hero is recharging");
  const duration = R.heroDuration(hero, level, pace(m));
  switch (hero) {
    case Hero.Foreman: {
      // Overtime doubles what the buildings mine, frozen when it starts.
      const extra = buildingsRateOf(s);
      if (extra === 0) fail("build something for the Foreman to boost");
      // Overtime and the workshop's Overdrive do not add up: one doubles the buildings at a time.
      if (boostOn(s, Boost.Overdrive, t)) fail("Overdrive already doubles your buildings");
      s.effects.push({ start: t, end: t + duration, delta: extra, source: 0 });
      s.heroUntil[hero] = t + duration;
      break;
    }
    case Hero.Engineer:
      // The Automaton taps the crystal for the player.
      s.effects.push({
        start: t,
        end: t + duration,
        delta: R.AutomatonClicksPerSecond * clickGain(m, s, t),
        source: 0,
      });
      s.heroUntil[hero] = t + duration;
      break;
    case Hero.RatTamer:
      // The Pack: a free wave of Rats, as strong as a paid one.
      assertAttack(m, s, AttackKind.Rats);
      launch(m, s, target, AttackKind.Rats, R.attackCost(AttackKind.Rats, s.race, rateOf(s, t)), t, { free: true });
      break;
    case Hero.Pilferer:
      // Wallwalk: the next raid is free and ignores the Strongboxes.
      if (s.wallwalk) fail("Wallwalk is already armed");
      s.wallwalk = true;
      break;
    case Hero.Sentinel:
      // Return to Sender: the next attack that lands while it is open goes back.
      s.heroUntil[hero] = t + duration;
      break;
    case Hero.FerretBreeder: {
      // The Hunt: the ferrets chase every rat, thief, trap and tremor in the mine at once, without a tap.
      const prey = huntable(m, s, t);
      if (prey.length === 0) fail("there are no rats, thieves, traps or tremors to hunt");
      for (const { intrusion, intruder } of prey) chaseOut(m, intrusion, intruder, t);
      record(m, t, "hunt", seatIndex(m, s), seatIndex(m, s), prey.length);
      break;
    }
  }
  s.heroReadyAt[hero] = t + R.heroCooldown(hero, level, pace(m));
}
