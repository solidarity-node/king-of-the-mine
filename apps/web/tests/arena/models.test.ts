import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createKit, raceMiner } from "../../src/arena/models.ts";
import { THEMES } from "../../src/arena/themes.ts";

/** Where every part under root sits, and every vertex of its meshes, in tree order. */
function shape(root: THREE.Object3D): number[] {
  const out: number[] = [];
  const add = (values: ArrayLike<number>) => {
    for (let i = 0; i < values.length; i++) out.push(values[i]!);
  };
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    add(o.matrixWorld.elements);
    if (o instanceof THREE.InstancedMesh) add(o.instanceMatrix.array);
    if (o instanceof THREE.Mesh) add(o.geometry.attributes.position!.array);
  });
  return out;
}

/** Models that draw random numbers: the island's stones, the mascots, a hero's outfit, a hoard, a prop. */
function build(seed: number) {
  const kit = createKit(seed);
  return [
    kit.island(2.3, "#5a4a7a", "#c9a0ff", THEMES.moss),
    ...raceMiner.map((kind) => kit.character(kind, THEMES.lava)),
    kit.character("foreman", THEMES.frost),
    kit.hoard(1, 0.8, 120),
    kit.prop("minecart")!,
  ].map(shape);
}

describe("createKit", () => {
  it("builds the same models from the same seed", () => {
    expect(build(7)).toEqual(build(7));
  });

  it("builds other models from another seed", () => {
    const a = build(7);
    const b = build(8);
    expect(a.map((x) => x.length)).toEqual(b.map((x) => x.length));
    for (let i = 0; i < a.length; i++) expect(a[i]).not.toEqual(b[i]);
  });
});
