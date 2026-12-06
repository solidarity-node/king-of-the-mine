import { Race } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import { minerOf, raceMiner } from "../../src/arena/mascots.ts";

describe("minerOf", () => {
  it("gives each race its mascot, in the order of the Race enum", () => {
    expect(raceMiner).toHaveLength(4);
    expect(minerOf(Race.Gnome)).toBe("grower");
    expect(minerOf(Race.Goblin)).toBe("slime");
    expect(minerOf(Race.Dwarf)).toBe("golem");
    expect(minerOf(Race.Sprite)).toBe("wisps");
  });

  it("shows a Crystal Grower for a race kept secret in the lobby", () => {
    expect(minerOf(-1)).toBe("grower");
  });
});
