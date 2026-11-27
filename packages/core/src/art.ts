import { artSvg } from "./art.generated.ts";
import { AttackKind, Building, Hero, Race } from "./types.ts";

export { artSvg };
export type ArtName = keyof typeof artSvg;

/** The art as a data URL, for an <img> on the web or in a webview. React
 * Native renders the raw string from artSvg with SvgXml instead. */
export function artDataUrl(name: ArtName): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(artSvg[name])}`;
}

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
};
