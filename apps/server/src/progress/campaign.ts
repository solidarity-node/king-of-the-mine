// The story mode: levels played alone against a
// bot. The levels' settings live on chain, in the campaign realm; the server
// reads them, plays the levels with its referee and bots, and keeps each
// player's stars here, with the nuggets and titles of the first clears. A
// story level writes nothing on chain: no result, no XP, no Elo.

import {
  AttackKind,
  BotLevel,
  Building,
  Goal,
  NoChase,
  NoTap,
  OpenHeroes,
  OpenInstinct,
  OpenPickaxe,
  Race,
  neutralRules,
  type CampaignView,
  type KeyValueStorage,
  type LevelDef,
  messageOf,
} from "@kingofthemine/core";
import type { Challenges } from "./challenges.ts";
import type { MatchState } from "../game/match.ts";
import { DomainError } from "../errors.ts";

const MG = 1000;
const bit = (n: number) => 1 << n;
const mines = bit(Building.Prospector) | bit(Building.MineShaft);
const allBuildings = mines | bit(Building.CrystalForge) | bit(Building.Strongbox);
const upgrades = OpenPickaxe | OpenInstinct;
const fight = bit(AttackKind.Rats) | bit(AttackKind.Raid) | bit(AttackKind.CaveIn);
const guard = bit(Building.GuardPost);
const rats = bit(AttackKind.Rats);
const raid = bit(AttackKind.Raid);
const caveIn = bit(AttackKind.CaveIn);
const trap = bit(AttackKind.Trap);
const all = allBuildings | guard | upgrades | OpenHeroes;

/** The first campaign, as the server adds it to the realm when it is the admin (gnodev), and plays it when the chain does not answer. */
export const seedChapters = [
  "The Crystal",
  "Rats in the Walls",
  "Traps and Trolls",
  // From here each chapter brings a kind of rule, then mixes them.
  "Lucky Strike",
  "Market Day",
  "Other Shoes",
  "Hands Off",
  "Rich Rivals",
  "Double Duty",
  "The Flooded Halls",
  "Thieves' Market",
  "Glass Caverns",
  "Wisp Woods",
  "Slime Warrens",
  "The Abyss",
  "The Crown",
];

type Seed = Omit<LevelDef, "n">;
/** A level of the seed: what it leaves out is the usual (100 gems to start, nothing open, no attack, no troll), and its rules neutral, the bot starting with the player's stock. */
const level = (
  l: Partial<Seed> &
    Pick<Seed, "chapter" | "name" | "line" | "race" | "bot" | "seconds" | "goal" | "stars" | "nuggets">,
): Seed => {
  const stock = l.stock ?? 100 * MG;
  return { stock, open: 0, attacks: 0, botAttacks: 0, trolls: 0, target: 0, title: "", ...neutralRules(stock), ...l };
};

