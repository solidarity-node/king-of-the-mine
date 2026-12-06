// Every error becomes the status and body the app reads:
// { error: "a message for the player" }.

import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus } from "@nestjs/common";
import type { Response } from "express";
import { FriendError } from "../friends/friends.ts";
import { NotFound, isGameError } from "../game/games.ts";
import { CampaignError } from "../progress/campaign.ts";
import { ChallengeError } from "../progress/challenges.ts";
import { ShopError } from "../shop/shop.ts";

/** A limit reached: per player, or per network. NestJS has a class for the other statuses the server answers. */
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
    if (status === 500) return { status, message: "server error" };
    return { status, message: err.message };
  }
  if (err instanceof NotFound) return { status: 404, message: err.message };
  // A move the rules refuse, a challenge, a purchase or a level that cannot be done now, a full lobby, no bot free.
  if (
    isGameError(err) ||
    err instanceof ChallengeError ||
    err instanceof ShopError ||
    err instanceof CampaignError ||
    err instanceof FriendError ||
    (err instanceof Error && /bot|lobby/.test(err.message))
  )
    return { status: 409, message: (err as Error).message };
  return { status: 500, message: "server error" };
}
