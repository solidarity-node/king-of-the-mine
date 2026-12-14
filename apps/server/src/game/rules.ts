// The pure rules of King of the Mine: units, tables, costs and
// production. They keep no state; the engine of a match
// (game/match/) applies them. This file is their one import surface; each
// topic lives in its own file of rules/:
//
//   units.ts       milli-gems and basis points, the lengths, prices, GameError
//   timings.ts     the timings of a match by length
//   races.ts       what each race does differently, and its words
//   milestones.ts  ×2 at 10 copies (Prospectors at 7 in 3 minutes), then at 25 and 50
//   paths.ts       the forks and their paths
//   heroes.ts      the tavern's heroes, Overtime, the Automaton
//   buildings.ts   building prices, Strongboxes, Guard posts
//   workshop.ts    crafts, boosts and the Quake
//   production.ts  what a mine produces, effects, cave-ins
//   intruders.ts   the intruders an attack brings, and the taps on them
//   attacks.ts     attack prices, the trap's settings, travel, loot
//   sends.ts       sends, convoys, interceptions, fake convoys
//   trolls.ts      the tunnel trolls
//   taps.ts        taps on the crystal and the mine bank
//   emotes.ts      how often emotes are said and shown
//   help.ts        the numbers of How to play

export * from "./rules/attacks.ts";
export * from "./rules/buildings.ts";
export * from "./rules/emotes.ts";
export * from "./rules/help.ts";
export * from "./rules/heroes.ts";
export * from "./rules/intruders.ts";
export * from "./rules/milestones.ts";
export * from "./rules/paths.ts";
export * from "./rules/production.ts";
export * from "./rules/races.ts";
export * from "./rules/sends.ts";
export * from "./rules/taps.ts";
export * from "./rules/timings.ts";
export * from "./rules/trolls.ts";
export * from "./rules/units.ts";
export * from "./rules/workshop.ts";
