import { describe, expect, it } from "vitest";
import { descentLayout } from "../../src/story/descentLayout.ts";
import { campaignView, levelDef } from "../fixtures.ts";

const level = (levelNumber: number, chapter: number, title = "") => levelDef({ n: levelNumber, chapter, title });

describe("descentLayout", () => {
  const view = campaignView({
    chapters: ["The upper mine", "The deep"],
    levels: [level(1, 1), level(2, 1), level(3, 1, "The Boss"), level(4, 2)],
  });

  it("winds the levels down the trail, the boss in the middle", () => {
    const { points } = descentLayout(view, 400);
    expect(points.map((point) => point.x)).toEqual([200, 304, 200, 200]);
    expect(points.map((point) => point.y)).toEqual([201, 317, 433, 768]);
  });

  it("gives each chapter its layer", () => {
    const { bands, height } = descentLayout(view, 400);
    expect(bands).toEqual([
      { chapter: 0, top: 16, height: 567, ledge: 26 },
      { chapter: 1, top: 583, height: 301, ledge: 593 },
    ]);
    expect(height).toBe(914);
  });
});