export const seedLevels: LevelDef[] = [
  // Level 1 teaches the two ways to mine: tap the crystal, and let a Prospector dig.
  level({
    chapter: 1,
    name: "First Swing",
    line: "The crystal hums. Tap it, then let a Prospector dig for you.",
    race: Race.Gnome,
    bot: BotLevel.Easy,
    seconds: 120,
    open: bit(Building.Prospector) | OpenPickaxe,
    goal: Goal.HandMined,
    target: 120 * MG,
    stars: [300 * MG, 1000 * MG, 1650 * MG],
    nuggets: 10,
  }),
  level({
    chapter: 1,
    name: "Dig In",
    line: "One Prospector mines while you tap. Six mine a lot.",
    race: Race.Gnome,
    bot: BotLevel.Easy,
    seconds: 150,
    open: bit(Building.Prospector) | OpenPickaxe,
    goal: Goal.Prospectors,
    target: 6,
    stars: [300 * MG, 1200 * MG, 1850 * MG],
    nuggets: 10,
  }),
  level({
    chapter: 1,
    name: "Ten Strong",
    line: "At ten, every Prospector mines twice as much, and you pick a path.",
    race: Race.Gnome,
    bot: BotLevel.Easy,
    seconds: 180,
    open: bit(Building.Prospector) | upgrades,
    goal: Goal.Prospectors,
    target: 10,
    stars: [600 * MG, 2350 * MG, 3900 * MG],
    nuggets: 15,
  }),
  level({
    chapter: 1,
    name: "Pip the Tinkerer",
    line: "Pip wants your crystal too. Out-mine him.",
    race: Race.Gnome,
    bot: BotLevel.Easy,
    seconds: 150,
    open: bit(Building.Prospector) | upgrades,
    goal: Goal.Win,
    stars: [500 * MG, 1450 * MG, 2250 * MG],
    nuggets: 20,
    title: "crystal-keeper",
  }),

  level({
    chapter: 2,
    name: "Squeak!",
    line: "Something gnaws in the walls.",
    race: Race.Goblin,
    bot: BotLevel.Easy,
    seconds: 180,
    open: mines | upgrades,
    botAttacks: bit(AttackKind.Rats),
    goal: Goal.Chase,
    target: 8,
    stars: [500 * MG, 1600 * MG, 2500 * MG],
    nuggets: 15,
  }),
  level({
    chapter: 2,
    name: "Hired Help",
    line: "Heroes cost gems, then earn more. Hire one.",
    race: Race.Goblin,
    bot: BotLevel.Easy,
    seconds: 195,
    open: mines | upgrades | OpenHeroes,
    botAttacks: bit(AttackKind.Rats),
    goal: Goal.WinWithHero,
    stars: [500 * MG, 2250 * MG, 3600 * MG],
    nuggets: 15,
  }),
  level({
    chapter: 2,
    name: "Night Thieves",
    line: "Thieves run for the bridge. Catch them first.",
    race: Race.Goblin,
    bot: BotLevel.Normal,
    seconds: 180,
    open: mines | upgrades | bit(Building.Strongbox),
    botAttacks: bit(AttackKind.Raid),
    goal: Goal.RaidLoss,
    target: 500 * MG,
    stars: [500 * MG, 1250 * MG, 2300 * MG],
    nuggets: 20,
  }),
  level({
    chapter: 2,
    name: "Flint the Raider",
    line: "Flint steals from everyone. Not from you.",
    race: Race.Goblin,
    bot: BotLevel.Easy,
    seconds: 270,
    open: allBuildings | upgrades | OpenHeroes,
    attacks: fight,
    botAttacks: fight,
    goal: Goal.Win,
    botProdBP: 8_000,
    stars: [850 * MG, 3800 * MG, 6500 * MG],
    nuggets: 25,
    title: "rat-catcher",
  }),

  level({
    chapter: 3,
    name: "Sticky Floor",
    line: "Glue on the floor, jaws in the dark.",
    race: Race.Sprite,
    bot: BotLevel.Normal,
    seconds: 180,
    open: allBuildings | bit(Building.GuardPost) | upgrades | OpenHeroes,
    botAttacks: bit(AttackKind.Rats) | bit(AttackKind.Trap),
    goal: Goal.Chase,
    target: 40,
    stars: [500 * MG, 1250 * MG, 2050 * MG],
    nuggets: 20,
  }),
  level({
    chapter: 3,
    name: "Troll Toll",
    line: "Two trolls on the bridge today.",
    race: Race.Sprite,
    bot: BotLevel.Normal,
    seconds: 240,
    open: allBuildings | bit(Building.GuardPost) | upgrades | OpenHeroes,
    attacks: fight,
    botAttacks: fight,
    trolls: 2,
    goal: Goal.Trolls,
    target: 2,
    stars: [700 * MG, 3200 * MG, 5300 * MG],
    nuggets: 20,
  }),
  level({
    chapter: 3,
    name: "Your Turn to Trap",
    line: "Now you set them.",
    race: Race.Goblin,
    bot: BotLevel.Easy,
    seconds: 240,
    open: allBuildings | bit(Building.GuardPost) | upgrades,
    attacks: bit(AttackKind.Trap),
    botAttacks: bit(AttackKind.Trap),
    goal: Goal.Win,
    stars: [600 * MG, 3250 * MG, 5150 * MG],
    nuggets: 25,
  }),
  level({
    chapter: 3,
    name: "The Deep King",
    line: "At the bottom of the mine, a Rock Golem guards the oldest crystal.",
    race: Race.Dwarf,
    bot: BotLevel.Normal,
    seconds: 270,
    open: allBuildings | bit(Building.GuardPost) | upgrades | OpenHeroes,
    attacks: fight | bit(AttackKind.Trap),
    botAttacks: fight | bit(AttackKind.Trap),
    goal: Goal.Win,
    botProdBP: 9_500,
    stars: [850 * MG, 3850 * MG, 6200 * MG],
    nuggets: 40,
    title: "deep-delver",
  }),

  // Chapter 4: taps worth more, or less.
  level({
    chapter: 4,
    name: "Golden Touch",
    line: "Every tap rings like a bell today. Make it count.",
    race: Race.Gnome,
    bot: BotLevel.Easy,
    seconds: 150,
    open: mines | upgrades,
    tapBP: 20_000,
    goal: Goal.HandMined,
    target: 5_450 * MG,
    stars: [800 * MG, 3500 * MG, 5600 * MG],
    nuggets: 20,
  }),
  level({
    chapter: 4,
    name: "Butterfingers",
    line: "Your picks keep slipping. Let the Prospectors carry you.",
    race: Race.Goblin,
    bot: BotLevel.Easy,
    seconds: 210,
    open: mines | upgrades,
    tapBP: 5_000,
    goal: Goal.Win,
    prodBP: 20_000,
    stars: [650 * MG, 2850 * MG, 4800 * MG],
    nuggets: 20,
  }),
  level({
    chapter: 4,
    name: "Crystal Fever",
    line: "The crystal runs hot. Tap it hard, but keep building.",
    race: Race.Sprite,
    bot: BotLevel.Easy,
    seconds: 240,
    open: allBuildings | upgrades,
    tapBP: 11_000,
    goal: Goal.Win,
    goal2: Goal.HandMined,
    target2: 5_100 * MG,
    stars: [800 * MG, 3650 * MG, 5750 * MG],
    nuggets: 25,
  }),
  level({
    chapter: 4,
    name: "Goldtooth",
    line: "A Gem Slime with a golden grin, and rats in his pockets.",
    race: Race.Goblin,
    bot: BotLevel.Normal,
    seconds: 240,
    open: allBuildings | upgrades | OpenHeroes,
    attacks: rats,
    botAttacks: rats,
    goal: Goal.Win,
    botProdBP: 9_500,
    stars: [750 * MG, 3300 * MG, 5050 * MG],
    nuggets: 45,
    title: "golden-hand",
  }),

  // Chapter 5: prices.
  level({
    chapter: 5,
    name: "Discount Day",
    line: "Every Prospector at a bargain. Buy, buy, buy.",
    race: Race.Gnome,
    bot: BotLevel.Easy,
    seconds: 180,
    open: mines | upgrades,
    buildBP: 7_000,
    goal: Goal.Prospectors,
    target: 20,
    stars: [450 * MG, 2050 * MG, 3850 * MG],
    nuggets: 20,
  }),
  level({
    chapter: 5,
    name: "Price Gouge",
    line: "The merchants smell gems: buildings cost more, but taps pay well.",
    race: Race.Sprite,
    bot: BotLevel.Easy,
    seconds: 240,
    open: allBuildings | upgrades,
    buildBP: 12_500,
    goal: Goal.Win,
    tapBP: 11_500,
    stars: [750 * MG, 3400 * MG, 5200 * MG],
    nuggets: 25,
  }),
  level({
    chapter: 5,
    name: "Forge Ahead",
    line: "Cheap forges, once you can pay for the first.",
    race: Race.Dwarf,
    bot: BotLevel.Easy,
    seconds: 240,
    open: allBuildings | upgrades,
    buildBP: 8_000,
    goal: Goal.Win,
    goal2: Goal.Prospectors,
    target2: 8,
    stars: [750 * MG, 3300 * MG, 5400 * MG],
    nuggets: 25,
  }),
  level({
    chapter: 5,
    name: "The Broker",
    line: "He sells you picks and buys your mine. Outbid him.",
    race: Race.Gnome,
    bot: BotLevel.Easy,
    seconds: 240,
    open: all,
    attacks: raid,
    botAttacks: raid,
    buildBP: 11_000,
    goal: Goal.Win,
    stars: [750 * MG, 3400 * MG, 5050 * MG],
    nuggets: 45,
    title: "deal-breaker",
  }),

  // Chapter 6: someone else's shoes.
  level({
    chapter: 6,
    name: "Slime Time",
    line: "Today you are a Gem Slime. Squish, and steal.",
    race: Race.Gnome,
    bot: BotLevel.Normal,
    seconds: 240,
    open: allBuildings | upgrades,
    attacks: raid,
    you: Race.Goblin,
    goal: Goal.Win,
    stars: [800 * MG, 3500 * MG, 5200 * MG],
    nuggets: 25,
  }),
  level({
    chapter: 6,
    name: "Stone Fists",
    line: "Rock Golems hit intruders hard. Prove it.",
    race: Race.Goblin,
    bot: BotLevel.Easy,
    seconds: 180,
    open: mines | upgrades | guard,
    botAttacks: rats,
    you: Race.Dwarf,
    goal: Goal.Chase,
    target: 34,
    stars: [350 * MG, 1550 * MG, 2450 * MG],
    nuggets: 25,
  }),
  level({
    chapter: 6,
    name: "Spark and Dash",
    line: "Wisps tap fast. Mine by hand before the light fades.",
    race: Race.Dwarf,
    bot: BotLevel.Easy,
    seconds: 180,
    open: mines | upgrades,
    you: Race.Sprite,
    goal: Goal.HandMined,
    target: 2_850 * MG,
    stars: [450 * MG, 2000 * MG, 3100 * MG],
    nuggets: 25,
  }),
  level({
    chapter: 6,
    name: "Mirror Mirror",
    line: "A Crystal Grower who plays just like you. Almost.",
    race: Race.Gnome,
    bot: BotLevel.Normal,
    seconds: 240,
    open: allBuildings | upgrades | OpenHeroes,
    you: Race.Gnome,
    goal: Goal.Win,
    stars: [800 * MG, 3500 * MG, 5350 * MG],
    nuggets: 50,
    title: "shapeshifter",
  }),

  // Chapter 7: the crystal or the chase closed.
  level({
    chapter: 7,
    name: "Idle Hands",
    line: "The crystal is sealed. Let the buildings do the work.",
    race: Race.Gnome,
    bot: BotLevel.Easy,
    seconds: 210,
    open: mines | bit(Building.CrystalForge),
    flags: NoTap,
    goal: Goal.Prospectors,
    target: 10,
    stars: [50 * MG, 400 * MG, 650 * MG],
    nuggets: 25,
  }),
  level({
    chapter: 7,
    name: "Guard Duty",
    line: "No time to chase rats yourself. Post guards.",
    race: Race.Goblin,
    bot: BotLevel.Easy,
    seconds: 210,
    open: mines | upgrades | guard,
    botAttacks: rats,
    flags: NoChase,
    goal: Goal.Chase,
    target: 40,
    stars: [500 * MG, 2200 * MG, 3400 * MG],
    nuggets: 25,
  }),
  level({
    chapter: 7,
    name: "Silent Shift",
    line: "Not one tap on the crystal. Save your hands for the rats.",
    race: Race.Sprite,
    bot: BotLevel.Easy,
    seconds: 240,
    open: allBuildings | OpenHeroes,
    flags: NoTap,
    goal: Goal.Chase,
    botAttacks: rats,
    target: 36,
    stars: [100 * MG, 450 * MG, 800 * MG],
    nuggets: 25,
  }),
  level({
    chapter: 7,
    name: "Foreman Grim",
    line: "No tapping, no chasing in his mine. Beat him by his rules.",
    race: Race.Dwarf,
    bot: BotLevel.Normal,
    seconds: 240,
    open: allBuildings | guard | OpenHeroes,
    botAttacks: rats,
    flags: NoTap | NoChase,
    goal: Goal.Win,
    prodBP: 20_000,
    stars: [450 * MG, 1950 * MG, 3050 * MG],
    nuggets: 50,
    title: "iron-will",
  }),

  // Chapter 8: richer rivals.
  level({
    chapter: 8,
    name: "Head Start",
    line: "They started early and kept the gems. Catch up.",
    race: Race.Gnome,
    bot: BotLevel.Easy,
    seconds: 240,
    open: allBuildings | upgrades,
    botStock: 200 * MG,
    goal: Goal.Win,
    prodBP: 12_500,
    stars: [850 * MG, 3900 * MG, 6200 * MG],
    nuggets: 25,
  }),
  level({
    chapter: 8,
    name: "Deep Pockets",
    line: "Their veins run richer than yours.",
    race: Race.Goblin,
    bot: BotLevel.Easy,
    seconds: 240,
    open: allBuildings | upgrades,
    botProdBP: 12_000,
    tapBP: 11_500,
    goal: Goal.Win,
    stars: [900 * MG, 3900 * MG, 6100 * MG],
    nuggets: 25,
  }),
  level({
    chapter: 8,
    name: "Old Money",
    line: "Their vaults are full, but your forges burn hotter.",
    race: Race.Dwarf,
    bot: BotLevel.Easy,
    seconds: 240,
    open: allBuildings | upgrades | OpenHeroes,
    botProdBP: 11_500,
    prodBP: 12_500,
    goal: Goal.Win,
    stars: [1000 * MG, 4450 * MG, 7050 * MG],
    nuggets: 30,
  }),
  level({
    chapter: 8,
    name: "Baron Glitter",
    line: "The richest Slime in the deep. His gold never sleeps.",
    race: Race.Goblin,
    bot: BotLevel.Easy,
    seconds: 270,
    open: allBuildings | upgrades | OpenHeroes,
    botAttacks: raid,
    botStock: 200 * MG,
    goal: Goal.Win,
    prodBP: 13_500,
    stars: [1450 * MG, 6500 * MG, 29_200 * MG],
    nuggets: 55,
    title: "baron-breaker",
  }),

  // Chapter 9: two goals at once.
  level({
    chapter: 9,
    name: "Busy Hands",
    line: "Mine by hand and build Prospectors. Both, please.",
    race: Race.Gnome,
    bot: BotLevel.Easy,
    seconds: 180,
    open: mines | upgrades,
    goal: Goal.HandMined,
    target: 2_250 * MG,
    goal2: Goal.Prospectors,
    target2: 6,
    stars: [400 * MG, 1700 * MG, 2650 * MG],
    nuggets: 25,
  }),
  level({
    chapter: 9,
    name: "Rat Race",
    line: "Win, and keep the rats out while you do.",
    race: Race.Goblin,
    bot: BotLevel.Easy,
    seconds: 210,
    open: mines | upgrades | guard,
    botAttacks: rats,
    goal: Goal.Win,
    goal2: Goal.Chase,
    target2: 36,
    botProdBP: 9_000,
    stars: [450 * MG, 2050 * MG, 3300 * MG],
    nuggets: 30,
  }),
  level({
    chapter: 9,
    name: "Bridge Keepers",
    line: "Two trolls, one duel. Knock them out and still come out ahead.",
    race: Race.Sprite,
    bot: BotLevel.Easy,
    seconds: 240,
    open: allBuildings | upgrades,
    trolls: 2,
    goal: Goal.Trolls,
    target: 2,
    goal2: Goal.Win,
    stars: [750 * MG, 3300 * MG, 5200 * MG],
    nuggets: 30,
  }),
  level({
    chapter: 9,
    name: "The Twins",
    line: "Two thieves, one plan: steal your hoard twice.",
    race: Race.Goblin,
    bot: BotLevel.Easy,
    seconds: 240,
    open: allBuildings | upgrades | OpenHeroes,
    botAttacks: raid,
    goal: Goal.Win,
    goal2: Goal.RaidLoss,
    target2: 2_000 * MG,
    buildBP: 7_000,
    tapBP: 11_500,
    stars: [950 * MG, 4150 * MG, 19_850 * MG],
    nuggets: 55,
    title: "two-fisted",
  }),

  // Chapter 10: water in the tunnels.
  level({
    chapter: 10,
    name: "Wet Feet",
    line: "Water slows your buildings, but the wet crystal shines.",
    race: Race.Gnome,
    bot: BotLevel.Easy,
    seconds: 210,
    open: allBuildings | upgrades,
    prodBP: 8_000,
    goal: Goal.Win,
    tapBP: 11_000,
    stars: [550 * MG, 2500 * MG, 3850 * MG],
    nuggets: 30,
  }),
  level({
    chapter: 10,
    name: "Bailing Out",
    line: "The pumps are slow. Your hands are not.",
    race: Race.Sprite,
    bot: BotLevel.Easy,
    seconds: 240,
    open: allBuildings | upgrades,
    prodBP: 7_000,
    tapBP: 12_000,
    goal: Goal.Win,
    goal2: Goal.HandMined,
    target2: 5_100 * MG,
    stars: [750 * MG, 3400 * MG, 5200 * MG],
    nuggets: 30,
  }),
  level({
    chapter: 10,
    name: "High Tide",
    line: "The rats swim in with the water. Your guards must hold.",
    race: Race.Goblin,
    bot: BotLevel.Easy,
    seconds: 210,
    open: mines | upgrades | guard,
    botAttacks: rats,
    prodBP: 8_000,
    flags: NoChase,
    goal: Goal.Chase,
    target: 40,
    stars: [450 * MG, 2050 * MG, 3200 * MG],
    nuggets: 30,
  }),
  level({
    chapter: 10,
    name: "The Drowned Foreman",
    line: "He knows every flooded shaft. You know how to swim.",
    race: Race.Dwarf,
    bot: BotLevel.Normal,
    seconds: 270,
    open: all,
    attacks: rats,
    botAttacks: rats | caveIn,
    prodBP: 9_000,
    goal: Goal.Win,
    tapBP: 11_500,
    stars: [1050 * MG, 4700 * MG, 6750 * MG],
    nuggets: 55,
    title: "tide-turner",
  }),

  // Chapter 11: thieves.
  level({
    chapter: 11,
    name: "Pickpockets",
    line: "Light fingers everywhere. Keep your hoard close.",
    race: Race.Goblin,
    bot: BotLevel.Easy,
    seconds: 210,
    open: allBuildings | upgrades,
    botAttacks: raid,
    buildBP: 8_000,
    goal: Goal.RaidLoss,
    target: 1_200 * MG,
    stars: [400 * MG, 1900 * MG, 3450 * MG],
    nuggets: 30,
  }),
  level({
    chapter: 11,
    name: "Locked Vaults",
    line: "Strongboxes are cheap today. Win, and lose little.",
    race: Race.Goblin,
    bot: BotLevel.Easy,
    seconds: 240,
    open: allBuildings | upgrades,
    botAttacks: raid,
    buildBP: 6_000,
    goal: Goal.Win,
    goal2: Goal.RaidLoss,
    target2: 1_500 * MG,
    stars: [1750 * MG, 7900 * MG, 17_250 * MG],
    nuggets: 30,
  }),
  level({
    chapter: 11,
    name: "Turnabout",
    line: "You are the thief now. Raid them dry.",
    race: Race.Dwarf,
    bot: BotLevel.Normal,
    seconds: 240,
    open: allBuildings | upgrades,
    attacks: raid,
    you: Race.Goblin,
    goal: Goal.Win,
    stars: [750 * MG, 3300 * MG, 4850 * MG],
    nuggets: 30,
  }),
  level({
    chapter: 11,
    name: "Kingpin Krag",
    line: "He runs every gang in the deep. Lock up and fight back.",
    race: Race.Goblin,
    bot: BotLevel.Easy,
    seconds: 270,
    open: allBuildings | upgrades | OpenHeroes,
    attacks: fight,
    botAttacks: raid | rats,
    goal: Goal.Win,
    goal2: Goal.RaidLoss,
    target2: 3_500 * MG,
    buildBP: 7_000,
    tapBP: 11_500,
    stars: [800 * MG, 3500 * MG, 23_800 * MG],
    nuggets: 60,
    title: "vault-keeper",
  }),

  // Chapter 12: glass that pays double and breaks.
  level({
    chapter: 12,
    name: "Brittle Seams",
    line: "Glass pays a little more per tap, and building here costs dear.",
    race: Race.Gnome,
    bot: BotLevel.Easy,
    seconds: 210,
    open: allBuildings | upgrades,
    tapBP: 11_500,
    buildBP: 15_000,
    goal: Goal.Win,
    stars: [550 * MG, 2550 * MG, 3900 * MG],
    nuggets: 30,
  }),
  level({
    chapter: 12,
    name: "Shard Storm",
    line: "Glass falls from the roof. Clear the shards and keep mining.",
    race: Race.Dwarf,
    bot: BotLevel.Easy,
    seconds: 240,
    open: allBuildings | upgrades | guard,
    botAttacks: caveIn | rats,
    goal: Goal.Win,
    goal2: Goal.Chase,
    target2: 68,
    stars: [500 * MG, 2200 * MG, 3400 * MG],
    nuggets: 30,
  }),
  level({
    chapter: 12,
    name: "Hall of Echoes",
    line: "Every tap echoes, and a troll hears it.",
    race: Race.Gnome,
    bot: BotLevel.Easy,
    seconds: 180,
    open: mines | upgrades,
    trolls: 1,
    you: Race.Sprite,
    tapBP: 12_500,
    goal: Goal.HandMined,
    target: 3_750 * MG,
    goal2: Goal.Trolls,
    target2: 1,
    stars: [550 * MG, 2550 * MG, 3950 * MG],
    nuggets: 30,
  }),
  level({
    chapter: 12,
    name: "The Glass Golem",
    line: "Clear as crystal, hard as stone.",
    race: Race.Dwarf,
    bot: BotLevel.Normal,
    seconds: 270,
    open: all,
    attacks: fight | trap,
    botAttacks: fight | trap,
    botProdBP: 11_500,
    tapBP: 12_500,
    goal: Goal.Win,
    stars: [1150 * MG, 5150 * MG, 7750 * MG],
    nuggets: 60,
    title: "glass-breaker",
  }),

  // Chapter 13: Wisps and their traps.
  level({
    chapter: 13,
    name: "Will o' the Wisp",
    line: "Lights that lead you astray. Let your guards clear the traps.",
    race: Race.Sprite,
    bot: BotLevel.Normal,
    seconds: 180,
    open: mines | upgrades | guard,
    botAttacks: trap,
    flags: NoChase,
    goal: Goal.Chase,
    target: 5,
    stars: [350 * MG, 1650 * MG, 2550 * MG],
    nuggets: 30,
  }),
  level({
    chapter: 13,
    name: "Lantern Light",
    line: "Darkness slows your buildings. Tap to see.",
    race: Race.Sprite,
    bot: BotLevel.Easy,
    seconds: 240,
    open: allBuildings | upgrades,
    botAttacks: trap,
    prodBP: 7_500,
    tapBP: 12_000,
    goal: Goal.Win,
    stars: [800 * MG, 3450 * MG, 5350 * MG],
    nuggets: 30,
  }),
  level({
    chapter: 13,
    name: "Firefly Swarm",
    line: "A thousand little lights, each one hungry.",
    race: Race.Sprite,
    bot: BotLevel.Easy,
    seconds: 240,
    open: allBuildings | upgrades | guard,
    botAttacks: rats | trap,
    goal: Goal.Win,
    goal2: Goal.Chase,
    target2: 50,
    botProdBP: 9_500,
    stars: [500 * MG, 2350 * MG, 3600 * MG],
    nuggets: 30,
  }),
  level({
    chapter: 13,
    name: "Queen of Sparks",
    line: "She dances faster than your eyes. Trap her before she traps you.",
    race: Race.Sprite,
    bot: BotLevel.Normal,
    seconds: 270,
    open: all,
    attacks: trap,
    botAttacks: trap | rats,
    goal: Goal.Win,
    botProdBP: 9_750,
    stars: [1000 * MG, 4400 * MG, 6400 * MG],
    nuggets: 60,
    title: "spark-catcher",
  }),

  // Chapter 14: the Slimes' home.
  level({
    chapter: 14,
    name: "Tight Squeeze",
    line: "Narrow tunnels: only Prospectors fit.",
    race: Race.Goblin,
    bot: BotLevel.Easy,
    seconds: 210,
    open: bit(Building.Prospector) | upgrades,
    buildBP: 9_000,
    goal: Goal.Win,
    stars: [550 * MG, 2550 * MG, 3850 * MG],
    nuggets: 30,
  }),
  level({
    chapter: 14,
    name: "Slime Trails",
    line: "Everything is sticky. Building costs more, but mines more.",
    race: Race.Goblin,
    bot: BotLevel.Easy,
    seconds: 240,
    open: allBuildings | upgrades,
    buildBP: 12_000,
    prodBP: 12_000,
    goal: Goal.Win,
    stars: [750 * MG, 3250 * MG, 5200 * MG],
    nuggets: 30,
  }),
  level({
    chapter: 14,
    name: "Warren Swarm",
    line: "They come in numbers. Stand your ground.",
    race: Race.Goblin,
    bot: BotLevel.Easy,
    seconds: 240,
    open: allBuildings | upgrades | guard,
    botAttacks: rats,
    goal: Goal.Win,
    goal2: Goal.Chase,
    target2: 40,
    stars: [550 * MG, 2450 * MG, 3850 * MG],
    nuggets: 35,
  }),
  level({
    chapter: 14,
    name: "Mother Slime",
    line: "She is huge, she is hungry, and she started first.",
    race: Race.Goblin,
    bot: BotLevel.Easy,
    seconds: 270,
    open: all,
    attacks: fight,
    botAttacks: fight,
    botStock: 150 * MG,
    botProdBP: 8_500,
    goal: Goal.Win,
    stars: [900 * MG, 3950 * MG, 6400 * MG],
    nuggets: 60,
    title: "slime-slayer",
  }),

  // Chapter 15: the bottom of the mine.
  level({
    chapter: 15,
    name: "No Light",
    line: "Pitch black. The crystal is out of reach.",
    race: Race.Dwarf,
    bot: BotLevel.Easy,
    seconds: 240,
    open: allBuildings | guard | OpenHeroes,
    botAttacks: caveIn,
    flags: NoTap,
    goal: Goal.Win,
    prodBP: 16_000,
    stars: [450 * MG, 2050 * MG, 3150 * MG],
    nuggets: 35,
  }),
  level({
    chapter: 15,
    name: "Pressure",
    line: "Deep down, everything costs more and gives less.",
    race: Race.Gnome,
    bot: BotLevel.Easy,
    seconds: 240,
    open: allBuildings | upgrades,
    buildBP: 12_500,
    prodBP: 9_000,
    tapBP: 12_000,
    goal: Goal.Win,
    stars: [800 * MG, 3450 * MG, 5300 * MG],
    nuggets: 35,
  }),
  level({
    chapter: 15,
    name: "The Long Fall",
    line: "A long way down to the bottom. Pace yourself.",
    race: Race.Gnome,
    bot: BotLevel.Easy,
    seconds: 330,
    open: allBuildings | upgrades | OpenHeroes,
    botProdBP: 8_500,
    goal: Goal.Win,
    stars: [4150 * MG, 18_550 * MG, 27_400 * MG],
    nuggets: 35,
  }),
  level({
    chapter: 15,
    name: "The Abyss Warden",
    line: "Nothing gets past the warden. Not rats, not thieves, not you.",
    race: Race.Dwarf,
    bot: BotLevel.Normal,
    seconds: 270,
    open: all,
    attacks: fight | trap,
    botAttacks: fight | trap,
    goal: Goal.Win,
    botProdBP: 9_500,
    stars: [850 * MG, 3900 * MG, 6150 * MG],
    nuggets: 65,
    title: "abyss-walker",
  }),

  // Chapter 16: the crown.
  level({
    chapter: 16,
    name: "Royal Guard",
    line: "The King's guards chase every intruder. Chase theirs too.",
    race: Race.Dwarf,
    bot: BotLevel.Normal,
    seconds: 240,
    open: all,
    botAttacks: rats,
    goal: Goal.Win,
    goal2: Goal.Chase,
    target2: 40,
    stars: [550 * MG, 2350 * MG, 3850 * MG],
    nuggets: 35,
  }),
  level({
    chapter: 16,
    name: "Treasury",
    line: "Gold everywhere, and a king who wants it back.",
    race: Race.Goblin,
    bot: BotLevel.Easy,
    seconds: 240,
    open: allBuildings | upgrades | OpenHeroes,
    botAttacks: raid,
    goal: Goal.Win,
    goal2: Goal.RaidLoss,
    target2: 2_000 * MG,
    buildBP: 7_000,
    stars: [750 * MG, 3350 * MG, 17_500 * MG],
    nuggets: 35,
  }),
  level({
    chapter: 16,
    name: "The Throne Room",
    line: "One step from the crown. Every rule you learned, at once.",
    race: Race.Sprite,
    bot: BotLevel.Normal,
    seconds: 270,
    open: all,
    attacks: fight,
    botAttacks: fight,
    trolls: 1,
    tapBP: 12_500,
    buildBP: 11_000,
    botProdBP: 11_000,
    goal: Goal.Win,
    goal2: Goal.Trolls,
    target2: 1,
    stars: [1050 * MG, 4750 * MG, 7500 * MG],
    nuggets: 40,
  }),
  level({
    chapter: 16,
    name: "The Mine King",
    line: "He owns every crystal in the deep. Take the crown.",
    race: Race.Gnome,
    bot: BotLevel.Hard,
    seconds: 300,
    open: all,
    attacks: fight | trap,
    botAttacks: fight | trap,
    botStock: 200 * MG,
    botProdBP: 8_000,
    goal: Goal.Win,
    stars: [850 * MG, 3900 * MG, 7200 * MG],
    nuggets: 100,
    title: "king-of-the-mine",
  }),
].map((l, i) => ({ ...l, n: i + 1 }));

