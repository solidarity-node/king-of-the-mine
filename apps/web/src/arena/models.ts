import { createBuildings } from "./buildings.ts";
import { createCharacters } from "./characters.ts";
import { createDecorations } from "./decorations.ts";
import { createIslands } from "./islands.ts";
import type { CharacterKind, HeroKind } from "./mascots.ts";
import { createOutfits } from "./outfits.ts";
import { createSkins } from "./skins.ts";
import type { Theme } from "./themes.ts";
import { createToolkit } from "./toolkit.ts";

// The 3D models of the arena (ArenaView), built from simple shapes in the
// flat cartoon style of the game: flat shading, ink-dark outlines left to
// the light, gem colours. UI decoration only: nothing here knows a rule of
// the game. A skin of the shop (themes.ts) changes colours, materials and
// accessories, never a shape.
//
// createKit puts the builders together: toolkit.ts (seeded random numbers,
// materials, shared caches), skins.ts, islands.ts, characters.ts (with the
// Gem Slime's shape in slime.ts), outfits.ts, buildings.ts and
// decorations.ts. Each file builds from the same toolkit, so a kit draws all
// its random numbers from one seed, in the order its models are built.

export type { Pedestal, Torch } from "./buildings.ts";
export type { Character } from "./characters.ts";
export { type CharacterKind, type HeroKind, raceMiner } from "./mascots.ts";
export type { Hoard } from "./islands.ts";

export function createKit(seedStart = 7) {
  const tk = createToolkit(seedStart);
  const skins = createSkins(tk);
  const islands = createIslands(tk, skins);
  const characters = createCharacters(tk, islands);
  const outfits = createOutfits(tk, characters);
  const buildings = createBuildings(tk, islands, characters, skins);
  const { hat, prop, wearHat } = createDecorations(tk, characters, outfits);
  const { rand, mat, mesh, at, roughen, crystalMat, base, plainJelly, crystalOf } = tk;
  const { island, crystalCluster, hoard } = islands;
  const { BUILD, dressPickaxe } = characters;
  const { outfit } = outfits;
  const { burst } = skins;
  const {
    prospector,
    mineShaft,
    crystalForge,
    strongbox,
    torch,
    crown,
    pedestal,
    rat,
    raidSack,
    boulder,
    troll,
    rubble,
    trap,
    guardPost,
    ferret,
  } = buildings;

  return {
    rand,
    mat,
    mesh,
    at,
    roughen,
    crystalMat,
    island,
    crystalCluster,
    hoard,
    /**
     * A character in theme t; `pick`, the theme of the pickaxe in its hands
     * (the miner's own skin); `hatLook`, the hat of the shop a mascot wears
     * on its head, none when absent.
     */
    character: (kind: CharacterKind, t: Theme = base, pick: Theme = base, hatLook?: string) => {
      const c = BUILD[kind](t);
      if (!c.userData.folk) outfit(c, kind as HeroKind, t);
      dressPickaxe(c, pick);
      if (hatLook) wearHat(c, hatLook);
      c.userData.idle?.(0, 0, 1);
      return c;
    },
    /** A thief of a raid: a small Gem Slime running off with a sack, whoever sent it; no glow inside, so a raid adds no light to the scene. */
    thief: (t: Theme = base) => {
      const c = BUILD.slime(t);
      c.userData.light?.removeFromParent();
      c.userData.idle?.(0, 0, 1);
      const sack = raidSack(t);
      sack.position.set(0, 0.84, -0.06);
      sack.scale.setScalar(1.4);
      c.add(sack);
      return c;
    },
    plainJelly,
    crystalOf,
    burst,
    prospector,
    mineShaft,
    crystalForge,
    strongbox,
    torch,
    crown,
    pedestal,
    rat,
    raidSack,
    boulder,
    rubble,
    trap,
    guardPost,
    troll,
    ferret,
    hat,
    prop,
  };
}

export type Kit = ReturnType<typeof createKit>;
