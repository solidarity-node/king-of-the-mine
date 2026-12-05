// The King of the Mine server: a NestJS API in
// front of the referee, the bots, the accounts, the challenges, the story
// and the shop (app/context.ts), with their data in Postgres (db/). The
// settings come from the environment: see app/context.ts and .env.example.

import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app/app.module.ts";
import { createContext } from "./app/context.ts";
import { messageOf } from "./errors.ts";

const ctx = await createContext().catch((err: unknown) => {
  console.error(messageOf(err));
  process.exit(1);
});

const app = await NestFactory.create<NestExpressApplication>(AppModule.with(ctx), { logger: ["error", "warn"] });
// Any origin may call the API: the app, the mockups, a tester's page. Requests carry a bearer token, never cookies.
app.enableCors({ origin: "*", allowedHeaders: ["content-type", "authorization"] });
// No request needs more than a few hundred bytes.
app.useBodyParser("json", { limit: "4kb" });
app.use((_req: unknown, res: { set: (k: string, v: string) => void }, next: () => void) => {
  res.set("cache-control", "no-store");
  next();
});
app.disable("x-powered-by");

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void ctx
      .stop()
      .catch((err: unknown) => console.error(err))
      .finally(() => process.exit(0));
  });
}

await ctx.start();
await app.listen(ctx.config.port);
console.log(`server ${ctx.serverAddress} on :${ctx.config.port}, ${ctx.pool.size} bots ready`);
