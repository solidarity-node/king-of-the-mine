// Starts the King of the Mine server: the modules
// are in app.module.ts, the settings in config/config.ts and .env.example.

import "reflect-metadata";
import { messageOf } from "@kingofthemine/core";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import type { NextFunction, Request, Response } from "express";
import { AppModule } from "./app.module.ts";
import { BotPool } from "./bot/pool.ts";
import { ServerKey } from "./chain/serverKey.ts";
import { Config } from "./config/config.ts";

const app = await NestFactory.create<NestExpressApplication>(AppModule, {
  logger: ["error", "warn"],
  // A setting missing or a database that does not open: say why and stop.
  abortOnError: false,
}).catch((err: unknown) => {
  console.error(messageOf(err));
  process.exit(1);
});

// Any origin may call the API: the app, the mockups, a tester's page. Requests carry a bearer token, never cookies.
app.enableCors({ origin: "*", allowedHeaders: ["content-type", "authorization"] });
// No request needs more than a few hundred bytes.
app.useBodyParser("json", { limit: "4kb" });
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.set("cache-control", "no-store");
  next();
});
app.disable("x-powered-by");
// On SIGINT or SIGTERM: the clocks stop, the matches are saved, then Postgres is written and closed.
app.enableShutdownHooks();

const config = app.get(Config);
await app.listen(config.port);
console.log(`server ${app.get(ServerKey).address} on :${config.port}, ${app.get(BotPool).size} bots ready`);
