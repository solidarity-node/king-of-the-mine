import { artSvg } from "./art.generated.ts";
import { AttackKind, Building, Hero, Race } from "./types.ts";

export { artSvg };
export type ArtName = keyof typeof artSvg;

/** The art as a data URL, for an <img> on the web or in a webview. React
 * Native renders the raw string from artSvg with SvgXml instead. */
export function artDataUrl(name: ArtName): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(artSvg[name])}`;
}

/**
 * The avatars a player can choose, by the number
 * the chain keeps: the race mascots, the heroes, then the level avatars,
 * the same drawings tinted for the titles. The level each needs comes from
 * the server (PlayerProfile.avatarLevels).
 */
export const avatarArt: Array<{ art: ArtName; name: string; tint?: "bronze" | "silver" | "gold" | "crystal" }> = [
  { art: "gnome-tinkerer", name: "Gnome" },
  { art: "goblin-raider", name: "Goblin" },
  { art: "dwarf-warden", name: "Dwarf" },
  { art: "sprite-swarm", name: "Sprites" },
  { art: "hero-foreman", name: "Foreman" },
  { art: "hero-engineer", name: "Engineer" },
  { art: "hero-rat-tamer", name: "Rat Tamer" },
  { art: "hero-pilferer", name: "Pilferer" },
  { art: "hero-sentinel", name: "Sentinel" },
  { art: "hero-ferret-breeder", name: "Ferret Breeder" },
  { art: "gnome-tinkerer", name: "Bronze Gnome", tint: "bronze" },
  { art: "dwarf-warden", name: "Silver Dwarf", tint: "silver" },
  { art: "goblin-raider", name: "Gold Goblin", tint: "gold" },
  { art: "sprite-swarm", name: "Crystal Sprites", tint: "crystal" },
];

export const raceArt: Record<Race, ArtName> = {
  [Race.Gnome]: "gnome-tinkerer",
  [Race.Goblin]: "goblin-raider",
  [Race.Dwarf]: "dwarf-warden",
  [Race.Sprite]: "sprite-swarm",
};

export const buildingArt: Record<Building, ArtName> = {
  [Building.Burrow]: "burrow",
  [Building.Prospector]: "prospector",
  [Building.MineShaft]: "mine-shaft",
  [Building.CrystalForge]: "crystal-forge",
  [Building.Strongbox]: "strongbox",
  [Building.GuardPost]: "hero-sentinel",
};

export const heroArt: Record<Hero, ArtName> = {
  [Hero.Foreman]: "hero-foreman",
  [Hero.Engineer]: "hero-engineer",
  [Hero.RatTamer]: "hero-rat-tamer",
  [Hero.Pilferer]: "hero-pilferer",
  [Hero.Sentinel]: "hero-sentinel",
  [Hero.FerretBreeder]: "hero-ferret-breeder",
};

export const attackArt: Record<AttackKind, ArtName> = {
  [AttackKind.Rats]: "rats",
  [AttackKind.Raid]: "raid",
  [AttackKind.CaveIn]: "cave-in",
  [AttackKind.Intercept]: "raid",
  [AttackKind.Convoy]: "gem",
  [AttackKind.Trap]: "traps",
};
