// Integer arithmetic of the game: amounts in
// milli-gems, shares in basis points, divisions rounded towards zero as in
// Go. The game server's rules and the app share these, so that a share the
// view gives (a fee, a cut) is applied the same way on both sides.

/** 100 %, in basis points. */
export const BP = 10000;

/** Integer division rounded towards zero, as in Go. */
export const div = (dividend: number, divisor: number): number => Math.trunc(dividend / divisor);

/** Below this, a product of two integers is exact in a double; beyond it, mulDiv computes in BigInt. */
const exactProduct = 2 ** 40;

/**
 * value × multiplier / divisor, rounded towards zero, exact even when the
 * product is beyond what a double holds exactly. A divisor of 0 throws, as
 * in Go, whatever the size of the product.
 */
export function mulDiv(value: number, multiplier: number, divisor: number): number {
  if (divisor === 0) throw new RangeError("mulDiv: division by zero");
  const product = value * multiplier;
  if (Math.abs(product) < exactProduct) return Math.trunc(product / divisor);
  return Number((BigInt(Math.trunc(value)) * BigInt(Math.trunc(multiplier))) / BigInt(divisor));
}

/** value × bp / BP without losing precision on any stock a match can reach. */
export function applyBP(value: number, bp: number): number {
  return div(value, BP) * bp + div((value % BP) * bp, BP);
}

/** What is left of `value` once a share of `lostBP` is lost, as a fee on the way. */
export const keptAfter = (value: number, lostBP: number): number => applyBP(value, BP - lostBP);
