/** A request the chain or its node refused; the message is the realm's when there is one (cleanError). */
export class ChainError extends Error {}

/** The message of anything thrown. */
export const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));
