import * as THREE from "three";
import type { Skins } from "./skins.ts";
import type { Theme } from "./themes.ts";
import type { Toolkit } from "./toolkit.ts";

export interface Hoard extends THREE.Group {
  userData: { fill: (share: number) => void };
}

/** The islands, the crystals and the hoards. */
export function createIslands(tk: Toolkit, { islandDecor }: Pick<Skins, "islandDecor">) {
  const { at, base, crystalMat, crystalOf, gold, hitArea, mat, mesh, rand, roughen } = tk;
  function island(radius: number, top: string, trim: string, t: Theme = base) {
    const g = new THREE.Group();
    g.add(
      mesh(
        roughen(new THREE.CylinderGeometry(radius, radius * 0.95, 0.6, 12, 1), 0.06, (_x, y) => y > 0.29),
        mat(t.island.top ?? top, { roughness: 0.95 }),
        { receive: true },
      ),
    );
    const ringMat = mat(trim, { emissive: trim, emissiveIntensity: 0.22, roughness: 0.4, metalness: 0.6 });
    const ring = mesh(new THREE.TorusGeometry(radius * 0.93, 0.035, 6, 48), ringMat, { cast: false });
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.305;
    g.add(ring);
    const under = mesh(
      roughen(new THREE.ConeGeometry(radius * 0.96, radius * 1.45, 12, 5), 0.22, (_x, y) => y > radius * 0.72),
      mat(t.island.under),
    );
    under.rotation.x = Math.PI;
    under.position.y = -0.3 - radius * 0.725;
    g.add(under);
    for (let i = 0; i < 6; i++) {
      const a = rand() * Math.PI * 2,
        r = radius * (0.4 + rand() * 0.5);
      const stone = mesh(roughen(new THREE.DodecahedronGeometry(0.1 + rand() * 0.1, 0), 0.03), mat(t.island.stone));
      stone.position.set(Math.cos(a) * r, 0.33, Math.sin(a) * r);
      stone.scale.y = 0.5;
      g.add(stone);
    }
    islandDecor(g, radius, t.island.decor);
    g.userData = { ringMat };
    return g as THREE.Group & { userData: { ringMat: THREE.MeshStandardMaterial } };
  }
  function prism(h: number, r: number, material = crystalMat) {
    const g = new THREE.Group();
    g.add(at(mesh(new THREE.CylinderGeometry(r, r * 0.92, h, 6), material), 0, h / 2, 0));
    g.add(at(mesh(new THREE.ConeGeometry(r, r * 1.7, 6), material), 0, h + r * 0.85, 0));
    return g;
  }
  function crystalCluster(light = true, t: Theme = base) {
    const g = new THREE.Group();
    const parts: Array<[number, number, number, number, number, number]> = [
      [0, 0, 1.7, 0.36, 0, 0],
      [0.42, 0.12, 1.05, 0.25, 0, -0.35],
      [-0.4, 0.1, 1.15, 0.26, 0, 0.32],
      [0.12, -0.38, 0.9, 0.22, 0.3, 0],
      [-0.2, 0.42, 0.75, 0.2, -0.35, 0.1],
    ];
    for (const [x, z, h, r, rx, rz] of parts) {
      const p = prism(h, r, crystalOf(t));
      p.position.set(x, 0, z);
      p.rotation.set(rx, 0, rz);
      g.add(p);
    }
    const rock = mesh(roughen(new THREE.DodecahedronGeometry(0.55, 0), 0.06), mat(t.crystal.base), { receive: true });
    rock.scale.set(1.25, 0.45, 1.1);
    g.add(rock);
    if (light) g.add(at(new THREE.PointLight(t.crystal.light, 7, 7, 1.6), 0, 1.2, 0));
    g.add(hitArea(0.95, 2.6));
    g.userData = { mat: crystalOf(t) };
    return g;
  }
  function hoard(radius: number, height: number, max: number): Hoard {
    const g = new THREE.Group() as Hoard;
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
      (c) => new THREE.Color(c),
    );
    const m4 = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      one = new THREE.Vector3(1, 1, 1);
    let ng = 0,
      nc = 0;
    // Most gems lie on the surface of the mound, so its shape reads.
    for (let i = 0; i < max; i++) {
      const r = radius * Math.sqrt(rand()),
        a = rand() * Math.PI * 2;
      const top = height * (1 - r / radius) ** 1.1;
      const y = rand() < 0.75 ? top * (0.82 + rand() * 0.18) : rand() * top;
      q.setFromEuler(new THREE.Euler(rand() * 3, rand() * 3, 0));
      m4.compose(new THREE.Vector3(Math.cos(a) * r, y + 0.06, Math.sin(a) * r), q, one);
      if (rand() < 0.3) coinsMesh.setMatrixAt(nc++, m4);
      else {
        gemsMesh.setMatrixAt(ng, m4);
        gemsMesh.setColorAt(ng++, colors[Math.floor(rand() * colors.length)]!);
      }
    }
    gemsMesh.count = ng;
    coinsMesh.count = nc;
    g.add(gemsMesh, coinsMesh);
    // The whole mound grows with the stock: taller, and a little wider.
    g.userData = {
      fill: (share: number) => {
        const k = Math.max(0.3, Math.min(1, share));
        g.scale.set(Math.sqrt(k), k, Math.sqrt(k));
      },
    };
    return g;
  }

  return { island, prism, crystalCluster, hoard };
}

export type Islands = ReturnType<typeof createIslands>;
