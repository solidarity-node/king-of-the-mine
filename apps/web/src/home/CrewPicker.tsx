import type { PlayerProfile, Race } from "@kingofthemine/core";
import { RaceArt } from "../ui/RaceArt.tsx";
import { races } from "../lib/names.ts";
import { raceLock } from "../profile/useProfile.ts";

/** "Your crew": the four races as cards with their style, and the one picked with its perks or its lock. */
export function CrewPicker({
  race,
  profile,
  perks,
  onRace,
}: {
  race: Race;
  profile: PlayerProfile | null;
  /** What the race picked does differently, from the server's help facts. */
  perks: string;
  onRace: (race: Race) => void;
}) {
  const picked = races.find((entry) => entry.race === race) ?? races[0]!;
  const lock = raceLock(profile, race);
  return (
    <>
      <h2 className="home-title">Your crew</h2>
      <div className="home-crew" role="radiogroup" aria-label="Your race">
        {races.map((crew) => {
          const locked = raceLock(profile, crew.race);
          return (
            <button
              type="button"
              key={crew.race}
              role="radio"
              aria-checked={race === crew.race}
              className={race === crew.race ? "on" : ""}
              onClick={() => onRace(crew.race)}
            >
              <RaceArt race={crew.race} size={52} />
              <span>{locked ? `🔒 Lv ${locked}` : crew.style}</span>
            </button>
          );
        })}
      </div>
      <div className="home-who" aria-live="polite">
        <b>
          {picked.name} <span className="home-style">{picked.style}</span>
        </b>
        <small>{lock ? `Unlocks at level ${lock}: play matches to gain experience.` : perks}</small>
      </div>
    </>
  );
}
