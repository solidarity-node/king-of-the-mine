import { Race } from "@kingofthemine/core";

// The faces of the races: the cave folk, cut from the
// home page's image (public/art/home-race.webp). They are
// images of the app only: the realms' pages keep the drawings of art/, which
// go on chain as vectors.

/** The portrait of each race, served with the app. */
export const racePortrait: Record<Race, string> = {
  [Race.Gnome]: "/races/growers.webp",
  [Race.Goblin]: "/races/slimes.webp",
  [Race.Dwarf]: "/races/golems.webp",
  [Race.Sprite]: "/races/wisps.webp",
};

/** A race's portrait. Decorative. */
export function RaceArt({ race, size }: { race: number; size: number }) {
  return (
    <img
      className="art race-art"
      src={racePortrait[race as Race] ?? racePortrait[Race.Gnome]}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}
