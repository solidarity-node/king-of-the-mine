import { raceArt, type Race } from "@clickerwars/core";
import { Art } from "./Art.tsx";
import { races } from "./names.ts";

/** The races to pick from; `lockOf` gives the level a race still needs, 0 when it is unlocked. */
export function RacePicker({ value, onChange, lockOf }: { value: Race; onChange: (r: Race) => void; lockOf?: (r: Race) => number }) {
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
            <Art name={raceArt[r.race]} size={56} />
            <span className="race-name">{r.name}</span>
            <span className="race-style">{lock ? `🔒 Level ${lock}` : r.style}</span>
            <span className="race-perks">{r.perks}</span>
          </button>
        );
      })}
    </div>
  );
}
