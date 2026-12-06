// Integer arithmetic of the game: amounts in
// milli-gems, shares in basis points, divisions rounded towards zero as in
// Go. The game server's rules and the app share these, so that a share the
// view gives (a fee, a cut) is applied the same way on both sides.

/** 100 %, in basis points. */
export const BP = 10000;

/** Integer division rounded towards zero, as in Go. */
export const div = (a: number, b: number): number => Math.trunc(a / b);

/** a × b / c, rounded towards zero, exact even when a × b is beyond what a double holds exactly. */
export function mulDiv(a: number, b: number, c: number): number {
  const p = a * b;
  if (Math.abs(p) < 2 ** 40) return Math.trunc(p / c);
  return Number((BigInt(Math.trunc(a)) * BigInt(Math.trunc(b))) / BigInt(c));
}

/** value × bp / BP without losing precision on any stock a match can reach. */
export function applyBP(value: number, bp: number): number {
  return div(value, BP) * bp + div((value % BP) * bp, BP);
}

/** What is left of `value` once a share of `lostBP` is lost, as a fee on the way. */
export const keptAfter = (value: number, lostBP: number): number => applyBP(value, BP - lostBP);
