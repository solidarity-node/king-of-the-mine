// The errors of the game's domains. A domain says
// what went wrong by the class it throws; the HTTP layer (http/errors.ts)
// answers each with its status and the message: 409 for a DomainError of no
// other kind. Anything else is a fault of the server, answered with a plain
// "something went wrong on our side", its detail in the log only.

/** A request the game refuses now: a move the rules forbid, a purchase, a level or a friend request that cannot be done. */
export class DomainError extends Error {}

/** A value the server cannot use: an address, an email or a count that is not one (400). */
export class Invalid extends DomainError {}

/** A key that does not prove it holds its address (401). */
export class Unauthenticated extends DomainError {}

/** Something this player may not do: a guest, or someone outside the match (403). */
export class Forbidden extends DomainError {}

/** A match, a player or a level that does not exist (404). */
export class NotFound extends DomainError {}

/** A limit reached, per player or per network (429). */
export class LimitReached extends DomainError {}

/** What the server needs is out of reach for now: the chain, or a service not set up (503). */
export class Unavailable extends DomainError {}
