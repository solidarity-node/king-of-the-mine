import * as THREE from "three";
import type { Islands } from "./islands.ts";
import { gumdrop, radiusAt, surf, wobbler } from "./slime.ts";
import type { Theme } from "./themes.ts";
import type { Toolkit } from "./toolkit.ts";

/** The races' mascots, the cave folk, then the heroes. */
export type CharacterKind =
  | "grower"
  | "slime"
  | "golem"
  | "wisps"
  | "foreman"
  | "engineer"
  | "ratTamer"
  | "pilferer"
  | "sentinel"
  | "ferretBreeder";

/** The mascot of each race, by its number. */
export const raceMiner: readonly CharacterKind[] = ["grower", "slime", "golem", "wisps"];

/** The heroes, the characters that wear an outfit of the shop. */
export type HeroKind = Exclude<CharacterKind, "grower" | "slime" | "golem" | "wisps">;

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
    idle?: (time: number, dt: number, lively: number) => void;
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
export function createCharacters(tk: Toolkit, { prism }: Pick<Islands, "prism">) {
  const { at, base, crystalMat, crystalOf, glowing, gold, jellyOf, leaf, mat, mesh, rand, roughen, specks, steel } = tk;
  /** Names what a part of a hero is made of, so an outfit knows what to dye: its hat, its boots, the metal of its tool… */
  const role = <T extends THREE.Object3D>(o: T, r: Role): T => {
    o.userData.role = r;
    return o;
  };
  function limb(len: number, r: number, material: THREE.Material, part?: Role) {
    const pivot = new THREE.Group();
    const m = at(mesh(new THREE.CapsuleGeometry(r, len, 4, 8), material), 0, -len / 2, 0);
    pivot.add(part ? role(m, part) : m);
    return pivot;
  }
  /** A pickaxe: steel on wood in the base look; a skin of the shop changes its handle, its head and what decorates it. */
  function pickaxe(t: Theme = base) {
    const p = t.pickaxe;
    const g = new THREE.Group();
    g.name = "pickaxe";
    g.add(at(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 6), mat(p.handle)), 0, 0.35, 0));
    const head = p.head
      ? mat(p.head, {
          metalness: p.decor === "snow" ? 0.1 : 0.5,
          roughness: 0.35,
          ...(p.glow ? { emissive: p.glow, emissiveIntensity: p.decor === "lava" ? 1.4 : 0.5 } : {}),
        })
      : steel();
    g.add(at(mesh(new THREE.TorusGeometry(0.22, 0.04, 6, 12, Math.PI * 0.9), head), 0, 0.62, 0));
    if (p.decor === "lava") {
      // Embers along the head, and a hot band on the handle.
      for (const a of [0.5, 1.4, 2.3])
        g.add(
          at(
            mesh(new THREE.OctahedronGeometry(0.035, 0), mat("#ffd08a", { emissive: "#ff7a00", emissiveIntensity: 2 })),
            Math.cos(a) * 0.22,
            0.62 + Math.sin(a) * 0.22,
            0,
          ),
        );
      g.add(
        at(
          mesh(
            new THREE.TorusGeometry(0.035, 0.012, 6, 10),
            mat("#ff8a2a", { emissive: "#ff5a00", emissiveIntensity: 1.2 }),
          ),
          0,
          0.5,
          0,
        ),
      );
    } else if (p.decor === "snow") {
      // Ice crystals at both points of the head.
      for (const s of [-1, 1]) {
        const ice = at(mesh(new THREE.OctahedronGeometry(0.06, 0), crystalOf(t)), s * 0.21, 0.6, 0);
        ice.scale.set(0.7, 1.4, 0.7);
        g.add(ice);
      }
    } else if (p.decor === "moss") {
      // Leaves around the handle, moss on the head.
      for (const y of [0.22, 0.42]) {
        const leaf = at(mesh(new THREE.SphereGeometry(0.05, 8, 6), mat("#3bb37f")), 0.04, y, 0);
        leaf.scale.set(1.6, 0.35, 1);
        g.add(leaf);
      }
      g.add(at(mesh(new THREE.SphereGeometry(0.06, 8, 6), mat("#4f9a4a", { roughness: 0.95 })), 0, 0.84, 0));
    }
    return g;
  }

  /** Puts the pickaxe of theme t in a character's hands; a flying swarm carries a small one when a skin is worn. */
  function dressPickaxe(c: Character, t: Theme) {
    if (t.pickaxe.head === null) return;
    let old: THREE.Object3D | undefined;
    c.traverse((o) => {
      if (!old && o.name === "pickaxe") old = o;
    });
    const fresh = pickaxe(t);
    if (old?.parent) {
      fresh.position.copy(old.position);
      fresh.rotation.copy(old.rotation);
      fresh.scale.copy(old.scale);
      old.parent.add(fresh);
      old.removeFromParent();
    } else if (c.userData.flying) {
      fresh.position.set(0.1, 0.55, 0.15);
      fresh.rotation.z = 0.5;
      fresh.scale.setScalar(0.6);
      c.add(fresh);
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
    const g = new THREE.Group() as Character;
    const skinM = mat(skin, { roughness: 0.6 }),
      tunicM = mat(tunic, { roughness: 0.7 });
    const torso = at(mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.5, 10), tunicM), 0, 0.47, 0);
    g.add(torso);
    g.add(role(at(mesh(new THREE.CylinderGeometry(0.235, 0.25, 0.07, 10), mat("#7a4a28")), 0, 0.4, 0), "belt"));
    g.add(role(at(mesh(new THREE.BoxGeometry(0.09, 0.08, 0.04), gold()), 0, 0.4, 0.25), "buckle"));
    for (const x of [-0.1, 0.1]) {
      g.add(role(at(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.24, 8), mat(legs)), x, 0.14, 0), "legs"));
      const boot = role(at(mesh(new THREE.SphereGeometry(0.09, 10, 8), mat("#4a2e17")), x, 0.04, 0.03), "boot");
      boot.scale.set(1, 0.6, 1.4);
      g.add(boot);
    }
    g.add(at(mesh(new THREE.SphereGeometry(0.21, 18, 14), skinM), 0, 0.88, 0));
    if (beard) {
      const b = role(
        at(mesh(new THREE.ConeGeometry(0.2, 0.42, 12), mat(beardColor, { roughness: 0.9 })), 0, 0.68, 0.09),
        "beard",
      );
      b.rotation.x = Math.PI;
      g.add(b);
      g.add(at(mesh(new THREE.SphereGeometry(0.065, 10, 8), mat("#e8a07a", { roughness: 0.6 })), 0, 0.85, 0.21));
    }
    const armL = limb(0.26, 0.06, tunicM),
      armR = limb(0.26, 0.06, tunicM);
    armL.position.set(-0.26, 0.66, 0);
    armL.rotation.z = -0.25;
    armR.position.set(0.26, 0.66, 0);
    g.add(armL, armR);
    g.userData = { torso, armL, armR };
    return { g, skinM, armL, armR };
  }
  const inHand = <T extends THREE.Object3D>(arm: THREE.Object3D, obj: T, y = -0.38): T => {
    obj.position.y = y;
    arm.add(obj);
    return obj;
  };
  const goggles = (g: THREE.Group, y = 1.0, z = 0.18) => {
    for (const s of [-1, 1]) {
      g.add(role(at(mesh(new THREE.TorusGeometry(0.06, 0.02, 6, 12), gold()), s * 0.085, y, z), "trim"));
      g.add(
        at(
          mesh(
            new THREE.SphereGeometry(0.05, 10, 8),
            mat("#8fe3ff", { emissive: "#2aa7d6", emissiveIntensity: 0.6, roughness: 0.1 }),
          ),
          s * 0.085,
          y,
          z,
        ),
      );
    }
  };
  const ears = (g: THREE.Group, skinM: THREE.Material, y = 0.9, size = 0.07) => {
    for (const s of [-1, 1]) {
      const ear = at(mesh(new THREE.ConeGeometry(size, size * 4.5, 6), skinM), s * 0.27, y, 0);
      ear.rotation.z = s * Math.PI * 0.42;
      g.add(ear);
    }
  };
  const halfSphere = (r: number, color: THREE.Material, cut = Math.PI / 2) =>
    mesh(new THREE.SphereGeometry(r, 16, 10, 0, Math.PI * 2, 0, cut), color);

  /** Lava cracks, a cap of snow or tufts of moss on a creature of the cave folk, around a point of its body. */
  function folkDecor(g: THREE.Object3D, t: Theme, spots: Array<[number, number, number]>, size: number) {
    const f = t.folk;
    for (const [x, y, z] of spots) {
      if (f.decor === "lava") {
        const crack = at(
          mesh(
            new THREE.BoxGeometry(size * 1.6, size * 0.18, size * 0.18),
            mat("#ff8a2a", { emissive: "#ff4a00", emissiveIntensity: 1.8 }),
            { cast: false },
          ),
          x,
          y,
          z,
        );
        crack.rotation.set(rand(), rand() * Math.PI, rand());
        g.add(crack);
      } else if (f.decor === "snow") {
        const cap = at(
          mesh(new THREE.SphereGeometry(size, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat("#ffffff", { roughness: 1 })),
          x,
          y,
          z,
        );
        cap.scale.y = 0.45;
        g.add(cap);
      } else {
        const tuft = at(
          mesh(roughen(new THREE.DodecahedronGeometry(size, 0), size * 0.25), mat(f.tufts, { roughness: 0.95 })),
          x,
          y,
          z,
        );
        tuft.scale.y = 0.55;
        g.add(tuft);
      }
    }
  }
  const eyesAt = (g: THREE.Object3D, x: number, y: number, z: number, r = 0.045, color = "#231a2e", glow = false) => {
    for (const s of [-1, 1])
      g.add(
        at(
          mesh(
            new THREE.SphereGeometry(r, 8, 6),
            glow ? mat(color, { emissive: color, emissiveIntensity: 1.6 }) : mat(color),
          ),
          s * x,
          y,
          z,
        ),
      );
  };

  const BUILD: Record<CharacterKind, (t: Theme) => Character> = {
    // The Crystal Growers (economy): a boulder on stubby feet, crystals growing from its back.
    grower(t) {
      const f = t.folk;
      const g = new THREE.Group() as Character;
      const rockM = mat(
        f.rock,
        f.glow ? { emissive: f.glow, emissiveIntensity: 0.05, roughness: 0.9 } : { roughness: 0.95 },
      );
      const gemM = mat(f.gem.color, {
        emissive: f.gem.emissive,
        emissiveIntensity: 1.1,
        roughness: 0.2,
        metalness: 0.1,
      });
      const torso = new THREE.Group();
      const rock = mesh(roughen(new THREE.DodecahedronGeometry(0.42, 1), 0.05), rockM);
      rock.scale.set(1, 0.92, 0.95);
      torso.add(rock);
      const spikes: Array<[number, number, number, number, number, number, number]> = [
        [0, 0.3, -0.08, 0.42, 0.09, -0.3, 0],
        [0.18, 0.24, -0.12, 0.32, 0.07, -0.35, -0.45],
        [-0.2, 0.22, -0.1, 0.34, 0.075, -0.35, 0.5],
        [0.08, 0.14, -0.3, 0.28, 0.06, -0.9, -0.2],
        [-0.12, 0.08, -0.34, 0.24, 0.055, -1.1, 0.25],
      ];
      for (const [x, y, z, h, r, rx, rz] of spikes) {
        const p = prism(h, r, gemM);
        p.position.set(x, y, z);
        p.rotation.set(rx, 0, rz);
        torso.add(p);
      }
      eyesAt(torso, 0.12, 0.06, 0.37);
      if (f.decor !== "none")
        folkDecor(
          torso,
          t,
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
      g.add(torso);
      for (const x of [-0.18, 0.18]) {
        const foot = at(mesh(roughen(new THREE.DodecahedronGeometry(0.11, 0), 0.02), rockM), x, 0.09, 0.08);
        foot.scale.y = 0.7;
        g.add(foot);
      }
      const armL = limb(0.2, 0.07, rockM),
        armR = limb(0.2, 0.07, rockM);
      armL.position.set(-0.4, 0.62, 0.05);
      armL.rotation.z = -0.35;
      armR.position.set(0.4, 0.62, 0.05);
      inHand(armR, pickaxe(), -0.3).rotation.x = Math.PI / 2;
      g.add(armL, armR);
      g.userData = { torso, armL, armR, folk: true, head };
      return g;
    },
    // The Gem Slimes (attack): a see-through jelly, the loot it swallowed floating inside, bubbles rising, a crystal glowing in its belly.
    slime(t) {
      const f = t.folk;
      const g = new THREE.Group() as Character;
      const torso = new THREE.Group();
      const { geo, profile } = gumdrop(0.92, 0.54, 0.64);
      const w = wobbler(geo, 0.045);
      const jelly = jellyOf(t);
      torso.add(mesh(geo, jelly));
      // The loot inside, turning slowly.
      const loot = new THREE.Group();
      loot.add(at(mesh(new THREE.OctahedronGeometry(0.1, 0), glowing("#ff7ad9", "#c0287a", 0.8)), 0.12, 0.34, 0.02));
      const crystal = at(mesh(new THREE.OctahedronGeometry(0.085, 0), crystalOf(t)), -0.13, 0.55, -0.06);
      crystal.scale.y = 1.6;
      loot.add(crystal);
      for (const [x, y, z, r] of [
        [-0.16, 0.2, 0.1, 1.2],
        [0.16, 0.6, -0.1, 0.4],
        [0.02, 0.14, -0.18, 2],
      ] as const) {
        const coin = at(mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.022, 14), gold()), x, y, z);
        coin.rotation.set(r, r * 0.6, 0);
        loot.add(coin);
      }
      const inside = (): [number, number, number] => [(rand() - 0.5) * 0.4, 0.18 + rand() * 0.45, (rand() - 0.5) * 0.3];
      if (f.decor === "lava")
        for (let i = 0; i < 4; i++)
          loot.add(at(mesh(new THREE.OctahedronGeometry(0.035, 0), glowing("#ffd08a", "#ff7a00", 2.6)), ...inside()));
      else if (f.decor === "snow")
        for (let i = 0; i < 3; i++)
          loot.add(
            at(
              mesh(
                new THREE.BoxGeometry(0.07, 0.07, 0.07),
                mat("#e8fbff", { roughness: 0.1, emissive: "#7fd8ff", emissiveIntensity: 0.3 }),
              ),
              ...inside(),
            ),
          );
      else if (f.decor === "moss") {
        for (let i = 0; i < 3; i++) {
          const l = at(leaf(f.tufts, 0.12, 0.07), ...inside());
          l.rotation.set(rand() * 3, rand() * 3, rand() * 3);
          loot.add(l);
        }
      }
      torso.add(loot);
      const light = at(new THREE.PointLight(t.crystal.color, 3.5, 2.2, 2), -0.1, 0.45, 0);
      torso.add(light);
      // Bubbles rising inside.
      const bubbles = specks(
        9,
        new THREE.SphereGeometry(0.027, 10, 8),
        mat("#ffffff", { roughness: 0.05, emissive: "#ffffff", emissiveIntensity: 0.25, flatShading: false }),
        (q, time) => {
          const y = 0.08 + ((q.p + time * q.sp) % 1) * 0.7;
          const room = radiusAt(profile, y) * 0.62 * q.r * 1.6;
          q.o.position.set(Math.cos(q.a) * room + Math.sin(time * 3 + q.a) * 0.015, y, Math.sin(q.a) * room);
          q.o.scale.setScalar(0.65 + q.r);
        },
      );
      bubbles.swarm.castShadow = false;
      torso.add(bubbles.swarm);
      // Round eyes floating at the surface, and a small round mouth.
      const white = mat("#ffffff", {
        roughness: 0.2,
        emissive: "#ffffff",
        emissiveIntensity: 0.15,
        flatShading: false,
      });
      const dark = mat("#140c1e", { roughness: 0.1, flatShading: false });
      for (const s of [-1, 1]) {
        const eye = at(new THREE.Group(), ...surf(profile, 0.58, s * 0.3, -0.025).toArray());
        eye.rotation.set(-0.2, s * 0.3, 0);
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
        torso.add(w.ride(eye));
      }
      const mouth = at(
        mesh(new THREE.TorusGeometry(0.03, 0.013, 8, 16), dark),
        ...surf(profile, 0.45, 0, -0.004).toArray(),
      );
      mouth.scale.y = 0.75;
      torso.add(w.ride(mouth));
      // Embers caught under its skin, a cap of snow, or tufts of moss and a sprout.
      const top = profile[profile.length - 1]!.y;
      if (f.decor === "lava") {
        for (const [y, a] of [
          [0.3, 0.9],
          [0.62, -1.0],
          [0.48, 2.4],
          [0.2, -2.2],
        ] as const) {
          const e = at(
            mesh(new THREE.OctahedronGeometry(0.045, 0), glowing("#ffd08a", "#ff7a00", 2.4)),
            ...surf(profile, y, a, -0.12).toArray(),
          );
          e.rotation.set(rand() * 3, rand() * 3, 0);
          torso.add(w.ride(e));
        }
      } else if (f.decor === "snow") {
        torso.add(
          w.ride(
            at(
              mesh(
                new THREE.SphereGeometry(0.31, 24, 10, 0, Math.PI * 2, 0, 0.92),
                mat("#ffffff", { roughness: 1, flatShading: false }),
              ),
              0,
              top - 0.28,
              0,
            ),
          ),
        );
      } else if (f.decor === "moss") {
        for (const [x, z, r] of [
          [0.06, 0.05, 0.09],
          [-0.1, -0.02, 0.07],
          [0.02, -0.12, 0.075],
          [-0.05, 0.12, 0.06],
        ] as const) {
          const tuft = at(
            mesh(roughen(new THREE.DodecahedronGeometry(r, 0), r * 0.25), mat(f.tufts, { roughness: 0.95 })),
            x,
            top - 0.04 - Math.hypot(x, z) * 0.5,
            z,
          );
          tuft.scale.y = 0.55;
          torso.add(w.ride(tuft));
        }
        const sprout = at(new THREE.Group(), 0, top + 0.02, 0);
        for (const s of [-1, 1]) {
          const l = leaf("#5fcf7f", 0.16, 0.08);
          l.rotation.z = -s * 0.9;
          sprout.add(l);
        }
        torso.add(w.ride(sprout));
      }
      // A hat sits on the tip of the jelly and sways with it.
      const head = w.ride(at(new THREE.Group(), 0, top - 0.01, 0));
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
        return w.ride(pivot);
      };
      const armL = arm(-1),
        armR = arm(1);
      inHand(armR, pickaxe(), -0.24).rotation.x = Math.PI / 2;
      torso.add(armL, armR);
      g.add(torso);
      const idle = (time: number, _dt: number, lively: number) => {
        w.tick(time, lively);
        loot.rotation.y = time * 0.35;
        loot.position.y = Math.sin(time * 1.3) * 0.02;
        bubbles.tick(time);
      };
      g.userData = { torso, armL, armR, folk: true, squish: torso, idle, light, head };
      return g;
    },
    // The Rock Golems (defense): stacked stone, a strongbox in the chest, a crystal lamp on the head.
    golem(t) {
      const f = t.folk;
      const g = new THREE.Group() as Character;
      const stoneM = mat(
        f.golem,
        f.glow ? { emissive: f.glow, emissiveIntensity: 0.05, roughness: 0.85 } : { roughness: 0.9 },
      );
      const torso = new THREE.Group();
      torso.add(at(mesh(roughen(new THREE.BoxGeometry(0.62, 0.48, 0.42, 2, 2, 2), 0.03), stoneM), 0, 0.64, 0));
      torso.add(at(mesh(roughen(new THREE.BoxGeometry(0.46, 0.2, 0.34, 2, 1, 2), 0.02), stoneM), 0, 0.33, 0));
      torso.add(at(mesh(roughen(new THREE.BoxGeometry(0.32, 0.26, 0.3, 2, 2, 2), 0.025), stoneM), 0, 1.0, 0));
      torso.add(at(mesh(new THREE.BoxGeometry(0.26, 0.24, 0.06), steel()), 0, 0.64, 0.22));
      const dial = at(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 12), gold()), 0, 0.64, 0.26);
      dial.rotation.x = Math.PI / 2;
      torso.add(dial);
      eyesAt(torso, 0.07, 1.02, 0.155, 0.035, "#8fe3ff", true);
      const lamp = at(mesh(new THREE.OctahedronGeometry(0.08, 0), crystalOf(t)), 0, 1.24, 0);
      lamp.scale.y = 1.5;
      torso.add(lamp);
      folkDecor(
        torso,
        t,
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
      g.add(torso);
      for (const x of [-0.15, 0.15])
        g.add(at(mesh(roughen(new THREE.BoxGeometry(0.16, 0.24, 0.18), 0.02), stoneM), x, 0.12, 0));
      const armL = limb(0.3, 0.09, stoneM),
        armR = limb(0.3, 0.09, stoneM);
      armL.position.set(-0.42, 0.8, 0);
      armL.rotation.z = -0.2;
      armR.position.set(0.42, 0.8, 0);
      inHand(armR, pickaxe(), -0.42).rotation.x = Math.PI / 2;
      g.add(armL, armR);
      g.userData = { torso, armL, armR, folk: true, head };
      return g;
    },
    // The Spark Wisps (clicks): a swarm of crackling balls of light.
    wisps(t) {
      const [c1, c2] = t.folk.wisps;
      const g = new THREE.Group() as Character;
      const spots: Array<[number, number, number, string, number]> = [
        [-0.25, 0.9, 0, c1, 0.13],
        [0.25, 1.15, 0.05, c2, 0.12],
        [0, 0.6, 0.15, c1, 0.12],
        [0.05, 1.38, -0.1, c2, 0.08],
      ];
      let head: THREE.Object3D | undefined;
      for (const [x, y, z, c, r] of spots) {
        const one = new THREE.Group();
        // A hat sits on the first light, the biggest, sized to it.
        if (!head) {
          head = at(new THREE.Group(), 0, r, 0);
          head.scale.setScalar(r / 0.22);
          one.add(head);
        }
        one.add(
          mesh(new THREE.SphereGeometry(r, 14, 10), mat(c, { emissive: c, emissiveIntensity: 2.2, roughness: 0.3 }), {
            cast: false,
          }),
        );
        one.add(
          mesh(
            new THREE.SphereGeometry(r * 1.7, 14, 10),
            new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.22, depthWrite: false }),
            { cast: false },
          ),
        );
        for (let k = 0; k < 3; k++) {
          const spark = mesh(
            new THREE.BoxGeometry(r * 1.6, 0.012, 0.012),
            new THREE.MeshBasicMaterial({ color: "#ffffff" }),
            { cast: false },
          );
          spark.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
          spark.position.set((rand() - 0.5) * r, (rand() - 0.5) * r, (rand() - 0.5) * r);
          one.add(spark);
        }
        one.position.set(x, y, z);
        g.add(one);
      }
      g.add(at(new THREE.PointLight(c1, 2, 3, 1.8), 0, 0.9, 0.2));
      g.userData = { flying: true, folk: true, head };
      return g;
    },
    foreman() {
      const { g, armR } = body({ skin: "#f2c6a0", tunic: "#f08a24" });
      const stripe = at(
        mesh(
          new THREE.TorusGeometry(0.245, 0.025, 6, 20),
          mat("#fff3b0", { emissive: "#fff3b0", emissiveIntensity: 0.5 }),
        ),
        0,
        0.55,
        0,
      );
      stripe.rotation.x = Math.PI / 2;
      g.add(stripe);
      g.add(role(at(halfSphere(0.25, mat("#f2c14e", { roughness: 0.4 })), 0, 1.0, 0), "hat"));
      g.add(
        role(
          at(mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 16), mat("#e0a83a", { roughness: 0.4 })), 0, 1.0, 0.03),
          "hat",
        ),
      );
      const lamp = at(
        mesh(
          new THREE.CylinderGeometry(0.06, 0.06, 0.06, 10),
          mat("#fff3b0", { emissive: "#ffe9a0", emissiveIntensity: 0.9 }),
        ),
        0,
        1.13,
        0.22,
      );
      lamp.rotation.x = Math.PI / 2;
      g.add(lamp);
      inHand(
        armR,
        role(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 10), mat("#8fc6ff", { roughness: 0.6 })), "paper"),
        -0.36,
      ).rotation.z = Math.PI / 2;
      armR.rotation.x = -2.6;
      return g as Character;
    },
    engineer() {
      const { g, armR } = body({ skin: "#f2c6a0", tunic: "#4aa3df", beard: false });
      g.add(role(at(halfSphere(0.225, mat("#7a4a28")), 0, 0.92, -0.02), "hat"));
      g.add(role(at(mesh(new THREE.SphereGeometry(0.1, 10, 8), mat("#7a4a28")), 0, 1.08, -0.16), "hat"));
      goggles(g, 1.06, 0.15);
      g.add(role(at(mesh(new THREE.TorusGeometry(0.06, 0.025, 6, 8), gold()), 0.12, 0.6, 0.24), "trim"));
      const wrench = inHand(armR, new THREE.Group(), -0.36);
      wrench.add(role(at(mesh(new THREE.BoxGeometry(0.06, 0.5, 0.04), steel()), 0, 0.2, 0), "metal"));
      wrench.add(
        role(at(mesh(new THREE.TorusGeometry(0.08, 0.035, 6, 10, Math.PI * 1.5), steel()), 0, 0.5, 0), "metal"),
      );
      armR.rotation.x = -1.2;
      return g as Character;
    },
    ratTamer() {
      const { g, skinM, armR } = body({ skin: "#7cc47a", tunic: "#5a4a3a", legs: "#2f2540", beard: false });
      ears(g, skinM, 0.92, 0.06);
      g.add(role(at(mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 16), mat("#231a2e")), 0, 1.06, 0), "hat"));
      const top = role(at(mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.36, 12), mat("#231a2e")), 0, 1.25, 0), "hat");
      top.rotation.z = -0.15;
      g.add(top, at(mesh(new THREE.CylinderGeometry(0.195, 0.195, 0.06, 12), mat("#e05a4f")), -0.02, 1.12, 0));
      const pipe = role(
        at(mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.36, 8), mat("#c98a4f")), 0.1, 0.8, 0.3),
        "wood",
      );
      pipe.rotation.x = Math.PI / 2.4;
      g.add(pipe);
      const rat = new THREE.Group();
      const rb = mesh(new THREE.CapsuleGeometry(0.07, 0.12, 4, 8), mat("#9a8f84"));
      rb.rotation.z = Math.PI / 2;
      const rh = at(mesh(new THREE.ConeGeometry(0.06, 0.12, 8), mat("#9a8f84")), 0.15, 0.02, 0);
      rh.rotation.z = -Math.PI / 2;
      rat.add(rb, rh);
      rat.position.set(-0.22, 0.78, 0);
      g.add(rat);
      armR.rotation.set(-1.4, 0, 0.3);
      return g as Character;
    },
    pilferer() {
      const { g, armR } = body({ skin: "#f2c6a0", tunic: "#3a2d4a", legs: "#231a2e" });
      g.add(role(at(halfSphere(0.235, mat("#e05a4f"), Math.PI / 2.2), 0, 0.92, 0), "hat"));
      const mask = at(mesh(new THREE.TorusGeometry(0.205, 0.04, 6, 20), mat("#231a2e")), 0, 0.93, 0);
      mask.rotation.x = Math.PI / 2;
      g.add(mask);
      const sack = role(at(mesh(new THREE.SphereGeometry(0.24, 12, 10), mat("#a8794a")), 0, 0.62, -0.3), "cloth");
      sack.scale.set(1, 1.1, 0.9);
      g.add(sack, at(mesh(new THREE.OctahedronGeometry(0.08, 0), crystalMat), 0.05, 0.86, -0.3));
      armR.rotation.x = -0.6;
      return g as Character;
    },
    sentinel() {
      const { g, armL, armR } = body({ skin: "#f2c6a0", tunic: "#6f7f92" });
      g.add(role(at(halfSphere(0.25, steel()), 0, 0.98, 0), "hat"));
      g.add(role(at(mesh(new THREE.BoxGeometry(0.06, 0.18, 0.36), mat("#e05a4f")), 0, 1.3, -0.03), "crest"));
      const shield = new THREE.Group();
      shield.add(
        role(
          mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 20), mat("#6f7f92", { metalness: 0.7, roughness: 0.35 })),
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
      spear.add(role(at(mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.3, 6), mat("#8a5a35")), 0, 0.3, 0), "wood"));
      spear.add(role(at(mesh(new THREE.ConeGeometry(0.06, 0.22, 6), steel()), 0, 1.05, 0), "metal"));
      armR.rotation.x = -0.4;
      return g as Character;
    },
    ferretBreeder() {
      const { g, armL, armR } = body({ skin: "#f2c6a0", tunic: "#c98a4f" });
      g.add(role(at(mesh(new THREE.BoxGeometry(0.3, 0.34, 0.05), mat("#e6dccb")), 0, 0.45, 0.25), "cloth"));
      g.add(role(at(mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 16), mat("#2f7a4a")), 0, 1.03, 0), "hat"));
      g.add(role(at(mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.22, 12), mat("#3bb37f")), 0, 1.15, 0), "hat"));
      const feather = at(mesh(new THREE.SphereGeometry(0.08, 8, 6), mat("#ffffff")), 0.18, 1.25, -0.05);
      feather.scale.set(0.4, 1.8, 0.4);
      feather.rotation.z = -0.5;
      g.add(feather);
      const ferret = new THREE.Group();
      const fb = mesh(new THREE.CapsuleGeometry(0.08, 0.3, 4, 8), mat("#f4efe6"));
      fb.rotation.z = Math.PI / 2;
      const mask = at(mesh(new THREE.SphereGeometry(0.075, 10, 8), mat("#8a5a35")), 0.24, 0.02, 0);
      ferret.add(fb, mask);
      ferret.position.set(0, 0.55, 0.3);
      g.add(ferret);
      armL.rotation.set(-1.1, 0, 0.5);
      armR.rotation.set(-1.1, 0, -0.5);
      return g as Character;
    },
  };

  return { BUILD, pickaxe, dressPickaxe, halfSphere };
}

export type Characters = ReturnType<typeof createCharacters>;
