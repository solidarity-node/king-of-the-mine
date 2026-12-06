import { skinCategories, type SkinCategory, type Skins } from "@kingofthemine/core";

// The themes of the shop's skins: a
// palette, materials and accessories on the same shapes. A skin changes the
// style, never the information: Rats stay grey rats, a raid stays a sack, a
// hero keeps its hat and its ring, the miner's pickaxe stays a pickaxe.
// "base" is the game's own skin; "founder" only dresses the crystal.

export type Decor = "none" | "lava" | "snow" | "moss";

export interface Theme {
  crystal: { color: string; emissive: string; light: string; base: string };
  /** top: null keeps the colour of the side (mine or theirs). */
  island: { top: string | null; under: string; stone: string; decor: Decor };
  buildings: {
    wood: string;
    plank: string;
    stone: string;
    rock: string;
    metal: string;
    glow: string | null;
    decor: Decor;
  };
  burst: { color: string; emissive: string; shape: "gem" | "ember" | "flake" | "leaf" };
  /**
   * The outfit of the heroes: an obsidian hat with horns, armour and
   * a cape for "lava"; snow, fur, a scarf and a cloak for "snow"; a crown of
   * leaves, flowers and a cloak of leaves for "moss". Each hero keeps its
   * hat, its tool and its ring, so everyone still knows who it is.
   */
  hero: Decor;
  /** The ferret's collar and the tie of a raid's sack. */
  trim: { color: string | null; glow: string | null };
  rats: "none" | "helmet" | "scarf" | "leaf";
  /** The pickaxe in the miner's hands: its handle, its head, a glow, and what decorates it. */
  pickaxe: { handle: string; head: string | null; glow: string | null; decor: Decor };
  /**
   * The cave folk, the races' mascots, in this skin: the Crystal
   * Grower's rock and crystals, the Gem Slime's jelly, the Rock Golem's
   * stone, the Spark Wisps' two lights; `decor` covers them in lava cracks,
   * snow or moss. They keep their shapes, so everyone still knows the race.
   */
  folk: {
    rock: string;
    golem: string;
    glow: string | null;
    gem: { color: string; emissive: string };
    slime: { color: string; emissive: string };
    tufts: string;
    wisps: [string, string];
    decor: Decor;
  };
}

const base: Theme = {
  crystal: { color: "#a47bff", emissive: "#6a2fd0", light: "#b07cff", base: "#3a2d57" },
  island: { top: null, under: "#2b2040", stone: "#6d5f8f", decor: "none" },
  buildings: {
    wood: "#8a5a35",
    plank: "#a86b3c",
    stone: "#5c5470",
    rock: "#8a85a0",
    metal: "#3a3346",
    glow: null,
    decor: "none",
  },
  burst: { color: "#a47bff", emissive: "#6a2fd0", shape: "gem" },
  hero: "none",
  trim: { color: null, glow: null },
  rats: "none",
  pickaxe: { handle: "#8a5a35", head: null, glow: null, decor: "none" },
  folk: {
    rock: "#a89077",
    golem: "#7d8fa3",
    glow: null,
    gem: { color: "#ffbf4a", emissive: "#c96a00" },
    slime: { color: "#7be35a", emissive: "#2f8a1a" },
    tufts: "#5fae3e",
    wisps: ["#5ef2ff", "#ff7ad9"],
    decor: "none",
  },
};

export const THEMES: Record<string, Theme> = {
  base,
  lava: {
    crystal: { color: "#ffa04a", emissive: "#ff3d00", light: "#ff7a2a", base: "#2b1f26" },
    island: { top: "#3d2b33", under: "#1d1218", stone: "#5a3a3a", decor: "lava" },
    buildings: {
      wood: "#3b2a2f",
      plank: "#4a3438",
      stone: "#3a2a30",
      rock: "#4a3438",
      metal: "#ff8a2a",
      glow: "#ff5a00",
      decor: "lava",
    },
    burst: { color: "#ffb347", emissive: "#ff5a00", shape: "ember" },
    hero: "lava",
    trim: { color: "#b8321f", glow: "#ff6a00" },
    rats: "helmet",
    pickaxe: { handle: "#2b1f26", head: "#ff8a2a", glow: "#ff5a00", decor: "lava" },
    folk: {
      rock: "#2b1f26",
      golem: "#3a2a30",
      glow: "#ff5a00",
      gem: { color: "#ffa04a", emissive: "#ff3d00" },
      slime: { color: "#ff6a2a", emissive: "#c42a00" },
      tufts: "#ff8a2a",
      wisps: ["#ffb347", "#ff4a1a"],
      decor: "lava",
    },
  },
  frost: {
    crystal: { color: "#c8f6ff", emissive: "#2aa7d6", light: "#8fe3ff", base: "#7fb6dc" },
    island: { top: "#d6eefc", under: "#5d8fb5", stone: "#a9d3ee", decor: "snow" },
    buildings: {
      wood: "#6f8fb0",
      plank: "#86a6c4",
      stone: "#9fc3dd",
      rock: "#b9d8ec",
      metal: "#e8fbff",
      glow: null,
      decor: "snow",
    },
    burst: { color: "#ffffff", emissive: "#7fe0ff", shape: "flake" },
    hero: "snow",
    trim: { color: "#f4fbff", glow: null },
    rats: "scarf",
    pickaxe: { handle: "#e8fbff", head: "#9fe6ff", glow: "#2aa7d6", decor: "snow" },
    folk: {
      rock: "#cfe9f7",
      golem: "#a9d3ee",
      glow: null,
      gem: { color: "#c8f6ff", emissive: "#2aa7d6" },
      slime: { color: "#9fe6ff", emissive: "#2a8fd6" },
      tufts: "#ffffff",
      wisps: ["#ffffff", "#8fe3ff"],
      decor: "snow",
    },
  },
  moss: {
    crystal: { color: "#86e8ad", emissive: "#1f9e5a", light: "#6be09a", base: "#3b5a3a" },
    island: { top: "#4f7a4a", under: "#2c3f2a", stone: "#6f8f5a", decor: "moss" },
    buildings: {
      wood: "#6b4a2a",
      plank: "#7d5a34",
      stone: "#5f6f4c",
      rock: "#7d8f68",
      metal: "#4a5a3a",
      glow: null,
      decor: "moss",
    },
    burst: { color: "#6be09a", emissive: "#1f9e5a", shape: "leaf" },
    hero: "moss",
    trim: { color: "#3bb37f", glow: null },
    rats: "leaf",
    pickaxe: { handle: "#6b4a2a", head: "#7d8f68", glow: null, decor: "moss" },
    folk: {
      rock: "#7d8f68",
      golem: "#6f7f62",
      glow: null,
      gem: { color: "#86e8ad", emissive: "#1f9e5a" },
      slime: { color: "#5fcf7f", emissive: "#1f7a3a" },
      tufts: "#3bb37f",
      wisps: ["#c8ff6b", "#6be09a"],
      decor: "moss",
    },
  },
  founder: { ...base, crystal: { color: "#ffd86b", emissive: "#a05cff", light: "#ffcf6b", base: "#3a2d57" } },
};

export const themeOf = (id: string | undefined): Theme => THEMES[id ?? "base"] ?? base;

/** Every category in the base skin. */
export const baseSkins: Skins = Object.fromEntries(skinCategories.map((category) => [category, "base"])) as Record<
  SkinCategory,
  string
>;

/** A key that changes when any skin changes. */
export const skinsKey = (skins: Skins | undefined) =>
  skins ? skinCategories.map((category) => skins[category]).join(",") : "";
