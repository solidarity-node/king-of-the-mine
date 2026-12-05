// What every route shares: the session that names
// the caller, the answers other than 200, and the errors turned into
// statuses. The routes answer exactly as the server did before NestJS, so
// the app did not change.
//
// Dependencies are given with @Inject(token), never found by their type:
// tsx and vitest compile with esbuild, which does not write the type
// metadata NestJS would need for that.

import {
  type ArgumentsHost,
  type CanActivate,
  Catch,
  type ExceptionFilter,
  type ExecutionContext,
  Get as NestGet,
  HttpCode,
  Inject,
  Injectable,
  Post as NestPost,
  applyDecorators,
  createParamDecorator,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { CampaignError } from "../campaign.ts";
import { ChallengeError } from "../challenges.ts";
import { FriendError } from "../friends.ts";
import { NotFound, isGameError } from "../game/games.ts";
import { ShopError } from "../shop.ts";
import type { Context } from "./context.ts";
import { messageOf } from "../errors.ts";

/** The token of the server's context, given to every controller. */
export const CTX = "clickerwars.context";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** An answer other than 200, with its body: thrown by a route, written by the filter. */
export class Reply extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {
    super(`reply ${status}`);
  }
}

/** Answers `body` with `status`: returned when 200, thrown otherwise. */
export function reply<T>(status: number, body: T): T {
  if (status === 200) return body;
  throw new Reply(status, body);
}

/** A GET route, answering 200. */
export const Get = (path: string) => applyDecorators(NestGet(path));
/** A POST route, answering 200 like the rest of the server (NestJS would answer 201). */
export const Post = (path: string) => applyDecorators(NestPost(path), HttpCode(200));

export const num = (x: unknown) => (typeof x === "number" ? x : Number.NaN);

/**
 * The address of the client, for the limits per network. The client writes
 * X-Forwarded-For itself, so the server reads it only behind proxies it
 * trusts (TRUST_PROXY, their number): each one adds the address it got the
 * request from, so the client is that many entries from the end. Without a
 * proxy, the address of the connection.
 */
export function ipOf(req: Request, trustedProxies: number): string {
  const direct = req.socket.remoteAddress ?? "";
  if (!(trustedProxies > 0)) return direct;
  const header = req.headers["x-forwarded-for"];
  const chain = (Array.isArray(header) ? header.join(",") : (header ?? ""))
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return chain[chain.length - trustedProxies] ?? direct;
}

/**
 * Whether a node is on this machine (or the Docker host): DEV=1 is only for
 * such a chain, since it signs with gnodev's public key and shows sign-in
 * links in the app.
 */
export function isLocalUrl(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return false;
  }
  return ["localhost", "127.0.0.1", "[::1]", "::1", "host.docker.internal"].includes(host) || host.endsWith(".localhost");
}

/** The body of a request, as an object: {} when there is none. */
export const bodyOf = (req: Request): Record<string, unknown> => (req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : {});

/**
 * A route that needs a session: the bearer token names the caller, who may
 * send at most 40 requests in 5 seconds.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(@Inject(CTX) private readonly ctx: Context) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request & { caller?: string }>();
    const address = this.ctx.sessions.addressOf(req.headers.authorization);
    if (!address) throw new HttpError(401, "open a session first");
    if (!this.ctx.limits.requests.take(address)) throw new HttpError(429, "too many requests; slow down");
    // Friends see who is in the app, once the server knows the player on chain.
    const id = this.ctx.knownChainId(address);
    if (id !== undefined) this.ctx.presence.mark(id, address);
    req.caller = address;
    return true;
  }
}

/** The caller's address, found by SessionGuard. */
export const Caller = createParamDecorator((_: unknown, context: ExecutionContext): string => {
  return context.switchToHttp().getRequest<Request & { caller?: string }>().caller ?? "";
});

/** Turns every error into the status and body the server has always answered. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(err: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const send = (status: number, body: unknown) => res.status(status).set("cache-control", "no-store").json(body);
    if (err instanceof Reply) return send(err.status, err.body);
    if (err instanceof HttpError) return send(err.status, { error: err.message });
    if (err instanceof NotFound) return send(404, { error: err.message });
    if (isGameError(err) || err instanceof ChallengeError || err instanceof ShopError || err instanceof CampaignError || err instanceof FriendError) return send(409, { error: (err as Error).message });
    if (err instanceof Error && /bot|lobby/.test(err.message)) return send(409, { error: err.message });
    // Errors of the body parser and of NestJS's own routing.
    const e = err as { status?: number; statusCode?: number; getStatus?: () => number };
    const status = e.getStatus?.() ?? e.status ?? e.statusCode;
    if (status === 413) return send(413, { error: "body too large" });
    if (status === 400 && (err instanceof SyntaxError || /JSON/.test(messageOf(err)))) return send(400, { error: "the body is not JSON" });
    if (status === 404) return send(404, { error: "not found" });
    if (status && status >= 400 && status < 500) return send(status, { error: err instanceof Error ? err.message : "bad request" });
    console.error(err);
    return send(500, { error: "server error" });
  }
}
