// The errors of the chain and of the game server, and the helpers that read
// them, shared by the reads (chain.ts), the signer (signer.ts) and the game
// server's client (server.ts).
import { unquoteGo } from "./gnovalue.ts";

/** A request the chain or its node refused; the message is the realm's when there is one (cleanError). */
export class ChainError extends Error {}

/** A refusal from the game server: a move the rules refuse, a bad request, or an answer the app cannot read. Its message is for the player. */
export class ServerError extends Error {
  constructor(
    message: string,
    /** The HTTP status of the answer; 0 when the server could not be reached. */
    readonly status: number,
  ) {
    super(message);
  }
}

/** The message of anything thrown. */
export const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** The prefixes of the panics of the King of the Mine realms and packages ("game: unknown match"). */
const prefixes = "(?:game|players|shop|campaign|codec|packed|elo)";
/** A panic message as the node's log quotes it, as Go does: errors.FmtError{format:"game: invalid seat value \"x\""}. */
const quotedPanic = new RegExp(`"(${prefixes}: (?:[^"\\\\\\n]|\\\\.)*)"`);
/** A panic message written plainly, as after "VM panic: ": up to the end of its line. */
const plainPanic = new RegExp(`\\b${prefixes}: [^\\n]*`);

/** Extracts the realm's panic message from a node error, if any. */
export function cleanError(message: string): string {
  const quoted = message.match(quotedPanic);
  if (quoted?.[1]) {
    try {
      return unquoteGo(`"${quoted[1]}"`);
    } catch {
      return quoted[1];
    }
  }
  const plain = message.match(plainPanic);
  if (plain) return plain[0].trim();
  // The JS client reports a refused storage deposit only by its error type.
  if (/insufficient coins|abci\.StringError/.test(message)) {
    return "The chain refused the move: your GNOT probably can't cover the storage deposit it needs.";
  }
  return message;
}
