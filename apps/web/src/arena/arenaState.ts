import type { Decorations, Skins } from "@kingofthemine/core";
import type { CharacterKind } from "./mascots.ts";

// What the arena draws (ArenaState), as ArenaView.tsx computes it from the
// match the server sent, and the taps it hands back (ArenaCallbacks). No
// rule of the game lives in the arena: it only draws this.

export type HeroState = "ready" | "wait" | "on";

export interface HeroSpot {
  /** The Hero enum value, given back to onHero. */
  hero: number;
  kind: CharacterKind;
  state: HeroState;
  /** How full its ring is, from 0 to 1. */
  share: number;
  label: string;
  detail: string;
}

export interface SideState {
  /** The race's miner. */
  miner: CharacterKind;
  /** How big the hoard is, from 0 to 1. */
  hoard: number;
  buildings: { prospector: number; shaft: number; forge: number; box: number; guard: number };
  heroes: HeroSpot[];
  overtime: boolean;
  shielded: boolean;
  automaton: boolean;
  /** The intruders in this mine: rats, thieves, traps and rocks. */
  intruders: IntruderSpot[];
  /** While its Guard posts tap intruders, the seconds between two taps (MatchView.guardTapEvery); absent or 0 when they do not. */
  guardEvery?: number;
  leads: boolean;
  /** The skins this side wears; absent for the base skins. */
  skins?: Skins;
  /** The decorations this side wears: a hat on its mascot, props at the rim of its island, the style of my gains; absent when none. */
  decorations?: Decorations;
  /** The gesture its mascot plays now (an emote of the shop), or null. */
  gesture?: string | null;
  /** What its player said lately, in a bubble over its mascot: who, the phrase, and a key new with each phrase; null when nothing. */
  saying?: { name: string; text: string; key: string } | null;
}

/** One intruder in a mine: a rat that eats, a thief that runs to the bridge, a trap that cuts the mining, a rock on a building. */
export interface IntruderSpot {
  /** The attack's id and the intruder's place in it: what a tap names. */
  attack: number;
  index: number;
  kind: "rat" | "thief" | "trap" | "rock";
  /** A trap: its setting (0 Jaw trap, 1 glue, 2 brambles). */
  setting?: number;
  /** A short text before its dots: a trap's cut. */
  label?: string;
  /** Taps it still takes, and took when it landed: the dots over it. */
  taps: number;
  maxTaps: number;
  /** A thief: how far it is on its way to the bridge, from 0 to 1, and how much of the way it runs per second. */
  progress: number;
  speed: number;
  /** A rock: the building it fell on. */
  building?: "prospector" | "shaft" | "forge";
  /** The skin of the attacker's attacks (its raiders). */
  theme?: string;
}

export interface FlyingAttack {
  id: number;
  kind: "rats" | "raid" | "caveIn" | "trap";
  /** A trap: its setting. */
  setting?: number;
  /** Sent by the viewpoint (it climbs to the opponent), or coming at it. */
  ours: boolean;
  /** From 0 at launch to 1 at arrival. */
  progress: number;
  label: string;
  /** The skin of the sender's attacks (its raiders). */
  theme?: string;
}

export interface ArenaState {
  me: SideState;
  them: SideState | null;
  attacks: FlyingAttack[];
  /** The troll in the tunnel, while it stands: its health and the tag above it. */
  troll: { hp: number; maxHp: number; label: string } | null;
  /** Whether tapping the crystal mines now. */
  open: boolean;
}

export interface ArenaCallbacks {
  /** A tap on the crystal; returns the text to float (the gain), or null when it did not count. */
  onMine(): string | null;
  /** A tap on one of my heroes; returns the text to float (the power, or why not). */
  onHero(hero: number): string;
  /** A tap on the troll; returns the text to float. */
  onTroll(): string;
  /** A tap on an intruder in my mine: the text to float ("" for none), and whether the tap counted. */
  onChase(attack: number, index: number): { text: string; counted: boolean };
}
