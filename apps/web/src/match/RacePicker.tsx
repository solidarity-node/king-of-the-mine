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
  onChange: (r: Race) => void;
  lockOf?: (r: Race) => number;
  perksOf: (r: Race) => string;
}) {
  return (
    <div className="races" role="radiogroup" aria-label="Race">
      {races.map((r) => {
        const lock = lockOf?.(r.race) ?? 0;
        return (
          <button
            key={r.race}
            type="button"
            role="radio"
            aria-checked={value === r.race}
            disabled={lock > 0}
            className={`race ${value === r.race ? "selected" : ""} ${lock ? "locked" : ""}`}
            style={{ "--race": r.color } as React.CSSProperties}
            onClick={() => onChange(r.race)}
          >
            <RaceArt race={r.race} size={56} />
            <span className="race-name">{r.name}</span>
            <span className="race-style">{lock ? `🔒 Level ${lock}` : r.style}</span>
            {value === r.race && <span className="race-perks">{perksOf(r.race)}</span>}
          </button>
        );
      })}
    </div>
  );
}
