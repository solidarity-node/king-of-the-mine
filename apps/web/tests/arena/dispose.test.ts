import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { disposeObject } from "../../src/arena/dispose.ts";
import { createKit } from "../../src/arena/models.ts";

/** Something that frees itself. */
interface Disposable {
  dispose(): void;
}

/** Counts the dispose calls of a resource. */
function watch(resource: Disposable) {
  return vi.spyOn(resource, "dispose");
}

describe("disposeObject", () => {
  it("frees each geometry, material and texture under the root once, however many meshes use it", () => {
    const geometry = new THREE.BoxGeometry();
    const texture = new THREE.Texture();
    const material = new THREE.MeshStandardMaterial({ map: texture });
    const root = new THREE.Group();
    const child = new THREE.Group();
    child.add(new THREE.Mesh(geometry, material));
    root.add(new THREE.Mesh(geometry, material), child);
    const spies = [watch(geometry), watch(material), watch(texture)];

    disposeObject(root);

    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
  });

  it("frees points, lines, an instanced mesh's buffers and a light's shadow map", () => {
    const pointsGeometry = new THREE.BufferGeometry();
    const lineMaterial = new THREE.LineBasicMaterial();
    const swarm = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 4);
    const light = new THREE.PointLight();
    const root = new THREE.Group();
    root.add(
      new THREE.Points(pointsGeometry, new THREE.PointsMaterial()),
      new THREE.Line(new THREE.BufferGeometry(), lineMaterial),
      swarm,
      light,
    );
    const spies = [watch(pointsGeometry), watch(lineMaterial), watch(swarm), watch(light)];

    disposeObject(root);

    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
  });

  it("leaves what is shared to its owner", () => {
    const sharedGeometry = new THREE.BoxGeometry();
    const sharedMaterial = new THREE.MeshBasicMaterial();
    const ownMaterial = new THREE.MeshBasicMaterial();
    const root = new THREE.Group();
    root.add(new THREE.Mesh(sharedGeometry, sharedMaterial), new THREE.Mesh(sharedGeometry, ownMaterial));
    const spies = {
      sharedGeometry: watch(sharedGeometry),
      sharedMaterial: watch(sharedMaterial),
      own: watch(ownMaterial),
    };

    disposeObject(root, new Set([sharedGeometry, sharedMaterial]));

    expect(spies.sharedGeometry).not.toHaveBeenCalled();
    expect(spies.sharedMaterial).not.toHaveBeenCalled();
    expect(spies.own).toHaveBeenCalledTimes(1);
  });
});

describe("the kit's shared resources", () => {
  it("are left by a model's removal, and freed once by disposeShared", () => {
    const kit = createKit(7);
    // A crystal draws with the shared crystal material; a prop's copies share the meshes of the prop built first.
    const crystal = kit.crystalCluster(true);
    const first = kit.prop("minecart")!;
    const second = kit.prop("minecart")!;
    const crystalSpy = watch(kit.crystalMaterial);
    const propMeshes: THREE.Mesh[] = [];
    first.traverse((part) => {
      if (part instanceof THREE.Mesh) propMeshes.push(part);
    });
    expect(propMeshes.length).toBeGreaterThan(0);
    const propSpies = propMeshes.map((mesh) => watch(mesh.geometry));

    disposeObject(crystal, kit.shared);
    disposeObject(first, kit.shared);
    expect(crystalSpy).not.toHaveBeenCalled();
    for (const spy of propSpies) expect(spy).not.toHaveBeenCalled();
    // The second copy still draws with them.
    expect(second.children.length).toBe(first.children.length);

    kit.disposeShared();
    expect(crystalSpy).toHaveBeenCalledTimes(1);
    for (const spy of propSpies) expect(spy).toHaveBeenCalledTimes(1);
    expect(kit.shared.size).toBe(0);
  });

  it("does not hold a model's own materials: a removed mascot frees them", () => {
    const kit = createKit(7);
    const miner = kit.character("golem");
    const own = new Set<THREE.Material>();
    miner.traverse((part) => {
      if (part instanceof THREE.Mesh && !kit.shared.has(part.material as THREE.Material))
        own.add(part.material as THREE.Material);
    });
    expect(own.size).toBeGreaterThan(0);
    const spies = [...own].map(watch);

    disposeObject(miner, kit.shared);

    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
  });
});
