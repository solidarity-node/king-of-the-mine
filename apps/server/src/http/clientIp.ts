// The client's address, for the limits per network.

import { type ExecutionContext, Inject, Injectable, type NestMiddleware, createParamDecorator } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";
import { Config } from "../config/config.ts";

type IpRequest = Request & { clientIp?: string };

/** What ipOf reads of a request: the connection's address and the headers. */
export type AddressedRequest = Pick<Request, "headers"> & { socket: Pick<Request["socket"], "remoteAddress"> };

/**
 * The address of the client. The client writes X-Forwarded-For itself, so
 * the server reads it only behind proxies it trusts (TRUST_PROXY, their
 * number): each one adds the address it got the request from, so the client
 * is that many entries from the end. Without a proxy, the address of the
 * connection.
 */
export function ipOf(req: AddressedRequest, trustedProxies: number): string {
  const direct = req.socket.remoteAddress ?? "";
  if (!(trustedProxies > 0)) return direct;
  const header = req.headers["x-forwarded-for"];
  const chain = (Array.isArray(header) ? header.join(",") : (header ?? ""))
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  return chain[chain.length - trustedProxies] ?? direct;
}

/** Notes the client's address on every request, for @ClientIp(). */
@Injectable()
export class ClientIpMiddleware implements NestMiddleware {
  constructor(@Inject(Config) private readonly config: Config) {}

  use(req: IpRequest, _res: Response, next: NextFunction) {
    req.clientIp = ipOf(req, this.config.trustProxy);
    next();
  }
}

/** The client's address, noted by ClientIpMiddleware. */
export const ClientIp = createParamDecorator((_: unknown, context: ExecutionContext): string => {
  return context.switchToHttp().getRequest<IpRequest>().clientIp ?? "";
});
