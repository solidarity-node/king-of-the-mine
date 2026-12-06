import * as THREE from "three";
import type { Character, Characters } from "./characters.ts";
import type { Outfits } from "./outfits.ts";
import type { Toolkit } from "./toolkit.ts";

/**
 * The decorations of the nugget shop: a hat on the mascot, props at
 * the rim of the island.
 *
 * Cosmetic only, like a skin: each is built once, its parts baked into
 * a few meshes, then copied, the copies sharing those meshes. What glows is
 * only emissive: a decoration adds no light to the scene.
 */
export function createDecorations(
  toolkit: Toolkit,
  { halfSphere }: Pick<Characters, "halfSphere">,
  { flower, fur, furRing }: Pick<Outfits, "flower" | "fur" | "furRing">,
) {
  const { at, bake, glowing, gold, hoop, leaf, material, mesh, random, roughen, shareAll, tube } = toolkit;
  /** The hats, in their own units: y = 0 is the top of the head, a ball of radius 0.22 below it, the face toward +z. */
  const HATS: Record<string, () => THREE.Group> = {
    // A red cone with gold stripes and a gold pompom.
    party() {
      const group = new THREE.Group(),
        trim = material("#ffd86b", { roughness: 0.45, metalness: 0.3, emissive: "#6a4500", emissiveIntensity: 0.3 });
      group.add(at(mesh(new THREE.ConeGeometry(0.14, 0.42, 14), material("#e05a4f", { roughness: 0.6 })), 0, 0.15, 0));
      for (const fraction of [0.16, 0.4, 0.64]) {
        const stripe = at(
          mesh(new THREE.TorusGeometry(0.14 * (1 - fraction) + 0.004, 0.014, 6, 18), trim),
          0,
          -0.06 + 0.42 * fraction,
          0,
        );
        stripe.rotation.set(Math.PI / 2, 0, 0.22, "ZYX");
        group.add(stripe);
      }
      group.add(at(mesh(new THREE.SphereGeometry(0.05, 10, 8), trim), 0, 0.38, 0));
      return group;
    },
    // A yellow miner's helmet with a brim, and a lamp in front that glows.
    helmet() {
      const group = new THREE.Group();
      group.add(at(halfSphere(0.235, material("#f2c14e", { roughness: 0.4 })), 0, -0.12, 0));
      group.add(
        at(
          mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.024, 22), material("#c9952a", { roughness: 0.45 })),
          0,
          -0.118,
          0,
        ),
      );
      const housing = at(
        mesh(
          new THREE.CylinderGeometry(0.058, 0.064, 0.07, 12),
          material("#3a3346", { metalness: 0.6, roughness: 0.4 }),
        ),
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
      group.add(housing, lens);
      return group;
    },
    // A green ring with four small flowers, pink, gold, blue and pink, and a leaf.
    crown() {
      const group = new THREE.Group();
      group.add(hoop(0.19, 0.028, material("#3bb37f", { roughness: 0.8 }), -0.1));
      for (const [angle, color] of [
        [-0.95, "#ff8fc8"],
        [-0.32, "#ffd86b"],
        [0.32, "#7fd3ff"],
        [0.95, "#ff8fc8"],
      ] as const) {
        const holder = new THREE.Group();
        holder.rotation.y = angle;
        const bloom = at(flower(color), 0, -0.08, 0.205);
        bloom.rotation.x = -0.5;
        holder.add(bloom);
        group.add(holder);
      }
      const sprig = at(leaf("#5be0a0", 0.15, 0.08), 0, -0.05, 0.2);
      sprig.rotation.x = -0.3;
      group.add(sprig);
      return group;
    },
    // A red winter hat with a white fur trim and a white pompom, its tip flopped to the side.
    winter() {
      const group = new THREE.Group(),
        white = fur("#ffffff");
      group.add(
        tube(
          [
            [0, -0.12, 0],
            [0, 0.05, 0],
            [-0.07, 0.18, 0],
            [-0.2, 0.13, 0],
          ],
          [0.205, 0.15, 0.08, 0.03],
          material("#d8332a", { roughness: 0.9 }),
        ),
      );
      group.add(furRing(white, 0.205, -0.11, 14, 0.05));
      group.add(at(mesh(roughen(new THREE.DodecahedronGeometry(0.06, 1), 0.012), white), -0.225, 0.11, 0));
      return group;
    },
  };
  /** The props, in island units: standing at the origin, their front toward +z. */
  const PROPS: Record<string, () => THREE.Group> = {
    // Two red-capped mushrooms with white spots, one small.
    mushrooms() {
      const group = new THREE.Group(),
        stem = material("#f4ecd8"),
        cap = material("#e05a4f", { roughness: 0.6 }),
        white = material("#ffffff");
      const one = (x: number, z: number, size: number, lean: number) => {
        const mushroom = at(new THREE.Group(), x, 0, z);
        mushroom.add(at(mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.22, 10), stem), 0, 0.11, 0));
        const top = at(halfSphere(0.19, cap), 0, 0.2, 0);
        top.scale.y = 0.7;
        mushroom.add(top);
        // White spots on the cap: [around, down from its top].
        for (const [angle, polar] of [
          [0.5, 0.35],
          [2.2, 0.8],
          [-0.6, 0.85],
          [3.8, 0.7],
          [1.2, 1.05],
        ] as const) {
          mushroom.add(
            at(
              mesh(new THREE.SphereGeometry(0.03, 8, 6), white),
              Math.sin(angle) * Math.sin(polar) * 0.19,
              0.2 + Math.cos(polar) * 0.133,
              Math.cos(angle) * Math.sin(polar) * 0.19,
            ),
          );
        }
        mushroom.scale.setScalar(size);
        mushroom.rotation.z = lean;
        return mushroom;
      };
      group.add(one(-0.08, 0, 1, 0.08), one(0.2, 0.12, 0.55, -0.18));
      return group;
    },
    // A wooden minecart with a metal rim on a short rail, purple gems on top.
    minecart() {
      const group = new THREE.Group(),
        wood = material("#7a5a3c"),
        metal = material("#9fb3c8", { metalness: 0.7, roughness: 0.35 }),
        dark = material("#3a2a52");
      for (const x of [-0.27, -0.09, 0.09, 0.27])
        group.add(at(mesh(new THREE.BoxGeometry(0.07, 0.025, 0.36), material("#5c4129")), x, 0.0125, 0));
      for (const z of [-0.12, 0.12]) group.add(at(mesh(new THREE.BoxGeometry(0.72, 0.03, 0.03), metal), 0, 0.04, z));
      for (const x of [-0.14, 0.14]) {
        for (const z of [-0.12, 0.12]) {
          const wheel = at(mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.035, 12), dark), x, 0.117, z);
          wheel.rotation.x = Math.PI / 2;
          group.add(wheel);
        }
      }
      // The tub widens up to its rim.
      const tub = at(mesh(new THREE.CylinderGeometry(0.32, 0.25, 0.22, 4, 1).rotateY(Math.PI / 4), wood), 0, 0.24, 0);
      tub.scale.z = 0.62;
      group.add(tub);
      for (const z of [-0.142, 0.142])
        group.add(at(mesh(new THREE.BoxGeometry(0.48, 0.035, 0.035), metal), 0, 0.35, z));
      for (const x of [-0.228, 0.228])
        group.add(at(mesh(new THREE.BoxGeometry(0.035, 0.035, 0.32), metal), x, 0.35, 0));
      const gem = material("#c3a3f2", { emissive: "#6a2fd0", emissiveIntensity: 0.6, roughness: 0.2, metalness: 0.1 });
      for (const [x, z, radius] of [
        [-0.11, 0.02, 0.075],
        [0.02, -0.03, 0.09],
        [0.12, 0.03, 0.07],
      ] as const) {
        const shard = at(mesh(new THREE.OctahedronGeometry(radius, 0), gem), x, 0.36 + radius * 0.5, z);
        shard.rotation.set(random() * 3, random() * 3, 0);
        group.add(shard);
      }
      return group;
    },
    // A snowman of two snowballs, with a carrot nose, a red scarf and stick arms.
    snowman() {
      const group = new THREE.Group(),
        snow = material("#ffffff", { roughness: 1 }),
        coal = material("#231a2e"),
        scarf = material("#e05a4f", { roughness: 0.95 });
      group.add(
        at(mesh(new THREE.SphereGeometry(0.2, 16, 12), snow), 0, 0.17, 0),
        at(mesh(new THREE.SphereGeometry(0.14, 16, 12), snow), 0, 0.47, 0),
      );
      for (const side of [-1, 1])
        group.add(at(mesh(new THREE.SphereGeometry(0.018, 6, 4), coal), side * 0.05, 0.5, 0.127));
      for (const [y, z] of [
        [0.25, 0.185],
        [0.15, 0.2],
      ] as const)
        group.add(at(mesh(new THREE.SphereGeometry(0.02, 6, 4), coal), 0, y, z));
      const nose = at(mesh(new THREE.ConeGeometry(0.024, 0.12, 8), material("#ff8a2a")), 0, 0.47, 0.19);
      nose.rotation.x = Math.PI / 2;
      const end = at(mesh(new THREE.BoxGeometry(0.06, 0.16, 0.03), scarf), 0.07, 0.28, 0.16);
      end.rotation.set(-0.4, 0, -0.15);
      group.add(nose, hoop(0.115, 0.038, scarf, 0.36), end);
      for (const side of [-1, 1])
        group.add(
          tube(
            [
              [side * 0.16, 0.3, 0],
              [side * 0.3, 0.42, 0],
              [side * 0.36, 0.52, 0.02],
            ],
            [0.014, 0.011, 0.005],
            material("#7a5a3c"),
          ),
        );
      return group;
    },
    // A wooden post with a lantern hanging from its arm, glowing.
    lantern() {
      const group = new THREE.Group(),
        wood = material("#7a5a3c"),
        iron = material("#3a3346", { metalness: 0.6, roughness: 0.4 });
      group.add(
        at(
          mesh(roughen(new THREE.DodecahedronGeometry(0.1, 0), 0.02), material("#5a5266", { roughness: 0.95 })),
          0,
          0.03,
          0,
        ),
      );
      group.add(
        at(mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.95, 6), wood), 0, 0.475, 0),
        at(mesh(new THREE.BoxGeometry(0.3, 0.035, 0.035), wood), 0.13, 0.93, 0),
      );
      const brace = at(mesh(new THREE.BoxGeometry(0.025, 0.17, 0.025), wood), 0.06, 0.855, 0);
      brace.rotation.z = -Math.PI / 4;
      group.add(brace);
      group.add(
        at(mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.07, 4), iron), 0.24, 0.88, 0),
        at(mesh(new THREE.ConeGeometry(0.075, 0.06, 6), iron), 0.24, 0.82, 0),
      );
      group.add(
        at(mesh(new THREE.CylinderGeometry(0.052, 0.06, 0.14, 6), glowing("#ffe38f", "#ffb347", 2.4)), 0.24, 0.72, 0),
      );
      group.add(at(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.024, 6), iron), 0.24, 0.64, 0));
      return group;
    },
    // A pole with a purple pennant, a small green gem on it.
    banner() {
      const group = new THREE.Group();
      group.add(
        at(mesh(new THREE.CylinderGeometry(0.025, 0.032, 1.15, 6), material("#5c4129")), 0, 0.575, 0),
        at(mesh(new THREE.SphereGeometry(0.04, 10, 8), gold()), 0, 1.17, 0),
      );
      const pennant = new THREE.Shape();
      pennant.moveTo(0, 0);
      pennant.lineTo(0.44, 0);
      pennant.lineTo(0.35, -0.15);
      pennant.lineTo(0.44, -0.3);
      pennant.lineTo(0, -0.3);
      pennant.closePath();
      group.add(
        at(
          mesh(new THREE.ShapeGeometry(pennant), material("#8f5bd6", { roughness: 0.8, side: THREE.DoubleSide })),
          0.02,
          1.1,
          0,
        ),
      );
      // The gem shows on both faces of the pennant.
      const gem = at(
        mesh(
          new THREE.OctahedronGeometry(0.06, 0),
          material("#6fdc5a", { emissive: "#2f8a4a", emissiveIntensity: 0.6, roughness: 0.3 }),
        ),
        0.2,
        0.95,
        0,
      );
      gem.scale.z = 0.4;
      group.add(gem);
      return group;
    },
  };
  const built = new Map<string, THREE.Group>();
  /** A decoration: built and baked the first time, then a copy that shares its meshes (shared: see Toolkit.shared). */
  function decoration(key: string, build: () => THREE.Group) {
    let model = built.get(key);
    if (!model) {
      model = bake(build());
      shareAll(model);
      built.set(key, model);
    }
    return model.clone();
  }
  /** A hat of the shop by its variant ("party", "helmet", "crown", "winter"), in hat units; null for an unknown variant. */
  const hat = (variant: string) => (Object.hasOwn(HATS, variant) ? decoration(`hat:${variant}`, HATS[variant]!) : null);
  /** A prop of the shop by its variant ("mushrooms", "minecart", "snowman", "lantern", "banner"), standing at the origin; null for an unknown variant. */
  const prop = (variant: string) =>
    Object.hasOwn(PROPS, variant) ? decoration(`prop:${variant}`, PROPS[variant]!) : null;
  /** Puts a hat of the shop on a mascot's head, where it follows the head's motion; a hero has no place for one. */
  function wearHat(character: Character, variant: string) {
    const head = character.userData.head,
      worn = head ? hat(variant) : null;
    if (head && worn) head.add(worn);
  }

  return { hat, prop, wearHat };
}
