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
// cartoon style of the game, in the cel look of look.ts: round shapes, light
// in three tones, a dark violet ink line, gem colours; what glows keeps its
// facets. UI decoration only: nothing here knows a rule of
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
  const toolkit = createToolkit(seedStart);
  const skins = createSkins(toolkit);
  const islands = createIslands(toolkit, skins);
  const characters = createCharacters(toolkit, islands);
  const outfits = createOutfits(toolkit, characters);
  const buildings = createBuildings(toolkit, islands, characters, skins);
  const { hat, prop, wearHat } = createDecorations(toolkit, characters, outfits);
  const { random, shared, disposeShared, material, mesh, at, roughen, crystalMaterial, base, plainJelly, crystalOf } =
    toolkit;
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
    random,
    /** The cel look: the ink's size in pixels, and the ink dropped on small phones. */
    look: toolkit.look,
    /** What several models share (cached materials and shapes): a model's removal leaves them (dispose.ts). */
    shared,
    /** Frees what the models share, once the scene that used the kit is gone. */
    disposeShared,
    material,
    mesh,
    at,
    roughen,
    crystalMaterial,
    island,
    crystalCluster,
    hoard,
    /**
     * A character in `theme`; `pickaxeTheme`, the theme of the pickaxe in its hands
     * (the miner's own skin); `hatVariant`, the hat of the shop a mascot wears
     * on its head, none when absent.
     */
    character: (kind: CharacterKind, theme: Theme = base, pickaxeTheme: Theme = base, hatVariant?: string) => {
      const character = BUILD[kind](theme);
      if (!character.userData.folk) outfit(character, kind as HeroKind, theme);
      dressPickaxe(character, pickaxeTheme);
      if (hatVariant) wearHat(character, hatVariant);
      character.userData.idle?.(0, 0, 1);
      return character;
    },
    /** A thief of a raid: a small Gem Slime running off with a sack, whoever sent it; no glow inside, so a raid adds no light to the scene. */
    thief: (theme: Theme = base) => {
      const thief = BUILD.slime(theme);
      thief.userData.light?.removeFromParent();
      thief.userData.idle?.(0, 0, 1);
      const sack = raidSack(theme);
      sack.position.set(0, 0.84, -0.06);
      sack.scale.setScalar(1.4);
      thief.add(sack);
      return thief;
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
