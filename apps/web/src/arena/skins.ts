import * as THREE from "three";
import type { Decor, Theme } from "./themes.ts";
import type { Toolkit } from "./toolkit.ts";

/** What a theme of the shop adds on the same shapes, and what flies from the crystal at a tap. */
export function createSkins(tk: Toolkit) {
  const { at, base, crystalOf, mat, mesh, rand, roughen } = tk;
  const glowOf = (t: Theme): THREE.MeshStandardMaterialParameters =>
    t.trim.glow ? { emissive: t.trim.glow, emissiveIntensity: 0.6 } : {};
  const metalOf = (t: Theme) =>
    mat(
      t.buildings.metal,
      t.buildings.glow
        ? { emissive: t.buildings.glow, emissiveIntensity: 0.9, roughness: 0.5 }
        : { metalness: 0.6, roughness: 0.4 },
    );
  /** Cracks of lava, snow or moss on the ground of an island. */
  function islandDecor(g: THREE.Group, radius: number, decor: Decor) {
    if (decor === "none") return;
    const n = decor === "lava" ? 7 : 9;
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2,
        r = radius * (0.35 + rand() * 0.55);
      let m: THREE.Mesh;
      if (decor === "lava") {
        m = mesh(
          new THREE.BoxGeometry(0.5 + rand() * 0.5, 0.02, 0.05),
          mat("#ff7a1a", { emissive: "#ff4a00", emissiveIntensity: 1.6 }),
          { cast: false },
        );
        m.rotation.y = rand() * Math.PI;
      } else if (decor === "snow") {
        m = mesh(new THREE.SphereGeometry(0.22 + rand() * 0.2, 10, 6), mat("#ffffff", { roughness: 1 }), {
          cast: false,
        });
        m.scale.y = 0.18;
      } else {
        m = mesh(
          roughen(new THREE.DodecahedronGeometry(0.12 + rand() * 0.08, 0), 0.03),
          mat(rand() < 0.5 ? "#3bb37f" : "#5fcf7f", { roughness: 0.9 }),
        );
        m.scale.y = 0.6;
      }
      m.position.set(Math.cos(a) * r, 0.31, Math.sin(a) * r);
      g.add(m);
    }
  }
  /** Embers, a cap of snow and icicles, or tufts of moss on a building. */
  function buildingDecor(g: THREE.Group, t: Theme, top: number, width: number) {
    const decor = t.buildings.decor;
    if (decor === "lava") {
      for (const [x, z] of [
        [-width, width * 0.4],
        [width * 0.8, -width * 0.5],
      ] as const) {
        g.add(
          at(
            mesh(
              new THREE.DodecahedronGeometry(0.05, 0),
              mat("#ff8a2a", { emissive: "#ff4a00", emissiveIntensity: 2 }),
              { cast: false },
            ),
            x,
            0.05,
            z,
          ),
        );
      }
    } else if (decor === "snow") {
      const cap = at(
        mesh(
          new THREE.SphereGeometry(width * 0.55, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2),
          mat("#ffffff", { roughness: 1 }),
        ),
        0,
        top - 0.02,
        0,
      );
      cap.scale.y = 0.45;
      g.add(cap);
      for (const x of [-width * 0.4, 0, width * 0.35]) {
        const ice = at(
          mesh(new THREE.ConeGeometry(0.025, 0.12, 5), mat("#dff6ff", { roughness: 0.2, metalness: 0.1 })),
          x,
          top - 0.1,
          width * 0.3,
        );
        ice.rotation.x = Math.PI;
        g.add(ice);
      }
    } else if (decor === "moss") {
      for (const [x, y, z] of [
        [-width * 0.3, top, 0],
        [width * 0.25, top - 0.04, width * 0.2],
        [width * 0.7, 0.06, width * 0.5],
      ] as const) {
        g.add(
          at(mesh(roughen(new THREE.DodecahedronGeometry(0.07, 0), 0.02), mat("#3bb37f", { roughness: 0.9 })), x, y, z),
        );
      }
    }
  }
  const bursts = new Map<Theme, { geo: THREE.BufferGeometry; mat: THREE.Material }>();
  /** What flies from the crystal at a tap: gems, embers, snowflakes or leaves. */
  function burst(t: Theme = base) {
    let b = bursts.get(t);
    if (!b) {
      const k = t.burst;
      if (k.shape === "ember")
        b = {
          geo: new THREE.DodecahedronGeometry(0.06, 0),
          mat: mat(k.color, { emissive: k.emissive, emissiveIntensity: 2 }),
        };
      else if (k.shape === "flake")
        b = {
          geo: new THREE.CircleGeometry(0.09, 6),
          mat: mat(k.color, { emissive: k.emissive, emissiveIntensity: 0.8, side: THREE.DoubleSide }),
        };
      else if (k.shape === "leaf")
        b = {
          geo: new THREE.SphereGeometry(0.07, 6, 4).scale(1, 0.3, 1.6),
          mat: mat(k.color, { emissive: k.emissive, emissiveIntensity: 0.5 }),
        };
      else b = { geo: new THREE.OctahedronGeometry(0.08, 0), mat: crystalOf(t) };
      bursts.set(t, b);
    }
    return b;
  }

  return { glowOf, metalOf, islandDecor, buildingDecor, burst };
}

export type Skins = ReturnType<typeof createSkins>;
