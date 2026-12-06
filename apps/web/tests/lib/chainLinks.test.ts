import { beforeAll, describe, expect, it, vi } from "vitest";

// config.ts reads the page's origin when it loads: the test gives it one first.
let links: typeof import("../../src/lib/chainLinks.ts");
beforeAll(async () => {
  vi.stubGlobal("location", { origin: "http://localhost:5173" });
  links = await import("../../src/lib/chainLinks.ts");
});

describe("chainLinks", () => {
  it("builds a page of the realm on gnoweb, without the domain of the path", () => {
    expect(links.realmPageUrl("ranking", "https://gnoweb.example", "gno.land/r/game/game/v1")).toBe(
      "https://gnoweb.example/r/game/game/v1:ranking",
    );
  });

  it("links players, matches and the ranking", () => {
    expect(links.playerPage(7)).toMatch(/:player\/7$/);
    expect(links.matchPage(12)).toMatch(/:match\/12$/);
    expect(links.rankingPage()).toMatch(/:ranking$/);
  });
});
