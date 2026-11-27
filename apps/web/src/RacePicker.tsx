import { raceArt, type Race } from "@clickerwars/core";
import { Art } from "./Art.tsx";
import { races } from "./names.ts";

export function RacePicker({ value, onChange }: { value: Race; onChange: (r: Race) => void }) {
  return (
    <div className="races" role="radiogroup" aria-label="Race">
      {races.map((r) => (
        <button
          key={r.race}
          type="button"
          role="radio"
          aria-checked={value === r.race}
          className={`race ${value === r.race ? "selected" : ""}`}
          style={{ "--race": r.color } as React.CSSProperties}
          onClick={() => onChange(r.race)}
        >
          <Art name={raceArt[r.race]} size={56} />
          <span className="race-name">{r.name}</span>
          <span className="race-style">{r.style}</span>
          <span className="race-perks">{r.perks}</span>
        </button>
      ))}
    </div>
  );
}