/** The keys of a level's settings, in the order the realm lists them (`LevelsJSON`). */
const settingKeys = [
  "chapter",
  "name",
  "line",
  "race",
  "bot",
  "seconds",
  "stock",
  "open",
  "attacks",
  "botAttacks",
  "trolls",
  "goal",
  "target",
  "stars",
  "nuggets",
  "title",
  "you",
  "tapBP",
  "buildBP",
  "prodBP",
  "botProdBP",
  "botStock",
  "flags",
  "goal2",
  "target2",
] as const satisfies ReadonlyArray<keyof LevelDef>;

/**
 * A level's settings as AddLevel reads them, and SetLevel after the level
 * number: "key=value" pairs separated by ";", the stars by ",". The texts
 * hold no ";" (the realm refuses it).
 */
const levelSettings = (l: LevelDef) =>
  settingKeys.map((k) => `${k}=${k === "stars" ? l.stars.join(",") : l[k]}`).join(";");

/** A level read from the chain, its rules neutral where the realm leaves them out (one deployed before them). */
export const withRules = (l: LevelDef): LevelDef => ({ ...neutralRules(l.stock), ...l });

/**
 * The realm calls that bring the chain's campaign to the seed one: the
 * chapters and levels missing, then the levels whose settings changed.
 */
export function campaignCalls(chain: {
  chapters: string[];
  levels: LevelDef[];
}): Array<{ func: string; args: string[] }> {
  const calls: Array<{ func: string; args: string[] }> = [];
  seedChapters.forEach((name, i) => {
    if (i >= chain.chapters.length) calls.push({ func: "AddChapter", args: [name] });
    else if (chain.chapters[i] !== name) calls.push({ func: "SetChapter", args: [String(i + 1), name] });
  });
  seedLevels.forEach((l, i) => {
    const have = chain.levels[i] && withRules(chain.levels[i]);
    if (!have) calls.push({ func: "AddLevel", args: [levelSettings(l)] });
    else if (levelSettings(have) !== levelSettings(l))
      calls.push({ func: "SetLevel", args: [String(l.n), levelSettings(l)] });
  });
  return calls;
}

