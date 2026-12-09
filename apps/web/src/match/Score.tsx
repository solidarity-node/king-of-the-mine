import type { SeatView } from "@kingofthemine/core";
import { RaceArt } from "../ui/RaceArt.tsx";
import { gems, perSecond } from "../lib/names.ts";
import { PathChips } from "./PathPick.tsx";

/** One side of the scores at the top of the arena, face to face with the other: the race, the stock, the mining speed. */
export function Score({
  seat,
  stock,
  name,
  isMine,
  running,
}: {
  seat: SeatView;
  stock: number;
  name: string;
  isMine: boolean;
  running: boolean;
}) {
  // The race stays a "?" while the lobby keeps it secret.
  const known = seat.race >= 0 && seat.race < 4;
  return (
    <div className={`arena-score ${isMine ? "me" : "them"}`}>
      {known ? <RaceArt race={seat.race} size={30} /> : <span className="arena-hidden">?</span>}
      <span>
        <b>{gems(stock)}</b>
        <small>
          {name} · {perSecond(running ? seat.rate : 0)}
        </small>
        <PathChips seat={seat} />
      </span>
    </div>
  );
}
