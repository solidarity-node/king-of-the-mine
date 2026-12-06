import { Race, artDataUrl, avatarArt, raceArt } from "@kingofthemine/core";
import { racePortrait } from "./RaceArt.tsx";

/** The avatar a player shows: the one they chose, or else the mascot of the race of their last match. */
export function avatarIndex(player: { avatar: number; race?: number }): number {
  if (player.avatar >= 0 && player.avatar < avatarArt.length) return player.avatar;
  return player.race !== undefined && player.race >= 0 ? player.race : 0; // the first avatars are the race mascots, in race order
}

/** An avatar, tinted when it is a level avatar. Decorative. */
export function Avatar({ index, size }: { index: number; size: number }) {
  const avatar = avatarArt[index] ?? avatarArt[0]!;
  // The race mascots, plain or tinted, show the race's portrait (RaceArt.tsx).
  const race = ([Race.Gnome, Race.Goblin, Race.Dwarf, Race.Sprite] as const).find(
    (candidate) => raceArt[candidate] === avatar.art,
  );
  const src = race === undefined ? artDataUrl(avatar.art) : racePortrait[race];
  return (
    <img
      className={`art avatar ${race === undefined ? "" : "race-art"} ${avatar.tint ? `tint-${avatar.tint}` : ""}`}
      src={src}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}
