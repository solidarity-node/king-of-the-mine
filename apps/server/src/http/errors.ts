// Every error becomes the status and body the app reads:
// { error: "a message for the player" }.

import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus } from "@nestjs/common";
import type { Response } from "express";
import { DomainError, Forbidden, Invalid, LimitReached, NotFound, Unauthenticated, Unavailable } from "../errors.ts";

/** A limit reached, per network, in a controller. NestJS has a class for the other statuses the server answers. */
export class TooManyRequestsException extends HttpException {
  constructor(message: string) {
    super(message, HttpStatus.TOO_MANY_REQUESTS);
  }
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(err: unknown, host: ArgumentsHost) {
    const { status, message } = answerTo(err);
    if (status === 500) console.error(err);
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(status)
      .set("cache-control", "no-store")
      .json({ error: message });
  }
}

/** The status and message the app gets for an error. */
function answerTo(err: unknown): { status: number; message: string } {
  if (err instanceof HttpException) {
    const status = err.getStatus();
    // The body parser's errors reach here with their own as the cause.
    if (err.cause) {
      if (status === 413) return { status, message: "body too large" };
      if (err.cause instanceof SyntaxError) return { status, message: "the body is not JSON" };
    }
    // NestJS answers a route it does not know with "Cannot GET /path".
    if (status === 404 && /^Cannot [A-Z]+ /.test(err.message)) return { status, message: "not found" };
    if (status === 500) return { status, message: serverFault };
    return { status, message: err.message };
  }
  if (err instanceof DomainError) return { status: statusOf(err), message: err.message };
  return { status: 500, message: serverFault };
}

/** What the player reads when the server fails: no detail, the log keeps it. */
const serverFault = "something went wrong on our side; try again in a moment";

/** The status of each kind of domain error (errors.ts). */
const statuses: ReadonlyArray<readonly [typeof DomainError, number]> = [
  [Invalid, 400],
  [Unauthenticated, 401],
  [Forbidden, 403],
  [NotFound, 404],
  [LimitReached, 429],
  [Unavailable, 503],
];

/** A move the rules refuse, a challenge, a purchase or a level that cannot be done now, a full lobby, no bot free: 409. */
function statusOf(err: DomainError): number {
  return statuses.find(([kind]) => err instanceof kind)?.[1] ?? 409;
}
