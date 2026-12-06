// A route that needs a session: the bearer token
// names the caller, who may send at most 40 requests in 5 seconds.

import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
  createParamDecorator,
} from "@nestjs/common";
import type { Request } from "express";
import { TooManyRequestsException } from "../http/errors.ts";
import { RateLimit } from "../http/limits.ts";
import { Sessions } from "./auth.ts";

/** A request, with the caller's address once SessionGuard found it. */
export type CallerRequest = Request & { caller?: string };

/** At most 40 requests in 5 seconds per player, every route together. */
export class RequestLimit extends RateLimit {
  constructor() {
    super(40, 5_000);
  }
}

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(Sessions) private readonly sessions: Sessions,
    @Inject(RequestLimit) private readonly requests: RequestLimit,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<CallerRequest>();
    const address = this.sessions.addressOf(req.headers.authorization);
    if (!address) throw new UnauthorizedException("open a session first");
    if (!this.requests.take(address)) throw new TooManyRequestsException("too many requests; slow down");
    req.caller = address;
    return true;
  }
}

/** The caller's address, found by SessionGuard. */
export const Caller = createParamDecorator((_: unknown, context: ExecutionContext): string => {
  return context.switchToHttp().getRequest<CallerRequest>().caller ?? "";
});
