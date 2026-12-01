import { Race, artDataUrl, avatarArt, raceArt } from "@clickerwars/core";
import { racePortrait } from "./RaceArt.tsx";

/** The avatar a player shows: the one they chose, or else the mascot of the race of their last match. */
export function avatarIndex(p: { avatar: number; race?: number }): number {
  if (p.avatar >= 0 && p.avatar < avatarArt.length) return p.avatar;
  return p.race !== undefined && p.race >= 0 ? p.race : 0; // the first avatars are the race mascots, in race order
}

/** An avatar, tinted when it is a level avatar. Decorative. */
export function Avatar({ index, size }: { index: number; size: number }) {
  const a = avatarArt[index] ?? avatarArt[0]!;
  // The race mascots, plain or tinted, show the race's portrait (RaceArt.tsx).
  const race = ([Race.Gnome, Race.Goblin, Race.Dwarf, Race.Sprite] as const).find((r) => raceArt[r] === a.art);
  const src = race === undefined ? artDataUrl(a.art) : racePortrait[race];
  return <img className={`art avatar ${race === undefined ? "" : "race-art"} ${a.tint ? `tint-${a.tint}` : ""}`} src={src} width={size} height={size} alt="" aria-hidden="true" draggable={false} />;
}
