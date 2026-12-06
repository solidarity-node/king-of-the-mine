// The timings of a match by length: the lobby, the
// countdown, how long attacks travel and last, and the recharges.

import { fail, type Pace } from "./units.ts";

export interface Timings {
  lobby: number;
  countdown: number;
  travelRats: number;
  travelRaid: number;
  travelCaveIn: number;
  ratsDuration: number;
  caveInDuration: number;
  attackCooldown: number;
  raidShield: number;
  /** How long thieves take to carry a raid's loot to the bridge. */
  thievesRun: number;
  sendCooldown: number;
  travelConvoy: number;
}

// By length, then StoryPace. The thieves' run stays 8 s, the time to catch them.
const timings: Timings[] = [
  {
    lobby: 300,
    countdown: 10,
    travelRats: 12,
    travelRaid: 15,
    travelCaveIn: 18,
    ratsDuration: 27,
    caveInDuration: 24,
    attackCooldown: 18,
    raidShield: 18,
    thievesRun: 8,
    sendCooldown: 18,
    travelConvoy: 15,
  },
  {
    lobby: 300,
    countdown: 10,
    travelRats: 15,
    travelRaid: 20,
    travelCaveIn: 25,
    ratsDuration: 45,
    caveInDuration: 38,
    attackCooldown: 23,
    raidShield: 30,
    thievesRun: 8,
    sendCooldown: 30,
    travelConvoy: 20,
  },
  {
    lobby: 600,
    countdown: 10,
    travelRats: 30,
    travelRaid: 45,
    travelCaveIn: 60,
    ratsDuration: 90,
    caveInDuration: 75,
    attackCooldown: 45,
    raidShield: 75,
    thievesRun: 12,
    sendCooldown: 60,
    travelConvoy: 45,
  },
  {
    // StoryPace: a 4-minute match.
    lobby: 300,
    countdown: 10,
    travelRats: 16,
    travelRaid: 20,
    travelCaveIn: 24,
    ratsDuration: 36,
    caveInDuration: 32,
    attackCooldown: 24,
    raidShield: 24,
    thievesRun: 8,
    sendCooldown: 24,
    travelConvoy: 20,
  },
];

export function timingsFor(pace: Pace): Timings {
  return timings[pace] ?? fail("unknown length");
}
