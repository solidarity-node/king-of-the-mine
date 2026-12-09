// The server's settings, read from the environment:
//
//   DATABASE_URL     Postgres                         (required unless DEV=1: then the database of `make db`)
//   RPC_URL          JSON-RPC of the node             (default http://127.0.0.1:26657)
//   SERVER_MNEMONIC  seed of the server key           (required unless DEV=1; read by chain/serverKey.ts only)
//   DEV=1            use the public gnodev test key, for a local chain only: the
//                    server refuses to start with it on any other chain, since it
//                    also shows sign-in links in the app when there is no email service
//   TRUST_PROXY      how many proxies in front of the server rewrite X-Forwarded-For
//                    (default 0: the limits per network read the connection's address)
//   TOPUP_UGNOT_PER_DAY  the most GNOT sent to players' keys for their cards in a day,
//                    all keys together, in ugnot (default 5000000: 5 GNOT)
//   GAME_PATH, PLAYERS_PATH, SHOP_PATH, CAMPAIGN_PATH (defaults: the v1 realms)
//   PORT             HTTP port                        (default 8787)
//   FEE_PER_GAS      ugnot per gas                    (default 0.001)
//   RECORD_GAS       gas asked to record a 1v1        (default 30000000; measured 19.0 M with a new bot)
//   RECORD_GAS_2V2   gas asked to record a 2v2        (default 50000000; measured 30.6 M with two new bots)
//   BOTS             how many bots may play at once   (default 24)
//   DATA_DIR         the bots' keys, secrets kept out of the database (default .data)
//   APP_URL          the app, where sign-in links lead  (default http://localhost:5173)
//   MAILJET_API_KEY, MAILJET_SECRET_KEY  send emails with Mailjet (both are needed)
//   BREVO_API_KEY    sends emails with Brevo, when Mailjet's keys are not set;
//                    with neither service, sign-in links only go to the log (DEV=1 only)
//   MAIL_FROM        the sender of sign-in emails and support tickets
//   SUPPORT_EMAIL    where support tickets are sent (with an email service); without it, they stay in the database
//   SHOP_DEMO=0      closes the demo payment page; ADS=off plays no ad between matches

import type { AdsView } from "@kingofthemine/core";
import { realmPaths } from "../chain/setup.ts";
import { type MailService, mailServiceOf } from "../mail.ts";

const env = process.env;
const dev = env.DEV === "1";

/** The settings, given to every module (ConfigModule). The server key's seed is not here: only chain/serverKey.ts reads it. */
export class Config {
  readonly dev = dev;
  readonly port = Number(env.PORT ?? 8787);
  readonly rpcUrl = env.RPC_URL ?? "http://127.0.0.1:26657";
  readonly gamePath = realmPaths.gamePath;
  readonly playersPath = realmPaths.playersPath;
  readonly shopPath = realmPaths.shopPath;
  readonly campaignPath = realmPaths.campaignPath;
  readonly databaseUrl =
    env.DATABASE_URL ?? (dev ? "postgres://kingofthemine:kingofthemine@localhost:5432/kingofthemine" : "");
  /** The bots' keys are kept in this folder, never in the database. */
  readonly dataDir = env.DATA_DIR ?? ".data";
  readonly bots = Number(env.BOTS ?? 24);

  readonly feePerGas = Number(env.FEE_PER_GAS ?? 0.001);
  readonly recordGas = Number(env.RECORD_GAS ?? 30_000_000);
  readonly recordGas2v2 = Number(env.RECORD_GAS_2V2 ?? 50_000_000);

  readonly appUrl = (env.APP_URL ?? "http://localhost:5173").replace(/\/$/, "");
  /** The email service and its keys: Mailjet, else Brevo, else none (mail.ts). */
  readonly mail: MailService | undefined = mailServiceOf(env);
  readonly mailFrom = env.MAIL_FROM;
  /** The team's address, where support tickets go (support/). */
  readonly supportEmail = env.SUPPORT_EMAIL;

  /** Test mode: the demo payment page gives premium items for free. Off with SHOP_DEMO=0. */
  readonly shopDemo = env.SHOP_DEMO !== "0";
  /** The ad break after every second match: "demo" plays a 5-second placeholder in place of the ad network's video; "off" plays none. */
  readonly ads: AdsView["mode"] = env.ADS === "off" ? "off" : "demo";

  /** Proxies in front of the server that write X-Forwarded-For; 0 trusts none (http/clientIp.ts). */
  readonly trustProxy = Number(env.TRUST_PROXY ?? 0);
  // What one network may ask: sign-in emails, demo purchases and bots in an hour, GNOT for cards in a day.
  readonly signinsPerIpPerHour = dev ? 1000 : 5;
  readonly demoBuysPerIpPerHour = dev ? 1000 : 20;
  readonly fillsPerIpPerHour = dev ? 1000 : 20;
  readonly topUpsPerIpPerDay = dev ? 1000 : 10;
  /** Support tickets in an hour, per player (all their keys) and per network. */
  readonly ticketsPerPlayerPerHour = dev ? 1000 : 5;
  readonly ticketsPerIpPerHour = dev ? 1000 : 20;
  /** The GNOT sent to keys for their cards (cards/cards.ts), all keys together, in ugnot a day. */
  readonly topUpBudgetPerDay = Number(env.TOPUP_UGNOT_PER_DAY ?? 5_000_000);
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
  return (
    ["localhost", "127.0.0.1", "[::1]", "::1", "host.docker.internal"].includes(host) || host.endsWith(".localhost")
  );
}
