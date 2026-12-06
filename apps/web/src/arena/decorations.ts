import * as THREE from "three";
import type { Character, Characters } from "./characters.ts";
import type { Outfits } from "./outfits.ts";
import type { Toolkit } from "./toolkit.ts";

/**
 * The decorations of the nugget shop: a hat on the mascot, props at
 * the rim of the island.
 *
 * Looks only, like a skin: each is built once, its parts baked into
 * a few meshes, then copied, the copies sharing those meshes. What glows is
 * only emissive: a decoration adds no light to the scene.
 */
export function createDecorations(
  tk: Toolkit,
  { halfSphere }: Pick<Characters, "halfSphere">,
  { flower, fur, furRing }: Pick<Outfits, "flower" | "fur" | "furRing">,
) {
  const { at, bake, glowing, gold, hoop, leaf, mat, mesh, rand, roughen, tube } = tk;
  /** The hats, in their own units: y = 0 is the top of the head, a ball of radius 0.22 below it, the face toward +z. */
  const HATS: Record<string, () => THREE.Group> = {
    // A red cone with gold stripes and a gold pompom.
    party() {
      const g = new THREE.Group(),
        trim = mat("#ffd86b", { roughness: 0.45, metalness: 0.3, emissive: "#6a4500", emissiveIntensity: 0.3 });
      g.add(at(mesh(new THREE.ConeGeometry(0.14, 0.42, 14), mat("#e05a4f", { roughness: 0.6 })), 0, 0.15, 0));
      for (const f of [0.16, 0.4, 0.64]) {
        const stripe = at(
          mesh(new THREE.TorusGeometry(0.14 * (1 - f) + 0.004, 0.014, 6, 18), trim),
          0,
          -0.06 + 0.42 * f,
          0,
        );
        stripe.rotation.set(Math.PI / 2, 0, 0.22, "ZYX");
        g.add(stripe);
      }
      g.add(at(mesh(new THREE.SphereGeometry(0.05, 10, 8), trim), 0, 0.38, 0));
      return g;
    },
    // A yellow miner's helmet with a brim, and a lamp in front that glows.
    helmet() {
      const g = new THREE.Group();
      g.add(at(halfSphere(0.235, mat("#f2c14e", { roughness: 0.4 })), 0, -0.12, 0));
      g.add(
        at(mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.024, 22), mat("#c9952a", { roughness: 0.45 })), 0, -0.118, 0),
      );
      const housing = at(
        mesh(new THREE.CylinderGeometry(0.058, 0.064, 0.07, 12), mat("#3a3346", { metalness: 0.6, roughness: 0.4 })),
        0,
        -0.03,
        0.225,
      );
      const lens = at(
        mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.016, 12), glowing("#fff7c9", "#ffe9a0", 2.6)),
        0,
        -0.03,
        0.262,
      );
      housing.rotation.x = lens.rotation.x = Math.PI / 2;
      g.add(housing, lens);
      return g;
    },
    // A green ring with four small flowers, pink, gold, blue and pink, and a leaf.
    crown() {
      const g = new THREE.Group();
      g.add(hoop(0.19, 0.028, mat("#3bb37f", { roughness: 0.8 }), -0.1));
      for (const [a, color] of [
        [-0.95, "#ff8fc8"],
        [-0.32, "#ffd86b"],
        [0.32, "#7fd3ff"],
        [0.95, "#ff8fc8"],
      ] as const) {
        const holder = new THREE.Group();
        holder.rotation.y = a;
        const bloom = at(flower(color), 0, -0.08, 0.205);
        bloom.rotation.x = -0.5;
        holder.add(bloom);
        g.add(holder);
      }
      const sprig = at(leaf("#5be0a0", 0.15, 0.08), 0, -0.05, 0.2);
      sprig.rotation.x = -0.3;
      g.add(sprig);
      return g;
    },
    // A red winter hat with a white fur trim and a white pompom, its tip flopped to the side.
    winter() {
      const g = new THREE.Group(),
        white = fur("#ffffff");
      g.add(
        tube(
          [
            [0, -0.12, 0],
            [0, 0.05, 0],
            [-0.07, 0.18, 0],
            [-0.2, 0.13, 0],
          ],
          [0.205, 0.15, 0.08, 0.03],
          mat("#d8332a", { roughness: 0.9 }),
        ),
      );
      g.add(furRing(white, 0.205, -0.11, 14, 0.05));
      g.add(at(mesh(roughen(new THREE.DodecahedronGeometry(0.06, 1), 0.012), white), -0.225, 0.11, 0));
      return g;
    },
  };
  /** The props, in island units: standing at the origin, their front toward +z. */
  const PROPS: Record<string, () => THREE.Group> = {
    // Two red-capped mushrooms with white spots, one small.
    mushrooms() {
      const g = new THREE.Group(),
        stem = mat("#f4ecd8"),
        cap = mat("#e05a4f", { roughness: 0.6 }),
        white = mat("#ffffff");
      const one = (x: number, z: number, size: number, lean: number) => {
        const mushroom = at(new THREE.Group(), x, 0, z);
        mushroom.add(at(mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.22, 10), stem), 0, 0.11, 0));
        const top = at(halfSphere(0.19, cap), 0, 0.2, 0);
        top.scale.y = 0.7;
        mushroom.add(top);
        // White spots on the cap: [around, down from its top].
        for (const [a, p] of [
          [0.5, 0.35],
          [2.2, 0.8],
          [-0.6, 0.85],
          [3.8, 0.7],
          [1.2, 1.05],
        ] as const) {
          mushroom.add(
            at(
              mesh(new THREE.SphereGeometry(0.03, 8, 6), white),
              Math.sin(a) * Math.sin(p) * 0.19,
              0.2 + Math.cos(p) * 0.133,
              Math.cos(a) * Math.sin(p) * 0.19,
            ),
          );
        }
        mushroom.scale.setScalar(size);
        mushroom.rotation.z = lean;
        return mushroom;
      };
      g.add(one(-0.08, 0, 1, 0.08), one(0.2, 0.12, 0.55, -0.18));
      return g;
    },
    // A wooden minecart with a metal rim on a short rail, purple gems on top.
    minecart() {
      const g = new THREE.Group(),
        wood = mat("#7a5a3c"),
        metal = mat("#9fb3c8", { metalness: 0.7, roughness: 0.35 }),
        dark = mat("#3a2a52");
      for (const x of [-0.27, -0.09, 0.09, 0.27])
        g.add(at(mesh(new THREE.BoxGeometry(0.07, 0.025, 0.36), mat("#5c4129")), x, 0.0125, 0));
      for (const z of [-0.12, 0.12]) g.add(at(mesh(new THREE.BoxGeometry(0.72, 0.03, 0.03), metal), 0, 0.04, z));
      for (const x of [-0.14, 0.14]) {
        for (const z of [-0.12, 0.12]) {
          const wheel = at(mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.035, 12), dark), x, 0.117, z);
          wheel.rotation.x = Math.PI / 2;
          g.add(wheel);
        }
      }
      // The tub widens up to its rim.
      const tub = at(mesh(new THREE.CylinderGeometry(0.32, 0.25, 0.22, 4, 1).rotateY(Math.PI / 4), wood), 0, 0.24, 0);
      tub.scale.z = 0.62;
      g.add(tub);
      for (const z of [-0.142, 0.142]) g.add(at(mesh(new THREE.BoxGeometry(0.48, 0.035, 0.035), metal), 0, 0.35, z));
      for (const x of [-0.228, 0.228]) g.add(at(mesh(new THREE.BoxGeometry(0.035, 0.035, 0.32), metal), x, 0.35, 0));
      const gem = mat("#c3a3f2", { emissive: "#6a2fd0", emissiveIntensity: 0.6, roughness: 0.2, metalness: 0.1 });
      for (const [x, z, r] of [
        [-0.11, 0.02, 0.075],
        [0.02, -0.03, 0.09],
        [0.12, 0.03, 0.07],
      ] as const) {
        const shard = at(mesh(new THREE.OctahedronGeometry(r, 0), gem), x, 0.36 + r * 0.5, z);
        shard.rotation.set(rand() * 3, rand() * 3, 0);
        g.add(shard);
      }
      return g;
    },
    // A snowman of two snowballs, with a carrot nose, a red scarf and stick arms.
    snowman() {
      const g = new THREE.Group(),
        snow = mat("#ffffff", { roughness: 1 }),
        coal = mat("#231a2e"),
        scarf = mat("#e05a4f", { roughness: 0.95 });
      g.add(
        at(mesh(new THREE.SphereGeometry(0.2, 16, 12), snow), 0, 0.17, 0),
        at(mesh(new THREE.SphereGeometry(0.14, 16, 12), snow), 0, 0.47, 0),
      );
      for (const s of [-1, 1]) g.add(at(mesh(new THREE.SphereGeometry(0.018, 6, 4), coal), s * 0.05, 0.5, 0.127));
      for (const [y, z] of [
        [0.25, 0.185],
        [0.15, 0.2],
      ] as const)
        g.add(at(mesh(new THREE.SphereGeometry(0.02, 6, 4), coal), 0, y, z));
      const nose = at(mesh(new THREE.ConeGeometry(0.024, 0.12, 8), mat("#ff8a2a")), 0, 0.47, 0.19);
      nose.rotation.x = Math.PI / 2;
      const end = at(mesh(new THREE.BoxGeometry(0.06, 0.16, 0.03), scarf), 0.07, 0.28, 0.16);
      end.rotation.set(-0.4, 0, -0.15);
      g.add(nose, hoop(0.115, 0.038, scarf, 0.36), end);
      for (const s of [-1, 1])
        g.add(
          tube(
            [
              [s * 0.16, 0.3, 0],
              [s * 0.3, 0.42, 0],
              [s * 0.36, 0.52, 0.02],
            ],
            [0.014, 0.011, 0.005],
            mat("#7a5a3c"),
          ),
        );
      return g;
    },
    // A wooden post with a lantern hanging from its arm, glowing.
    lantern() {
      const g = new THREE.Group(),
        wood = mat("#7a5a3c"),
        iron = mat("#3a3346", { metalness: 0.6, roughness: 0.4 });
      g.add(
        at(
          mesh(roughen(new THREE.DodecahedronGeometry(0.1, 0), 0.02), mat("#5a5266", { roughness: 0.95 })),
          0,
          0.03,
          0,
        ),
      );
      g.add(
        at(mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.95, 6), wood), 0, 0.475, 0),
        at(mesh(new THREE.BoxGeometry(0.3, 0.035, 0.035), wood), 0.13, 0.93, 0),
      );
      const brace = at(mesh(new THREE.BoxGeometry(0.025, 0.17, 0.025), wood), 0.06, 0.855, 0);
      brace.rotation.z = -Math.PI / 4;
      g.add(brace);
      g.add(
        at(mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.07, 4), iron), 0.24, 0.88, 0),
        at(mesh(new THREE.ConeGeometry(0.075, 0.06, 6), iron), 0.24, 0.82, 0),
      );
      g.add(
        at(mesh(new THREE.CylinderGeometry(0.052, 0.06, 0.14, 6), glowing("#ffe38f", "#ffb347", 2.4)), 0.24, 0.72, 0),
      );
      g.add(at(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.024, 6), iron), 0.24, 0.64, 0));
      return g;
    },
    // A pole with a purple pennant, a small green gem on it.
    banner() {
      const g = new THREE.Group();
      g.add(
        at(mesh(new THREE.CylinderGeometry(0.025, 0.032, 1.15, 6), mat("#5c4129")), 0, 0.575, 0),
        at(mesh(new THREE.SphereGeometry(0.04, 10, 8), gold()), 0, 1.17, 0),
      );
      const pennant = new THREE.Shape();
      pennant.moveTo(0, 0);
      pennant.lineTo(0.44, 0);
      pennant.lineTo(0.35, -0.15);
      pennant.lineTo(0.44, -0.3);
      pennant.lineTo(0, -0.3);
      pennant.closePath();
      g.add(
        at(
          mesh(new THREE.ShapeGeometry(pennant), mat("#8f5bd6", { roughness: 0.8, side: THREE.DoubleSide })),
          0.02,
          1.1,
          0,
        ),
      );
      // The gem shows on both faces of the pennant.
      const gem = at(
        mesh(
          new THREE.OctahedronGeometry(0.06, 0),
          mat("#6fdc5a", { emissive: "#2f8a4a", emissiveIntensity: 0.6, roughness: 0.3 }),
        ),
        0.2,
        0.95,
        0,
      );
      gem.scale.z = 0.4;
      g.add(gem);
      return g;
    },
  };
  const built = new Map<string, THREE.Group>();
  /** A decoration: built and baked the first time, then a copy that shares its meshes. */
  function decoration(key: string, build: () => THREE.Group) {
    let g = built.get(key);
    if (!g) {
      g = bake(build());
      built.set(key, g);
    }
    return g.clone();
  }
  /** A hat of the shop by its look ("party", "helmet", "crown", "winter"), in hat units; null for an unknown look. */
  const hat = (look: string) => (Object.hasOwn(HATS, look) ? decoration(`hat:${look}`, HATS[look]!) : null);
  /** A prop of the shop by its look ("mushrooms", "minecart", "snowman", "lantern", "banner"), standing at the origin; null for an unknown look. */
  const prop = (look: string) => (Object.hasOwn(PROPS, look) ? decoration(`prop:${look}`, PROPS[look]!) : null);
  /** Puts a hat of the shop on a mascot's head, where it follows the head's motion; a hero has no place for one. */
  function wearHat(c: Character, look: string) {
    const head = c.userData.head,
      h = head ? hat(look) : null;
    if (head && h) head.add(h);
  }

  return { hat, prop, wearHat };
}
