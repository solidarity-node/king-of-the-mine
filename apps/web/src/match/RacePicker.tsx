import type { Race } from "@kingofthemine/core";
import { RaceArt } from "../ui/RaceArt.tsx";
import { races } from "../lib/names.ts";

/**
 * The races to pick from; `lockOf` gives the level a race still needs, 0
 * when it is unlocked. Only the selected race shows its perks, from the
 * server's help facts (`perksOf`).
 */
export function RacePicker({
  value,
  onChange,
  lockOf,
  perksOf,
}: {
  value: Race;
  onChange: (race: Race) => void;
  lockOf?: (race: Race) => number;
  perksOf: (race: Race) => string;
}) {
  return (
    <div className="races" role="radiogroup" aria-label="Race">
      {races.map((entry) => {
        const lock = lockOf?.(entry.race) ?? 0;
        return (
          <button
            key={entry.race}
            type="button"
            role="radio"
            aria-checked={value === entry.race}
            disabled={lock > 0}
            className={`race ${value === entry.race ? "selected" : ""} ${lock ? "locked" : ""}`}
            style={{ "--race": entry.color } as React.CSSProperties}
            onClick={() => onChange(entry.race)}
          >
            <RaceArt race={entry.race} size={56} />
            <span className="race-name">{entry.name}</span>
            <span className="race-style">{lock ? `🔒 Level ${lock}` : entry.style}</span>
            {value === entry.race && <span className="race-perks">{perksOf(entry.race)}</span>}
          </button>
        );
      })}
    </div>
  );
}
