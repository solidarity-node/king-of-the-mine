import type { CampaignView, LevelDef } from "@kingofthemine/core";

/** Where the levels of a chapter stand across the map, in turn, as a share of its width: the trail winds. */
const trailColumns = [0.5, 0.76, 0.5, 0.24];

export interface DescentLayout {
  /** Each level on the trail, in pixels from the left and from the top of the map. */
  points: Array<{ level: LevelDef; x: number; y: number }>;
  /** Each chapter's cave layer, and the ledge with its name. */
  bands: Array<{ chapter: number; top: number; height: number; ledge: number }>;
  /** The height of the whole map. */
  height: number;
}

/** Where everything stands on the map of the story, `width` pixels wide: a layer per chapter, its levels down a winding trail, the boss in the middle. */
export function descentLayout(view: CampaignView, width: number): DescentLayout {
  const points: DescentLayout["points"] = [];
  const bands: DescentLayout["bands"] = [];
  let y = 16;
  view.chapters.forEach((_, chapter) => {
    const top = y;
    const ledge = y + 10;
    y += 185;
    view.levels
      .filter((level) => level.chapter === chapter + 1)
      .forEach((level, i) => {
        const boss = level.title !== "";
        points.push({ level, x: (boss ? 0.5 : (trailColumns[i % 4] ?? 0.5)) * width, y });
        y += boss ? 150 : 116;
      });
    bands.push({ chapter, top, height: y - top, ledge });
  });
  return { points, bands, height: y + 30 };
}
