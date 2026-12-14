// Sessions, and sign-in by email or with a wallet.

import { Body, ConflictException, Controller, Inject, ServiceUnavailableException, UseGuards } from "@nestjs/common";
import { Sessions } from "../auth/auth.ts";
import { Caller, SessionGuard } from "../auth/session.guard.ts";
import { Config } from "../config/config.ts";
import { Games } from "../game/games.ts";
import { ClientIp } from "../http/clientIp.ts";
import { TooManyRequestsException } from "../http/errors.ts";
import { RateLimit } from "../http/limits.ts";
import { WholeBody } from "../http/pipes.ts";
import { Post } from "../http/routes.ts";
import { EmailAccounts } from "./accounts.ts";
import { Homes } from "./homes.ts";
import { WalletAccounts } from "./wallets.ts";

@Controller()
export class SessionController {
  private readonly signins: RateLimit;

  constructor(
    @Inject(Config) private readonly config: Config,
    @Inject(Sessions) private readonly sessions: Sessions,
    @Inject(EmailAccounts) private readonly accounts: EmailAccounts,
    @Inject(WalletAccounts) private readonly wallets: WalletAccounts,
    @Inject(Homes) private readonly homes: Homes,
    @Inject(Games) private readonly games: Games,
  ) {
    this.signins = new RateLimit(config.signinsPerIpPerHour, 3600_000);
  }

  /** A device proves which address its key holds, once; its requests then carry the token. */
  @Post("session")
  async open(@Body(WholeBody) body: Record<string, unknown>) {
    const out = await this.sessions.open(body);
    await this.homes.findHome(out.address);
    return { token: out.token, playerId: this.games.player(out.address).id };
  }

  @Post("auth/email/start")
  @UseGuards(SessionGuard)
  async startEmail(@Caller() me: string, @ClientIp() ip: string, @Body("email") email: unknown) {
    const { config } = this;
    if (!config.mail && !config.dev) {
      throw new ServiceUnavailableException("sign-in by email is not set up on this server yet");
    }
    if (!this.signins.take(ip)) {
      throw new TooManyRequestsException("too many sign-in emails from this network; try again later");
    }
    const out = await this.accounts.start(me, email);
    // Without an email service, in development, the app shows the link itself.
    return { sent: true, ...(config.dev && !config.mail ? { devLink: out.link } : {}) };
  }

  @Post("auth/email/finish")
  @UseGuards(SessionGuard)
  async finishEmail(@Caller() me: string, @Body("token") token: unknown) {
    // A key in a match keeps its account until the result is on chain: a loser cannot move it to another.
    if (this.games.inMatch(me)) throw new ConflictException("finish your match first, then sign in");
    const out = await this.accounts.finish(me, token);
    await this.homes.findHome(me);
    return { email: out.email };
  }

  /** The session's fresh key joins the wallet that signed for it, off chain (wallets.ts): free, nothing on chain. */
  @Post("auth/wallet")
  @UseGuards(SessionGuard)
  async signInWithWallet(@Caller() me: string, @Body(WholeBody) body: Record<string, unknown>) {
    if (this.games.inMatch(me)) throw new ConflictException("finish your match first, then sign in");
    const out = await this.wallets.connect(me, body);
    await this.homes.findHome(me);
    return { wallet: out.wallet };
  }
}
