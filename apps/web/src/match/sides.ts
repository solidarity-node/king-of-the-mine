// The two sides of a match as the screen shows them: the seat it is seen
// from (mine, or for a spectator the player watched), its teammate, the
// opponents and the one shown, and each side's stock added up. Only stocks
// extrapolated in a straight line (core's stockAt), no rule.
import { stockAt, type MatchView, type SeatView } from "@kingofthemine/core";

export interface Sides {
  /** The seat the screen shows the match from. */
  viewpoint: SeatView;
  /** Its teammate in 2v2, or null. */
  mate: SeatView | null;
  /** The seats of the other team. */
  enemies: SeatView[];
  /** The opponent the arena shows and the attacks go to: the one picked, else the first still playing. */
  target: SeatView | null;
}

/**
 * The seat a match is seen from: mine while I have one, else the player
 * watched, else the first seat. Null while the view lists no player (once
 * settled, the players are in its summary only).
 */
export function viewpointOf(view: MatchView, myId: number | null, watchedId: number | null): SeatView | null {
  const players = view.players ?? [];
  return (
    players.find((seat) => seat.playerId === myId) ??
    players.find((seat) => seat.playerId === watchedId) ??
    players[0] ??
    null
  );
}

/** The viewpoint's teammate, the other team, and the opponent shown (`targetSeat` when it is one of them). */
export function sidesOf(view: MatchView, viewpoint: SeatView, targetSeat: number | null): Sides {
  const players = view.players ?? [];
  const enemies = players.filter((seat) => seat.team !== viewpoint.team);
  const mate = players.find((seat) => seat.team === viewpoint.team && seat.seat !== viewpoint.seat) ?? null;
  const target =
    enemies.find((seat) => seat.seat === targetSeat) ?? enemies.find((seat) => !seat.surrendered) ?? enemies[0] ?? null;
  return { viewpoint, mate, enemies, target };
}

/**
 * The stocks of the viewpoint's team and of the other team, each added up
 * as the screen displays them at `serverTime`: the viewpoint counts as
 * `viewpointStock` (mine includes the taps the server has not read back yet).
 */
export function teamStocks(
  view: MatchView,
  viewpoint: SeatView,
  serverTime: number,
  viewpointStock: number,
): { ours: number; theirs: number } {
  const stockOf = (seat: SeatView) => (seat.seat === viewpoint.seat ? viewpointStock : stockAt(view, seat, serverTime));
  const sum = (seats: SeatView[]) => seats.reduce((total, seat) => total + stockOf(seat), 0);
  const players = view.players ?? [];
  return {
    ours: sum(players.filter((seat) => seat.team === viewpoint.team)),
    theirs: sum(players.filter((seat) => seat.team !== viewpoint.team)),
  };
}
