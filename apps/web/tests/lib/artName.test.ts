import { describe, expect, it } from "vitest";
import { artOr, isArtName } from "../../src/lib/artName.ts";

describe("the art named by the server", () => {
  it("keeps a drawing of the game, and falls back for one the app does not have", () => {
    expect(isArtName("raid")).toBe(true);
    expect(isArtName("dragon-of-next-season")).toBe(false);
    expect(artOr("raid")).toBe("raid");
    expect(artOr("dragon-of-next-season")).toBe("gem");
    expect(artOr("toString")).toBe("gem"); // not a key of every object
  });
});
