import type { SeatView } from "@kingofthemine/core";
import { playerName } from "../lib/names.ts";

/** In a match with more than one opponent: which one the arena shows and the attacks go to. */
export function TargetPicker({
  enemies,
  target,
  onPick,
}: {
  enemies: SeatView[];
  target: SeatView | null;
  onPick: (seat: number) => void;
}) {
  if (enemies.length <= 1) return null;
  return (
    <div className="segmented target-picker" role="radiogroup" aria-label="Opponent shown and attacked">
      {enemies.map((enemy) => (
        <button
          type="button"
          key={enemy.seat}
          role="radio"
          aria-checked={target?.seat === enemy.seat}
          className={target?.seat === enemy.seat ? "on" : ""}
          onClick={() => onPick(enemy.seat)}
        >
          {playerName(enemy)}
        </button>
      ))}
    </div>
  );
}
