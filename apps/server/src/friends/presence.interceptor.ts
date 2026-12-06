// Who is in the app: every request of a session
// notes its player as present, once the server knows them on chain. Friends
// see it in their list.

import { type CallHandler, type ExecutionContext, Inject, Injectable, type NestInterceptor } from "@nestjs/common";
import type { Observable } from "rxjs";
import { ChainIds } from "../accounts/chainIds.ts";
import type { CallerRequest } from "../auth/session.guard.ts";
import { Presence } from "./friends.ts";

@Injectable()
export class PresenceInterceptor implements NestInterceptor {
  constructor(
    @Inject(ChainIds) private readonly chainIds: ChainIds,
    @Inject(Presence) private readonly presence: Presence,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const caller = context.switchToHttp().getRequest<CallerRequest>().caller;
    const id = caller === undefined ? undefined : this.chainIds.known(caller);
    if (caller !== undefined && id !== undefined) this.presence.mark(id, caller);
    return next.handle();
  }
}
