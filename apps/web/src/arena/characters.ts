import * as THREE from "three";
import type { Islands } from "./islands.ts";
import type { CharacterKind } from "./mascots.ts";
import { gumdrop, radiusAt, surf, wobbler } from "./slime.ts";
import type { Theme } from "./themes.ts";
import type { Toolkit } from "./toolkit.ts";

/**
 * A character, with the parts that move. `folk`: a mascot of the cave folk,
 * dressed by its builder; `squish`: the jelly a gesture squashes; `idle`:
 * what moves while it stands (the slime's jelly, the embers, snow or
 * fireflies of an outfit), to call every frame, `lively` above 1 while it
 * dances; `light`: the glow inside the slime; `head`: where a mascot wears
 * a hat of the shop, an empty at the top of its head, turned and sized to
 * it, on the part that moves with the head.
 */
export interface Character extends THREE.Group {
  userData: {
    torso?: THREE.Object3D;
    armL?: THREE.Object3D;
    armR?: THREE.Object3D;
    flying?: boolean;
    folk?: boolean;
    squish?: THREE.Object3D;
    idle?: (time: number, delta: number, lively: number) => void;
    light?: THREE.PointLight;
    head?: THREE.Object3D;
  };
}

/** What a part of a hero is made of, for the dye of an outfit. */
export type Role =
  | "hat"
  | "legs"
  | "boot"
  | "belt"
  | "buckle"
  | "metal"
  | "wood"
  | "paper"
  | "cloth"
  | "beard"
  | "crest"
  | "trim";

