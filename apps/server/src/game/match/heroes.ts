// The heroes of a match: hiring one, levelling it
// up, and firing its active, which is free and then recharges.

import { AttackKind, Boost, Hero, OpenHeroes } from "@kingofthemine/core";
import * as Rules from "../rules.ts";
import { seatForMove, launch, pay } from "./actions.ts";
import { chaseOut, huntable } from "./intrusions.ts";
import { logEvent } from "./log.ts";
import { boostOn, buildingsRateOf, tapGain, rateOf } from "./seat.ts";
import { fail, type MatchState } from "./state.ts";
import { assertAttack, assertOpen } from "./story.ts";
import { pace, indexOfSeat } from "./time.ts";

function checkHero(hero: number): Hero {
  if (!Number.isInteger(hero) || hero < 0 || hero >= Rules.NumHeroes) fail("unknown hero");
  return hero as Hero;
}

export function hireHero(match: MatchState, address: string, which: number, now: number) {
  const seat = seatForMove(match, address, now);
  const hero = checkHero(which);
  assertOpen(match, OpenHeroes);
  const need = seat.heroLocks[hero]!;
  if (need > 0) fail(`reach level ${need} to hire this hero`);
  if (seat.heroes[hero]! > 0) fail("this hero is already hired");
  const hired = Rules.heroCount(seat.heroes);
  if (hired >= Rules.MaxHeroes) fail("no room left in the tavern");
  pay(seat, Rules.lengthPrice(pace(match), Rules.hireCost(hired)));
  seat.heroes[hero] = 1;
  seat.heroRank[hero] = hired + 1;
  seat.heroReadyAt[hero] = now;
}

export function levelUpHero(match: MatchState, address: string, which: number, now: number) {
  const seat = seatForMove(match, address, now);
  const hero = checkHero(which);
  if (seat.heroes[hero] === 0) fail("hire this hero first");
  if (seat.heroes[hero]! >= Rules.MaxHeroLevel) fail("this hero is at the last level");
  pay(seat, Rules.lengthPrice(pace(match), Rules.heroLevelCost(seat.heroes[hero]!, hero)));
  seat.heroes[hero]!++;
}

/** Fires the active of a hired hero, at seat `target` for the Rat Tamer's Pack. It is free; then it recharges. */
export function useHero(match: MatchState, address: string, which: number, target: number, now: number) {
  const seat = seatForMove(match, address, now);
  const hero = checkHero(which);
  const level = seat.heroes[hero]!;
  if (level === 0) fail("hire this hero first");
  if (now < seat.heroReadyAt[hero]!) fail("this hero is recharging");
  const duration = Rules.heroDuration(hero, level, pace(match));
  switch (hero) {
    case Hero.Foreman: {
      // Overtime multiplies what the buildings mine, frozen when it starts.
      const extra = Rules.extraFrom(buildingsRateOf(match, seat), Rules.OvertimeBP);
      if (extra === 0) fail("build something for the Foreman to boost");
      // Overtime and the workshop's Overdrive do not add up: one doubles the buildings at a time.
      if (boostOn(seat, Boost.Overdrive, now)) fail("Overdrive already doubles your buildings");
      seat.effects.push({ start: now, end: now + duration, delta: extra, source: 0 });
      seat.heroUntil[hero] = now + duration;
      break;
    }
    case Hero.Engineer:
      // The Automaton taps the crystal for the player.
      seat.effects.push({
        start: now,
        end: now + duration,
        delta: Rules.AutomatonClicksPerSecond * tapGain(match, seat, now),
        source: 0,
      });
      seat.heroUntil[hero] = now + duration;
      break;
    case Hero.RatTamer:
      // The Pack: a free wave of Rats, as strong as one paid on production.
      // Paid on production and taps, as the Rats are, it made the strongest
      // hero of 5-minute matches stronger still: it costs nothing.
      assertAttack(match, seat, AttackKind.Rats);
      launch(
        match,
        seat,
        target,
        AttackKind.Rats,
        Rules.attackCost(AttackKind.Rats, seat.race, rateOf(match, seat, now)),
        now,
        { free: true },
      );
      break;
    case Hero.Pilferer:
      // Wallwalk: the next raid is free and ignores the Strongboxes.
      if (seat.wallwalk) fail("Wallwalk is already armed");
      seat.wallwalk = true;
      break;
    case Hero.Sentinel:
      // Return to Sender: the next attack that lands while it is open goes back.
      seat.heroUntil[hero] = now + duration;
      break;
    case Hero.FerretBreeder: {
      // The Hunt: the ferrets chase every rat, thief, trap and tremor in the mine at once, without a tap.
      const prey = huntable(match, seat, now);
      if (prey.length === 0) fail("there are no rats, thieves, traps or tremors to hunt");
      for (const { intrusion, intruder } of prey) chaseOut(match, intrusion, intruder, now);
      logEvent(match, now, "hunt", indexOfSeat(match, seat), indexOfSeat(match, seat), prey.length);
      break;
    }
  }
  seat.heroReadyAt[hero] = now + Rules.heroCooldown(hero, level, pace(match));
}
