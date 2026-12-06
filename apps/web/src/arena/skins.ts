import * as THREE from "three";
import type { Decor, Theme } from "./themes.ts";
import type { Toolkit } from "./toolkit.ts";

/** What a theme of the shop adds on the same shapes, and what flies from the crystal at a tap. */
export function createSkins(toolkit: Toolkit) {
  const { at, base, crystalOf, material, mesh, random, roughen, share } = toolkit;
  const glowOf = (theme: Theme): THREE.MeshStandardMaterialParameters =>
    theme.trim.glow ? { emissive: theme.trim.glow, emissiveIntensity: 0.6 } : {};
  const metalOf = (theme: Theme) =>
    material(
      theme.buildings.metal,
      theme.buildings.glow
        ? { emissive: theme.buildings.glow, emissiveIntensity: 0.9, roughness: 0.5 }
        : { metalness: 0.6, roughness: 0.4 },
    );
  /** Cracks of lava, snow or moss on the ground of an island. */
  function islandDecor(group: THREE.Group, radius: number, decor: Decor) {
    if (decor === "none") return;
    const count = decor === "lava" ? 7 : 9;
    for (let i = 0; i < count; i++) {
      const angle = random() * Math.PI * 2,
        distance = radius * (0.35 + random() * 0.55);
      let piece: THREE.Mesh;
      if (decor === "lava") {
        piece = mesh(
          new THREE.BoxGeometry(0.5 + random() * 0.5, 0.02, 0.05),
          material("#ff7a1a", { emissive: "#ff4a00", emissiveIntensity: 1.6 }),
          { cast: false },
        );
        piece.rotation.y = random() * Math.PI;
      } else if (decor === "snow") {
        piece = mesh(new THREE.SphereGeometry(0.22 + random() * 0.2, 10, 6), material("#ffffff", { roughness: 1 }), {
          cast: false,
        });
        piece.scale.y = 0.18;
      } else {
        piece = mesh(
          roughen(new THREE.DodecahedronGeometry(0.12 + random() * 0.08, 0), 0.03),
          material(random() < 0.5 ? "#3bb37f" : "#5fcf7f", { roughness: 0.9 }),
        );
        piece.scale.y = 0.6;
      }
      piece.position.set(Math.cos(angle) * distance, 0.31, Math.sin(angle) * distance);
      group.add(piece);
    }
  }
  /** Embers, a cap of snow and icicles, or tufts of moss on a building. */
  function buildingDecor(group: THREE.Group, theme: Theme, top: number, width: number) {
    const decor = theme.buildings.decor;
    if (decor === "lava") {
      for (const [x, z] of [
        [-width, width * 0.4],
        [width * 0.8, -width * 0.5],
      ] as const) {
        group.add(
          at(
            mesh(
              new THREE.DodecahedronGeometry(0.05, 0),
              material("#ff8a2a", { emissive: "#ff4a00", emissiveIntensity: 2 }),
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
          material("#ffffff", { roughness: 1 }),
        ),
        0,
        top - 0.02,
        0,
      );
      cap.scale.y = 0.45;
      group.add(cap);
      for (const x of [-width * 0.4, 0, width * 0.35]) {
        const ice = at(
          mesh(new THREE.ConeGeometry(0.025, 0.12, 5), material("#dff6ff", { roughness: 0.2, metalness: 0.1 })),
          x,
          top - 0.1,
          width * 0.3,
        );
        ice.rotation.x = Math.PI;
        group.add(ice);
      }
    } else if (decor === "moss") {
      for (const [x, y, z] of [
        [-width * 0.3, top, 0],
        [width * 0.25, top - 0.04, width * 0.2],
        [width * 0.7, 0.06, width * 0.5],
      ] as const) {
        group.add(
          at(
            mesh(roughen(new THREE.DodecahedronGeometry(0.07, 0), 0.02), material("#3bb37f", { roughness: 0.9 })),
            x,
            y,
            z,
          ),
        );
      }
    }
  }
  const bursts = new Map<Theme, { geometry: THREE.BufferGeometry; material: THREE.Material }>();
  /** What flies from the crystal at a tap: gems, embers, snowflakes or leaves; the shape and material are shared. */
  function burst(theme: Theme = base) {
    let cached = bursts.get(theme);
    if (!cached) {
      const style = theme.burst;
      if (style.shape === "ember")
        cached = {
          geometry: new THREE.DodecahedronGeometry(0.06, 0),
          material: material(style.color, { emissive: style.emissive, emissiveIntensity: 2 }),
        };
      else if (style.shape === "flake")
        cached = {
          geometry: new THREE.CircleGeometry(0.09, 6),
          material: material(style.color, { emissive: style.emissive, emissiveIntensity: 0.8, side: THREE.DoubleSide }),
        };
      else if (style.shape === "leaf")
        cached = {
          geometry: new THREE.SphereGeometry(0.07, 6, 4).scale(1, 0.3, 1.6),
          material: material(style.color, { emissive: style.emissive, emissiveIntensity: 0.5 }),
        };
      else cached = { geometry: new THREE.OctahedronGeometry(0.08, 0), material: crystalOf(theme) };
      // Every gem of every tap draws with them.
      share(cached.geometry);
      share(cached.material);
      bursts.set(theme, cached);
    }
    return cached;
  }

  return { glowOf, metalOf, islandDecor, buildingDecor, burst };
}

export type Skins = ReturnType<typeof createSkins>;