/** The characters: a shared body, then each one's hat, face and props. */
export function createCharacters(toolkit: Toolkit, { prism }: Pick<Islands, "prism">) {
  const {
    at,
    base,
    crystalMaterial,
    crystalOf,
    glowing,
    gold,
    jellyOf,
    leaf,
    material,
    mesh,
    random,
    roughen,
    specks,
    steel,
  } = toolkit;
  /** Names what a part of a hero is made of, so an outfit knows what to dye: its hat, its boots, the metal of its tool… */
  const role = <T extends THREE.Object3D>(object: T, kind: Role): T => {
    object.userData.role = kind;
    return object;
  };
  function limb(length: number, radius: number, material: THREE.Material, part?: Role) {
    const pivot = new THREE.Group();
    const segment = at(mesh(new THREE.CapsuleGeometry(radius, length, 4, 8), material), 0, -length / 2, 0);
    pivot.add(part ? role(segment, part) : segment);
    return pivot;
  }
  /** A pickaxe: steel on wood in the base skin; a skin of the shop changes its handle, its head and what decorates it. */
  function pickaxe(theme: Theme = base) {
    const style = theme.pickaxe;
    const group = new THREE.Group();
    group.name = "pickaxe";
    group.add(at(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 6), material(style.handle)), 0, 0.35, 0));
    const head = style.head
      ? material(style.head, {
          metalness: style.decor === "snow" ? 0.1 : 0.5,
          roughness: 0.35,
          ...(style.glow ? { emissive: style.glow, emissiveIntensity: style.decor === "lava" ? 1.4 : 0.5 } : {}),
        })
      : steel();
    group.add(at(mesh(new THREE.TorusGeometry(0.22, 0.04, 6, 12, Math.PI * 0.9), head), 0, 0.62, 0));
    if (style.decor === "lava") {
      // Embers along the head, and a hot band on the handle.
      for (const angle of [0.5, 1.4, 2.3])
        group.add(
          at(
            mesh(
              new THREE.OctahedronGeometry(0.035, 0),
              material("#ffd08a", { emissive: "#ff7a00", emissiveIntensity: 2 }),
            ),
            Math.cos(angle) * 0.22,
            0.62 + Math.sin(angle) * 0.22,
            0,
          ),
        );
      group.add(
        at(
          mesh(
            new THREE.TorusGeometry(0.035, 0.012, 6, 10),
            material("#ff8a2a", { emissive: "#ff5a00", emissiveIntensity: 1.2 }),
          ),
          0,
          0.5,
          0,
        ),
      );
    } else if (style.decor === "snow") {
      // Ice crystals at both points of the head.
      for (const side of [-1, 1]) {
        const ice = at(mesh(new THREE.OctahedronGeometry(0.06, 0), crystalOf(theme)), side * 0.21, 0.6, 0);
        ice.scale.set(0.7, 1.4, 0.7);
        group.add(ice);
      }
    } else if (style.decor === "moss") {
      // Leaves around the handle, moss on the head.
      for (const y of [0.22, 0.42]) {
        const leaf = at(mesh(new THREE.SphereGeometry(0.05, 8, 6), material("#3bb37f")), 0.04, y, 0);
        leaf.scale.set(1.6, 0.35, 1);
        group.add(leaf);
      }
      group.add(at(mesh(new THREE.SphereGeometry(0.06, 8, 6), material("#4f9a4a", { roughness: 0.95 })), 0, 0.84, 0));
    }
    return group;
  }

  /** Puts the pickaxe of a theme in a character's hands; a flying swarm carries a small one when a skin is worn. */
  function dressPickaxe(character: Character, theme: Theme) {
    if (theme.pickaxe.head === null) return;
    let old: THREE.Object3D | undefined;
    character.traverse((part) => {
      if (!old && part.name === "pickaxe") old = part;
    });
    const fresh = pickaxe(theme);
    if (old?.parent) {
      fresh.position.copy(old.position);
      fresh.rotation.copy(old.rotation);
      fresh.scale.copy(old.scale);
      old.parent.add(fresh);
      old.removeFromParent();
    } else if (character.userData.flying) {
      fresh.position.set(0.1, 0.55, 0.15);
      fresh.rotation.z = 0.5;
      fresh.scale.setScalar(0.6);
      character.add(fresh);
    }
  }
  function body({
    skin,
    tunic,
    legs = "#6d4426",
    beard = true,
    beardColor = "#f4efe6",
  }: {
    skin: string;
    tunic: string;
    legs?: string;
    beard?: boolean;
    beardColor?: string;
  }) {
    const figure = new THREE.Group() as Character;
    const skinMaterial = material(skin, { roughness: 0.6 }),
      tunicMaterial = material(tunic, { roughness: 0.7 });
    const torso = at(mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.5, 10), tunicMaterial), 0, 0.47, 0);
    figure.add(torso);
    figure.add(
      role(at(mesh(new THREE.CylinderGeometry(0.235, 0.25, 0.07, 10), material("#7a4a28")), 0, 0.4, 0), "belt"),
    );
    figure.add(role(at(mesh(new THREE.BoxGeometry(0.09, 0.08, 0.04), gold()), 0, 0.4, 0.25), "buckle"));
    for (const x of [-0.1, 0.1]) {
      figure.add(role(at(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.24, 8), material(legs)), x, 0.14, 0), "legs"));
      const boot = role(at(mesh(new THREE.SphereGeometry(0.09, 10, 8), material("#4a2e17")), x, 0.04, 0.03), "boot");
      boot.scale.set(1, 0.6, 1.4);
      figure.add(boot);
    }
    figure.add(at(mesh(new THREE.SphereGeometry(0.21, 18, 14), skinMaterial), 0, 0.88, 0));
    if (beard) {
      const beardCone = role(
        at(mesh(new THREE.ConeGeometry(0.2, 0.42, 12), material(beardColor, { roughness: 0.9 })), 0, 0.68, 0.09),
        "beard",
      );
      beardCone.rotation.x = Math.PI;
      figure.add(beardCone);
      figure.add(
        at(mesh(new THREE.SphereGeometry(0.065, 10, 8), material("#e8a07a", { roughness: 0.6 })), 0, 0.85, 0.21),
      );
    }
    const armL = limb(0.26, 0.06, tunicMaterial),
      armR = limb(0.26, 0.06, tunicMaterial);
    armL.position.set(-0.26, 0.66, 0);
    armL.rotation.z = -0.25;
    armR.position.set(0.26, 0.66, 0);
    figure.add(armL, armR);
    figure.userData = { torso, armL, armR };
    return { figure, skinMaterial, armL, armR };
  }
  const inHand = <T extends THREE.Object3D>(arm: THREE.Object3D, object: T, y = -0.38): T => {
    object.position.y = y;
    arm.add(object);
    return object;
  };
  const goggles = (figure: THREE.Group, y = 1.0, z = 0.18) => {
    for (const side of [-1, 1]) {
      figure.add(role(at(mesh(new THREE.TorusGeometry(0.06, 0.02, 6, 12), gold()), side * 0.085, y, z), "trim"));
      figure.add(
        at(
          mesh(
            new THREE.SphereGeometry(0.05, 10, 8),
            material("#8fe3ff", { emissive: "#2aa7d6", emissiveIntensity: 0.6, roughness: 0.1 }),
          ),
          side * 0.085,
          y,
          z,
        ),
      );
    }
  };
  const ears = (figure: THREE.Group, skinMaterial: THREE.Material, y = 0.9, size = 0.07) => {
    for (const side of [-1, 1]) {
      const ear = at(mesh(new THREE.ConeGeometry(size, size * 4.5, 6), skinMaterial), side * 0.27, y, 0);
      ear.rotation.z = side * Math.PI * 0.42;
      figure.add(ear);
    }
  };
  const halfSphere = (radius: number, color: THREE.Material, cut = Math.PI / 2) =>
    mesh(new THREE.SphereGeometry(radius, 16, 10, 0, Math.PI * 2, 0, cut), color);

  /** Lava cracks, a cap of snow or tufts of moss on a creature of the cave folk, around a point of its body. */
  function folkDecor(holder: THREE.Object3D, theme: Theme, spots: Array<[number, number, number]>, size: number) {
    const folk = theme.folk;
    for (const [x, y, z] of spots) {
      if (folk.decor === "lava") {
        const crack = at(
          mesh(
            new THREE.BoxGeometry(size * 1.6, size * 0.18, size * 0.18),
            material("#ff8a2a", { emissive: "#ff4a00", emissiveIntensity: 1.8 }),
            { cast: false },
          ),
          x,
          y,
          z,
        );
        crack.rotation.set(random(), random() * Math.PI, random());
        holder.add(crack);
      } else if (folk.decor === "snow") {
        const cap = at(
          mesh(
            new THREE.SphereGeometry(size, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2),
            material("#ffffff", { roughness: 1 }),
          ),
          x,
          y,
          z,
        );
        cap.scale.y = 0.45;
        holder.add(cap);
      } else {
        const tuft = at(
          mesh(
            roughen(new THREE.DodecahedronGeometry(size, 0), size * 0.25),
            material(folk.tufts, { roughness: 0.95 }),
          ),
          x,
          y,
          z,
        );
        tuft.scale.y = 0.55;
        holder.add(tuft);
      }
    }
  }
  const eyesAt = (
    holder: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    radius = 0.045,
    color = "#231a2e",
    glow = false,
  ) => {
    for (const side of [-1, 1])
      holder.add(
        at(
          mesh(
            new THREE.SphereGeometry(radius, 8, 6),
            glow ? material(color, { emissive: color, emissiveIntensity: 1.6 }) : material(color),
          ),
          side * x,
          y,
          z,
        ),
      );
  };

  const BUILD: Record<CharacterKind, (theme: Theme) => Character> = {
    // The Crystal Growers (economy): a boulder on stubby feet, crystals growing from its back.
    grower(theme) {
      const folk = theme.folk;
      const figure = new THREE.Group() as Character;
      const rockMaterial = material(
        folk.rock,
        folk.glow ? { emissive: folk.glow, emissiveIntensity: 0.05, roughness: 0.9 } : { roughness: 0.95 },
      );
      const gemMaterial = material(folk.gem.color, {
        emissive: folk.gem.emissive,
        emissiveIntensity: 1.1,
        roughness: 0.2,
        metalness: 0.1,
      });
      const torso = new THREE.Group();
      const rock = mesh(roughen(new THREE.DodecahedronGeometry(0.42, 1), 0.05), rockMaterial);
      rock.scale.set(1, 0.92, 0.95);
      torso.add(rock);
      const spikes: Array<[number, number, number, number, number, number, number]> = [
        [0, 0.3, -0.08, 0.42, 0.09, -0.3, 0],
        [0.18, 0.24, -0.12, 0.32, 0.07, -0.35, -0.45],
        [-0.2, 0.22, -0.1, 0.34, 0.075, -0.35, 0.5],
        [0.08, 0.14, -0.3, 0.28, 0.06, -0.9, -0.2],
        [-0.12, 0.08, -0.34, 0.24, 0.055, -1.1, 0.25],
      ];
      for (const [x, y, z, height, radius, rotationX, rotationZ] of spikes) {
        const spike = prism(height, radius, gemMaterial);
        spike.position.set(x, y, z);
        spike.rotation.set(rotationX, 0, rotationZ);
        torso.add(spike);
      }
      eyesAt(torso, 0.12, 0.06, 0.37);
      if (folk.decor !== "none")
        folkDecor(
          torso,
          theme,
          [
            [0.25, -0.1, 0.25],
            [-0.28, 0.05, 0.2],
            [0.05, -0.25, 0.3],
            [-0.15, 0.2, 0.3],
            [0.3, 0.12, 0.12],
          ],
          0.08,
        );
      // A hat sits on top of the boulder, leaning forward, off the crystals of its back.
      const head = at(new THREE.Group(), 0, 0.45, 0.05);
      head.rotation.x = 0.15;
      head.scale.setScalar(1.1);
      torso.add(head);
      torso.position.y = 0.55;
      figure.add(torso);
      for (const x of [-0.18, 0.18]) {
        const foot = at(mesh(roughen(new THREE.DodecahedronGeometry(0.11, 0), 0.02), rockMaterial), x, 0.09, 0.08);
        foot.scale.y = 0.7;
        figure.add(foot);
      }
      const armL = limb(0.2, 0.07, rockMaterial),
        armR = limb(0.2, 0.07, rockMaterial);
      armL.position.set(-0.4, 0.62, 0.05);
      armL.rotation.z = -0.35;
      armR.position.set(0.4, 0.62, 0.05);
      inHand(armR, pickaxe(), -0.3).rotation.x = Math.PI / 2;
      figure.add(armL, armR);
      figure.userData = { torso, armL, armR, folk: true, head };
      return figure;
    },
    // The Gem Slimes (attack): a see-through jelly, the loot it swallowed floating inside, bubbles rising, a crystal glowing in its belly.
    slime(theme) {
      const folk = theme.folk;
      const figure = new THREE.Group() as Character;
      const torso = new THREE.Group();
      const { geometry, profile } = gumdrop(0.92, 0.54, 0.64);
      const wobble = wobbler(geometry, 0.045);
      const jelly = jellyOf(theme);
      torso.add(mesh(geometry, jelly));
      // The loot inside, turning slowly.
      const loot = new THREE.Group();
      loot.add(at(mesh(new THREE.OctahedronGeometry(0.1, 0), glowing("#ff7ad9", "#c0287a", 0.8)), 0.12, 0.34, 0.02));
      const crystal = at(mesh(new THREE.OctahedronGeometry(0.085, 0), crystalOf(theme)), -0.13, 0.55, -0.06);
      crystal.scale.y = 1.6;
      loot.add(crystal);
      for (const [x, y, z, spin] of [
        [-0.16, 0.2, 0.1, 1.2],
        [0.16, 0.6, -0.1, 0.4],
        [0.02, 0.14, -0.18, 2],
      ] as const) {
        const coin = at(mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.022, 14), gold()), x, y, z);
        coin.rotation.set(spin, spin * 0.6, 0);
        loot.add(coin);
      }
      const inside = (): [number, number, number] => [
        (random() - 0.5) * 0.4,
        0.18 + random() * 0.45,
        (random() - 0.5) * 0.3,
      ];
      if (folk.decor === "lava")
        for (let i = 0; i < 4; i++)
          loot.add(at(mesh(new THREE.OctahedronGeometry(0.035, 0), glowing("#ffd08a", "#ff7a00", 2.6)), ...inside()));
      else if (folk.decor === "snow")
        for (let i = 0; i < 3; i++)
          loot.add(
            at(
              mesh(
                new THREE.BoxGeometry(0.07, 0.07, 0.07),
                material("#e8fbff", { roughness: 0.1, emissive: "#7fd8ff", emissiveIntensity: 0.3 }),
              ),
              ...inside(),
            ),
          );
      else if (folk.decor === "moss") {
        for (let i = 0; i < 3; i++) {
          const blade = at(leaf(folk.tufts, 0.12, 0.07), ...inside());
          blade.rotation.set(random() * 3, random() * 3, random() * 3);
          loot.add(blade);
        }
      }
      torso.add(loot);
      const light = at(new THREE.PointLight(theme.crystal.color, 3.5, 2.2, 2), -0.1, 0.45, 0);
      torso.add(light);
      // Bubbles rising inside.
      const bubbles = specks(
        9,
        new THREE.SphereGeometry(0.027, 10, 8),
        material("#ffffff", { roughness: 0.05, emissive: "#ffffff", emissiveIntensity: 0.25, flatShading: false }),
        (speck, time) => {
          const y = 0.08 + ((speck.phase + time * speck.speed) % 1) * 0.7;
          const room = radiusAt(profile, y) * 0.62 * speck.radius * 1.6;
          speck.object.position.set(
            Math.cos(speck.angle) * room + Math.sin(time * 3 + speck.angle) * 0.015,
            y,
            Math.sin(speck.angle) * room,
          );
          speck.object.scale.setScalar(0.65 + speck.radius);
        },
      );
      bubbles.swarm.castShadow = false;
      torso.add(bubbles.swarm);
      // Round eyes floating at the surface, and a small round mouth.
      const white = material("#ffffff", {
        roughness: 0.2,
        emissive: "#ffffff",
        emissiveIntensity: 0.15,
        flatShading: false,
      });
      const dark = material("#140c1e", { roughness: 0.1, flatShading: false });
      for (const side of [-1, 1]) {
        const eye = at(new THREE.Group(), ...surf(profile, 0.58, side * 0.3, -0.025).toArray());
        eye.rotation.set(-0.2, side * 0.3, 0);
        const ball = mesh(new THREE.SphereGeometry(0.085, 20, 14), white);
        ball.scale.set(0.9, 1, 0.55);
        const pupil = at(mesh(new THREE.SphereGeometry(0.05, 16, 12), dark), 0, -0.005, 0.03);
        pupil.scale.z = 0.6;
        eye.add(
          ball,
          pupil,
          at(
            mesh(new THREE.SphereGeometry(0.016, 10, 8), new THREE.MeshBasicMaterial({ color: "#ffffff" })),
            -0.018,
            0.02,
            0.062,
          ),
        );
        torso.add(wobble.ride(eye));
      }
      const mouth = at(
        mesh(new THREE.TorusGeometry(0.03, 0.013, 8, 16), dark),
        ...surf(profile, 0.45, 0, -0.004).toArray(),
      );
      mouth.scale.y = 0.75;
      torso.add(wobble.ride(mouth));
      // Embers caught under its skin, a cap of snow, or tufts of moss and a sprout.
      const top = profile[profile.length - 1]!.y;
      if (folk.decor === "lava") {
        for (const [y, angle] of [
          [0.3, 0.9],
          [0.62, -1.0],
          [0.48, 2.4],
          [0.2, -2.2],
        ] as const) {
          const ember = at(
            mesh(new THREE.OctahedronGeometry(0.045, 0), glowing("#ffd08a", "#ff7a00", 2.4)),
            ...surf(profile, y, angle, -0.12).toArray(),
          );
          ember.rotation.set(random() * 3, random() * 3, 0);
          torso.add(wobble.ride(ember));
        }
      } else if (folk.decor === "snow") {
        torso.add(
          wobble.ride(
            at(
              mesh(
                new THREE.SphereGeometry(0.31, 24, 10, 0, Math.PI * 2, 0, 0.92),
                material("#ffffff", { roughness: 1, flatShading: false }),
              ),
              0,
              top - 0.28,
              0,
            ),
          ),
        );
      } else if (folk.decor === "moss") {
        for (const [x, z, radius] of [
          [0.06, 0.05, 0.09],
          [-0.1, -0.02, 0.07],
          [0.02, -0.12, 0.075],
          [-0.05, 0.12, 0.06],
        ] as const) {
          const tuft = at(
            mesh(
              roughen(new THREE.DodecahedronGeometry(radius, 0), radius * 0.25),
              material(folk.tufts, { roughness: 0.95 }),
            ),
            x,
            top - 0.04 - Math.hypot(x, z) * 0.5,
            z,
          );
          tuft.scale.y = 0.55;
          torso.add(wobble.ride(tuft));
        }
        const sprout = at(new THREE.Group(), 0, top + 0.02, 0);
        for (const side of [-1, 1]) {
          const blade = leaf("#5fcf7f", 0.16, 0.08);
          blade.rotation.z = -side * 0.9;
          sprout.add(blade);
        }
        torso.add(wobble.ride(sprout));
      }
      // A hat sits on the tip of the jelly and sways with it.
      const head = wobble.ride(at(new THREE.Group(), 0, top - 0.01, 0));
      head.scale.setScalar(0.95);
      torso.add(head);
      // Jelly arms hanging from its shoulders; the right one holds the pickaxe.
      const arm = (side: number) => {
        const pivot = new THREE.Group();
        const blob = at(mesh(new THREE.SphereGeometry(0.1, 16, 12), jelly), 0, -0.1, 0);
        blob.scale.set(0.78, 1.55, 0.78);
        pivot.add(blob);
        pivot.position.copy(surf(profile, 0.42, side * 1.35, -0.06));
        pivot.rotation.z = side * 0.55;
        return wobble.ride(pivot);
      };
      const armL = arm(-1),
        armR = arm(1);
      inHand(armR, pickaxe(), -0.24).rotation.x = Math.PI / 2;
      torso.add(armL, armR);
      figure.add(torso);
      const idle = (time: number, _delta: number, lively: number) => {
        wobble.tick(time, lively);
        loot.rotation.y = time * 0.35;
        loot.position.y = Math.sin(time * 1.3) * 0.02;
        bubbles.tick(time);
      };
      figure.userData = { torso, armL, armR, folk: true, squish: torso, idle, light, head };
      return figure;
    },
    // The Rock Golems (defense): stacked stone, a strongbox in the chest, a crystal lamp on the head.
    golem(theme) {
      const folk = theme.folk;
      const figure = new THREE.Group() as Character;
      const stoneMaterial = material(
        folk.golem,
        folk.glow ? { emissive: folk.glow, emissiveIntensity: 0.05, roughness: 0.85 } : { roughness: 0.9 },
      );
      const torso = new THREE.Group();
      torso.add(at(mesh(roughen(new THREE.BoxGeometry(0.62, 0.48, 0.42, 2, 2, 2), 0.03), stoneMaterial), 0, 0.64, 0));
      torso.add(at(mesh(roughen(new THREE.BoxGeometry(0.46, 0.2, 0.34, 2, 1, 2), 0.02), stoneMaterial), 0, 0.33, 0));
      torso.add(at(mesh(roughen(new THREE.BoxGeometry(0.32, 0.26, 0.3, 2, 2, 2), 0.025), stoneMaterial), 0, 1.0, 0));
      torso.add(at(mesh(new THREE.BoxGeometry(0.26, 0.24, 0.06), steel()), 0, 0.64, 0.22));
      const dial = at(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 12), gold()), 0, 0.64, 0.26);
      dial.rotation.x = Math.PI / 2;
      torso.add(dial);
      eyesAt(torso, 0.07, 1.02, 0.155, 0.035, "#8fe3ff", true);
      const lamp = at(mesh(new THREE.OctahedronGeometry(0.08, 0), crystalOf(theme)), 0, 1.24, 0);
      lamp.scale.y = 1.5;
      torso.add(lamp);
      folkDecor(
        torso,
        theme,
        [
          [0.3, 0.9, 0],
          [-0.3, 0.9, 0],
          [0.18, 1.13, -0.05],
        ],
        0.09,
      );
      // A hat sits small on the crystal lamp, which stays in sight under it.
      const head = at(new THREE.Group(), 0, 1.3, 0);
      head.rotation.z = 0.12;
      head.scale.setScalar(0.55);
      torso.add(head);
      figure.add(torso);
      for (const x of [-0.15, 0.15])
        figure.add(at(mesh(roughen(new THREE.BoxGeometry(0.16, 0.24, 0.18), 0.02), stoneMaterial), x, 0.12, 0));
      const armL = limb(0.3, 0.09, stoneMaterial),
        armR = limb(0.3, 0.09, stoneMaterial);
      armL.position.set(-0.42, 0.8, 0);
      armL.rotation.z = -0.2;
      armR.position.set(0.42, 0.8, 0);
      inHand(armR, pickaxe(), -0.42).rotation.x = Math.PI / 2;
      figure.add(armL, armR);
      figure.userData = { torso, armL, armR, folk: true, head };
      return figure;
    },
    // The Spark Wisps (clicks): a swarm of crackling balls of light.
    wisps(theme) {
      const [firstColor, secondColor] = theme.folk.wisps;
      const figure = new THREE.Group() as Character;
      const spots: Array<[number, number, number, string, number]> = [
        [-0.25, 0.9, 0, firstColor, 0.13],
        [0.25, 1.15, 0.05, secondColor, 0.12],
        [0, 0.6, 0.15, firstColor, 0.12],
        [0.05, 1.38, -0.1, secondColor, 0.08],
      ];
      let head: THREE.Object3D | undefined;
      for (const [x, y, z, color, radius] of spots) {
        const one = new THREE.Group();
        // A hat sits on the first light, the biggest, sized to it.
        if (!head) {
          head = at(new THREE.Group(), 0, radius, 0);
          head.scale.setScalar(radius / 0.22);
          one.add(head);
        }
        one.add(
          mesh(
            new THREE.SphereGeometry(radius, 14, 10),
            material(color, { emissive: color, emissiveIntensity: 2.2, roughness: 0.3 }),
            {
              cast: false,
            },
          ),
        );
        one.add(
          mesh(
            new THREE.SphereGeometry(radius * 1.7, 14, 10),
            new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false }),
            { cast: false },
          ),
        );
        for (let i = 0; i < 3; i++) {
          const spark = mesh(
            new THREE.BoxGeometry(radius * 1.6, 0.012, 0.012),
            new THREE.MeshBasicMaterial({ color: "#ffffff" }),
            { cast: false },
          );
          spark.rotation.set(random() * Math.PI, random() * Math.PI, random() * Math.PI);
          spark.position.set((random() - 0.5) * radius, (random() - 0.5) * radius, (random() - 0.5) * radius);
          one.add(spark);
        }
        one.position.set(x, y, z);
        figure.add(one);
      }
      figure.add(at(new THREE.PointLight(firstColor, 2, 3, 1.8), 0, 0.9, 0.2));
      figure.userData = { flying: true, folk: true, head };
      return figure;
    },
    foreman() {
      const { figure, armR } = body({ skin: "#f2c6a0", tunic: "#f08a24" });
      const stripe = at(
        mesh(
          new THREE.TorusGeometry(0.245, 0.025, 6, 20),
          material("#fff3b0", { emissive: "#fff3b0", emissiveIntensity: 0.5 }),
        ),
        0,
        0.55,
        0,
      );
      stripe.rotation.x = Math.PI / 2;
      figure.add(stripe);
      figure.add(role(at(halfSphere(0.25, material("#f2c14e", { roughness: 0.4 })), 0, 1.0, 0), "hat"));
      figure.add(
        role(
          at(
            mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 16), material("#e0a83a", { roughness: 0.4 })),
            0,
            1.0,
            0.03,
          ),
          "hat",
        ),
      );
      const lamp = at(
        mesh(
          new THREE.CylinderGeometry(0.06, 0.06, 0.06, 10),
          material("#fff3b0", { emissive: "#ffe9a0", emissiveIntensity: 0.9 }),
        ),
        0,
        1.13,
        0.22,
      );
      lamp.rotation.x = Math.PI / 2;
      figure.add(lamp);
      inHand(
        armR,
        role(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 10), material("#8fc6ff", { roughness: 0.6 })), "paper"),
        -0.36,
      ).rotation.z = Math.PI / 2;
      armR.rotation.x = -2.6;
      return figure as Character;
    },
    engineer() {
      const { figure, armR } = body({ skin: "#f2c6a0", tunic: "#4aa3df", beard: false });
      figure.add(role(at(halfSphere(0.225, material("#7a4a28")), 0, 0.92, -0.02), "hat"));
      figure.add(role(at(mesh(new THREE.SphereGeometry(0.1, 10, 8), material("#7a4a28")), 0, 1.08, -0.16), "hat"));
      goggles(figure, 1.06, 0.15);
      figure.add(role(at(mesh(new THREE.TorusGeometry(0.06, 0.025, 6, 8), gold()), 0.12, 0.6, 0.24), "trim"));
      const wrench = inHand(armR, new THREE.Group(), -0.36);
      wrench.add(role(at(mesh(new THREE.BoxGeometry(0.06, 0.5, 0.04), steel()), 0, 0.2, 0), "metal"));
      wrench.add(
        role(at(mesh(new THREE.TorusGeometry(0.08, 0.035, 6, 10, Math.PI * 1.5), steel()), 0, 0.5, 0), "metal"),
      );
      armR.rotation.x = -1.2;
      return figure as Character;
    },
    ratTamer() {
      const { figure, skinMaterial, armR } = body({ skin: "#7cc47a", tunic: "#5a4a3a", legs: "#2f2540", beard: false });
      ears(figure, skinMaterial, 0.92, 0.06);
      figure.add(
        role(at(mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 16), material("#231a2e")), 0, 1.06, 0), "hat"),
      );
      const top = role(
        at(mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.36, 12), material("#231a2e")), 0, 1.25, 0),
        "hat",
      );
      top.rotation.z = -0.15;
      figure.add(
        top,
        at(mesh(new THREE.CylinderGeometry(0.195, 0.195, 0.06, 12), material("#e05a4f")), -0.02, 1.12, 0),
      );
      const pipe = role(
        at(mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.36, 8), material("#c98a4f")), 0.1, 0.8, 0.3),
        "wood",
      );
      pipe.rotation.x = Math.PI / 2.4;
      figure.add(pipe);
      const rat = new THREE.Group();
      const ratBody = mesh(new THREE.CapsuleGeometry(0.07, 0.12, 4, 8), material("#9a8f84"));
      ratBody.rotation.z = Math.PI / 2;
      const ratHead = at(mesh(new THREE.ConeGeometry(0.06, 0.12, 8), material("#9a8f84")), 0.15, 0.02, 0);
      ratHead.rotation.z = -Math.PI / 2;
      rat.add(ratBody, ratHead);
      rat.position.set(-0.22, 0.78, 0);
      figure.add(rat);
      armR.rotation.set(-1.4, 0, 0.3);
      return figure as Character;
    },
    pilferer() {
      const { figure, armR } = body({ skin: "#f2c6a0", tunic: "#3a2d4a", legs: "#231a2e" });
      figure.add(role(at(halfSphere(0.235, material("#e05a4f"), Math.PI / 2.2), 0, 0.92, 0), "hat"));
      const mask = at(mesh(new THREE.TorusGeometry(0.205, 0.04, 6, 20), material("#231a2e")), 0, 0.93, 0);
      mask.rotation.x = Math.PI / 2;
      figure.add(mask);
      const sack = role(at(mesh(new THREE.SphereGeometry(0.24, 12, 10), material("#a8794a")), 0, 0.62, -0.3), "cloth");
      sack.scale.set(1, 1.1, 0.9);
      figure.add(sack, at(mesh(new THREE.OctahedronGeometry(0.08, 0), crystalMaterial), 0.05, 0.86, -0.3));
      armR.rotation.x = -0.6;
      return figure as Character;
    },
    sentinel() {
      const { figure, armL, armR } = body({ skin: "#f2c6a0", tunic: "#6f7f92" });
      figure.add(role(at(halfSphere(0.25, steel()), 0, 0.98, 0), "hat"));
      figure.add(role(at(mesh(new THREE.BoxGeometry(0.06, 0.18, 0.36), material("#e05a4f")), 0, 1.3, -0.03), "crest"));
      const shield = new THREE.Group();
      shield.add(
        role(
          mesh(
            new THREE.CylinderGeometry(0.36, 0.36, 0.06, 20),
            material("#6f7f92", { metalness: 0.7, roughness: 0.35 }),
          ),
          "metal",
        ),
      );
      const arrow = at(mesh(new THREE.TorusGeometry(0.17, 0.035, 6, 16, Math.PI * 1.4), gold()), 0, 0.04, 0);
      arrow.rotation.x = Math.PI / 2;
      shield.add(arrow);
      shield.rotation.x = Math.PI / 2;
      shield.position.set(-0.06, -0.2, 0.2);
      armL.add(shield);
      armL.rotation.set(-0.9, 0, -0.1);
      const spear = inHand(armR, new THREE.Group(), -0.36);
      spear.add(
        role(at(mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.3, 6), material("#8a5a35")), 0, 0.3, 0), "wood"),
      );
      spear.add(role(at(mesh(new THREE.ConeGeometry(0.06, 0.22, 6), steel()), 0, 1.05, 0), "metal"));
      armR.rotation.x = -0.4;
      return figure as Character;
    },
    ferretBreeder() {
      const { figure, armL, armR } = body({ skin: "#f2c6a0", tunic: "#c98a4f" });
      figure.add(role(at(mesh(new THREE.BoxGeometry(0.3, 0.34, 0.05), material("#e6dccb")), 0, 0.45, 0.25), "cloth"));
      figure.add(
        role(at(mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 16), material("#2f7a4a")), 0, 1.03, 0), "hat"),
      );
      figure.add(
        role(at(mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.22, 12), material("#3bb37f")), 0, 1.15, 0), "hat"),
      );
      const feather = at(mesh(new THREE.SphereGeometry(0.08, 8, 6), material("#ffffff")), 0.18, 1.25, -0.05);
      feather.scale.set(0.4, 1.8, 0.4);
      feather.rotation.z = -0.5;
      figure.add(feather);
      const ferret = new THREE.Group();
      const ferretBody = mesh(new THREE.CapsuleGeometry(0.08, 0.3, 4, 8), material("#f4efe6"));
      ferretBody.rotation.z = Math.PI / 2;
      const mask = at(mesh(new THREE.SphereGeometry(0.075, 10, 8), material("#8a5a35")), 0.24, 0.02, 0);
      ferret.add(ferretBody, mask);
      ferret.position.set(0, 0.55, 0.3);
      figure.add(ferret);
      armL.rotation.set(-1.1, 0, 0.5);
      armR.rotation.set(-1.1, 0, -0.5);
      return figure as Character;
    },
  };

  return { BUILD, pickaxe, dressPickaxe, halfSphere };
}

export type Characters = ReturnType<typeof createCharacters>;