export class CampaignError extends DomainError {}

/** Whether a player with these best stars by level may play level n: the first, and each one after a level cleared. */
const isOpen = (best: number[], n: number) => n === 1 || (best[n - 2] ?? 0) > 0;

export interface CampaignDeps {
  store: KeyValueStorage;
  challenges: Challenges;
  /** The realm's LevelsJSON(), or null when the chain is not connected. */
  readChain: (() => Promise<string>) | null;
  realm: string;
  /** Seconds the levels read from the chain are kept. */
  cacheFor?: number;
  clock: () => number;
  /** The address under which a key's progress is kept: the same for every key of a player (homes.ts). The key itself when left out. */
  home?: (address: string) => string;
}

interface Levels {
  chapters: string[];
  levels: LevelDef[];
  fromChain: boolean;
  at: number;
}

export class Campaign {
  private cached: Levels | null = null;

  constructor(private readonly deps: CampaignDeps) {}

  /** The levels: the chain's, read again after a minute; the server's own copy while the chain does not answer or has none yet. */
  async levels(): Promise<Levels> {
    const t = this.deps.clock();
    if (this.cached && t - this.cached.at < (this.deps.cacheFor ?? 60)) return this.cached;
    let fresh: Levels = { chapters: seedChapters, levels: seedLevels, fromChain: false, at: t };
    if (this.deps.readChain) {
      try {
        const raw = JSON.parse(await this.deps.readChain()) as { chapters: string[]; levels: LevelDef[] };
        if (raw.levels.length > 0)
          fresh = { chapters: raw.chapters, levels: raw.levels.map(withRules), fromChain: true, at: t };
      } catch (err) {
        console.warn(`campaign: ${messageOf(err)}; playing the server's copy`);
      }
    }
    this.cached = fresh;
    return fresh;
  }

