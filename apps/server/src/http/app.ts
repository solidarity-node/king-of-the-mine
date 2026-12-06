// What every answer of the server shares, set on
// the app by main.ts, and by the tests that boot it.

import type { NestExpressApplication } from "@nestjs/platform-express";
import type { NextFunction, Request, Response } from "express";

export function setUpHttp(app: NestExpressApplication): void {
  // Any origin may call the API: the app, the mockups, a tester's page. Requests carry a bearer token, never cookies.
  app.enableCors({ origin: "*", allowedHeaders: ["content-type", "authorization"] });
  // No request needs more than a few hundred bytes.
  app.useBodyParser("json", { limit: "4kb" });
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.set("cache-control", "no-store");
    next();
  });
  app.disable("x-powered-by");
}
