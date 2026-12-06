import * as THREE from "three";
import type { Skins } from "./skins.ts";
import type { Theme } from "./themes.ts";
import type { Toolkit } from "./toolkit.ts";

export interface Hoard extends THREE.Group {
  userData: { fill: (share: number) => void };
}

/** The islands, the crystals and the hoards. */
export function createIslands(toolkit: Toolkit, { islandDecor }: Pick<Skins, "islandDecor">) {
  const { at, base, crystalMaterial, crystalOf, gold, hitArea, material, mesh, random, roughen } = toolkit;
  function island(radius: number, top: string, trim: string, theme: Theme = base) {
    const group = new THREE.Group();
    group.add(
      mesh(
        roughen(new THREE.CylinderGeometry(radius, radius * 0.95, 0.6, 12, 1), 0.06, (_x, y) => y > 0.29),
        material(theme.island.top ?? top, { roughness: 0.95 }),
        { receive: true },
      ),
    );
    const ringMaterial = material(trim, { emissive: trim, emissiveIntensity: 0.22, roughness: 0.4, metalness: 0.6 });
    const ring = mesh(new THREE.TorusGeometry(radius * 0.93, 0.035, 6, 48), ringMaterial, { cast: false });
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.305;
    group.add(ring);
    const under = mesh(
      roughen(new THREE.ConeGeometry(radius * 0.96, radius * 1.45, 12, 5), 0.22, (_x, y) => y > radius * 0.72),
      material(theme.island.under),
    );
    under.rotation.x = Math.PI;
    under.position.y = -0.3 - radius * 0.725;
    group.add(under);
    for (let i = 0; i < 6; i++) {
      const angle = random() * Math.PI * 2,
        distance = radius * (0.4 + random() * 0.5);
      const stone = mesh(
        roughen(new THREE.DodecahedronGeometry(0.1 + random() * 0.1, 0), 0.03),
        material(theme.island.stone),
      );
      stone.position.set(Math.cos(angle) * distance, 0.33, Math.sin(angle) * distance);
      stone.scale.y = 0.5;
      group.add(stone);
    }
    islandDecor(group, radius, theme.island.decor);
    group.userData = { ringMaterial };
    return group as THREE.Group & { userData: { ringMaterial: THREE.MeshStandardMaterial } };
  }
  function prism(height: number, radius: number, material = crystalMaterial) {
    const group = new THREE.Group();
    group.add(at(mesh(new THREE.CylinderGeometry(radius, radius * 0.92, height, 6), material), 0, height / 2, 0));
    group.add(at(mesh(new THREE.ConeGeometry(radius, radius * 1.7, 6), material), 0, height + radius * 0.85, 0));
    return group;
  }
  function crystalCluster(light = true, theme: Theme = base) {
    const group = new THREE.Group();
    const parts: Array<[number, number, number, number, number, number]> = [
      [0, 0, 1.7, 0.36, 0, 0],
      [0.42, 0.12, 1.05, 0.25, 0, -0.35],
      [-0.4, 0.1, 1.15, 0.26, 0, 0.32],
      [0.12, -0.38, 0.9, 0.22, 0.3, 0],
      [-0.2, 0.42, 0.75, 0.2, -0.35, 0.1],
    ];
    for (const [x, z, height, radius, rotationX, rotationZ] of parts) {
      const column = prism(height, radius, crystalOf(theme));
      column.position.set(x, 0, z);
      column.rotation.set(rotationX, 0, rotationZ);
      group.add(column);
    }
    const rock = mesh(roughen(new THREE.DodecahedronGeometry(0.55, 0), 0.06), material(theme.crystal.base), {
      receive: true,
    });
    rock.scale.set(1.25, 0.45, 1.1);
    group.add(rock);
    if (light) group.add(at(new THREE.PointLight(theme.crystal.light, 7, 7, 1.6), 0, 1.2, 0));
    group.add(hitArea(0.95, 2.6));
    group.userData = { material: crystalOf(theme) };
    return group;
  }
  function hoard(radius: number, height: number, max: number): Hoard {
    const mound = new THREE.Group() as Hoard;
    const gemsMesh = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.13, 0),
      new THREE.MeshStandardMaterial({
        color: "#fff",
        roughness: 0.18,
        metalness: 0.25,
        flatShading: true,
        emissive: "#2a1250",
        emissiveIntensity: 0.5,
      }),
      max,
    );
    const coinsMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.11, 0.035, 14), gold(), max);
    gemsMesh.castShadow = coinsMesh.castShadow = true;
    const colors = ["#8f5bd6", "#c3a3f2", "#6d3db8", "#b48cff", "#e05a4f", "#3bb37f", "#8f5bd6"].map(
      (color) => new THREE.Color(color),
    );
    const matrix = new THREE.Matrix4(),
      rotation = new THREE.Quaternion(),
      one = new THREE.Vector3(1, 1, 1);
    let gemCount = 0,
      coinCount = 0;
    // Most gems lie on the surface of the mound, so its shape reads.
    for (let i = 0; i < max; i++) {
      const distance = radius * Math.sqrt(random()),
        angle = random() * Math.PI * 2;
      const top = height * (1 - distance / radius) ** 1.1;
      const y = random() < 0.75 ? top * (0.82 + random() * 0.18) : random() * top;
      rotation.setFromEuler(new THREE.Euler(random() * 3, random() * 3, 0));
      matrix.compose(
        new THREE.Vector3(Math.cos(angle) * distance, y + 0.06, Math.sin(angle) * distance),
        rotation,
        one,
      );
      if (random() < 0.3) coinsMesh.setMatrixAt(coinCount++, matrix);
      else {
        gemsMesh.setMatrixAt(gemCount, matrix);
        gemsMesh.setColorAt(gemCount++, colors[Math.floor(random() * colors.length)]!);
      }
    }
    gemsMesh.count = gemCount;
    coinsMesh.count = coinCount;
    mound.add(gemsMesh, coinsMesh);
    // The whole mound grows with the stock: taller, and a little wider.
    mound.userData = {
      fill: (share: number) => {
        const size = Math.max(0.3, Math.min(1, share));
        mound.scale.set(Math.sqrt(size), size, Math.sqrt(size));
      },
    };
    return mound;
  }

  return { island, prism, crystalCluster, hoard };
}

export type Islands = ReturnType<typeof createIslands>;