  /** Forgets the levels read, after the admin changed them. */
  forget() {
    this.cached = null;
  }

  /** Where a player's stars are kept: under their home, so that every key of theirs sees them. */
  private key(address: string): string {
    return `campaign/${this.deps.home?.(address) ?? address}`;
  }

  private best(address: string): number[] {
    return JSON.parse(this.deps.store.get(this.key(address)) ?? "[]") as number[];
  }

  async view(address: string): Promise<CampaignView> {
    const { chapters, levels, fromChain } = await this.levels();
    const best = this.best(address);
    return {
      chapters,
      levels,
      best: levels.map((_, i) => best[i] ?? 0),
      open: levels.map((_, i) => isOpen(best, i + 1)),
      fromChain,
      realm: this.deps.realm,
    };
  }

  /** The settings of level n, when the player has opened it. */
  async opened(address: string, n: number): Promise<LevelDef> {
    const { levels } = await this.levels();
    const def = levels[n - 1];
    if (!Number.isInteger(n) || !def) throw new CampaignError("no such level");
    if (!isOpen(this.best(address), n)) throw new CampaignError(`clear level ${n - 1} first`);
    return def;
  }

  /**
   * Counts a settled story level for its player: the best stars, and on the
   * first clear the nuggets and the title. Writes all of it on the level's
   * result, for the end screen.
   */
  settle(m: MatchState) {
    const lv = m.level;
    const r = lv?.result;
    const s = m.seats.find((x) => !x.bot);
    if (!lv || !r || !s) return;
    const best = this.best(s.address);
    const before = best[lv.n - 1] ?? 0;
    const first = r.cleared && before === 0;
    if (r.stars > before) {
      while (best.length < lv.n) best.push(0);
      best[lv.n - 1] = r.stars;
      this.deps.store.set(this.key(s.address), JSON.stringify(best));
    }
    // The levels as last read; after a restart, the server's own copy.
    const levels = this.cached?.levels ?? seedLevels;
    const def = levels[lv.n - 1];
    const nuggets = first ? (def?.nuggets ?? 0) : 0;
    const title = first ? (def?.title ?? "") : "";
    if (nuggets > 0) this.deps.challenges.giveNuggets(s.address, nuggets);
    if (title) this.deps.challenges.giveLooks(s.address, [title]);
    const total = levels.length;
    Object.assign(r, {
      first,
      nuggets,
      title,
      best: Math.max(before, r.stars),
      next: r.cleared && lv.n < total ? lv.n + 1 : 0,
    });
  }
}
