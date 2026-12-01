import * as THREE from "three";
import { THEMES, type Decor, type Theme } from "./themes.ts";

// The 3D models of the arena (ArenaView), built from simple shapes in the
// flat cartoon style of the game: flat shading, ink-dark outlines left to
// the light, gem colours. UI decoration only: nothing here knows a rule of
// the game. Option 1 of public/mockups/match-3d.html. A skin of the shop
// (themes.ts) changes colours, materials and accessories, never a shape.

/** The races' mascots, the cave folk, then the heroes. */
export type CharacterKind = "grower" | "slime" | "golem" | "wisps" | "foreman" | "engineer" | "ratTamer" | "pilferer" | "sentinel" | "ferretBreeder";

/** The mascot of each race, by its number. */
export const raceMiner: readonly CharacterKind[] = ["grower", "slime", "golem", "wisps"];

/** A character, with the parts that move. `folk`: a mascot of the cave folk, dressed by its builder; `squish`: the jelly a gesture squashes. */
export interface Character extends THREE.Group {
  userData: { torso?: THREE.Object3D; armL?: THREE.Object3D; armR?: THREE.Object3D; flying?: boolean; folk?: boolean; squish?: THREE.Object3D };
}

export interface Pedestal extends THREE.Group {
  userData: { ring: THREE.Mesh; ringMat: THREE.MeshBasicMaterial; steps: number; state: string };
}

export interface Torch extends THREE.Group {
  userData: { flame: THREE.Mesh; light: THREE.PointLight; seed: number };
}

export interface Hoard extends THREE.Group {
  userData: { fill: (share: number) => void };
}

export function createKit(seedStart = 7) {
  let seed = seedStart;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const mat = (color: THREE.ColorRepresentation, o: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, flatShading: true, ...o });
  const mesh = (geo: THREE.BufferGeometry, material: THREE.Material, { cast = true, receive = false } = {}) => {
    const m = new THREE.Mesh(geo, material);
    m.castShadow = cast;
    m.receiveShadow = receive;
    return m;
  };
  const at = <T extends THREE.Object3D>(obj: T, x: number, y: number, z: number): T => {
    obj.position.set(x, y, z);
    return obj;
  };
  /** Moves every vertex by a noise of its position, so shared vertices stay together. */
  const roughen = (geo: THREE.BufferGeometry, amount: number, keep: (x: number, y: number, z: number) => boolean = () => false) => {
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (keep(x, y, z)) continue;
      const n = (a: number) => (Math.sin(x * 12.9898 * a + y * 78.233 + z * 37.719 * a) * 43758.5453) % 1;
      p.setXYZ(i, x + n(1.1) * amount, y + n(1.7) * amount, z + n(2.3) * amount);
    }
    geo.computeVertexNormals();
    return geo;
  };
  const crystalMat = new THREE.MeshStandardMaterial({ color: "#a47bff", emissive: "#6a2fd0", emissiveIntensity: 1.3, roughness: 0.12, metalness: 0.1, flatShading: true });
  const base = THEMES.base!;
  const crystalMats = new Map<Theme, THREE.MeshStandardMaterial>([[base, crystalMat]]);
  /** The crystal material of a theme, shared by everything of that theme. */
  const crystalOf = (t: Theme) => {
    let m = crystalMats.get(t);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color: t.crystal.color, emissive: t.crystal.emissive, emissiveIntensity: 1.3, roughness: 0.12, metalness: 0.1, flatShading: true });
      crystalMats.set(t, m);
    }
    return m;
  };
  /** An invisible volume that takes the taps, larger than the model, so a thumb finds it easily. */
  const hitArea = (radius: number, height: number) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 10), new THREE.MeshBasicMaterial());
    m.visible = false;
    m.position.y = height / 2;
    return m;
  };
  const gold = () => mat("#ffc94a", { metalness: 0.9, roughness: 0.28, emissive: "#6a4500", emissiveIntensity: 0.4 });
  const steel = () => mat("#b8c4d2", { metalness: 0.85, roughness: 0.3 });

  // ── Islands, crystals, hoards ──
  function island(radius: number, top: string, trim: string, t: Theme = base) {
    const g = new THREE.Group();
    g.add(mesh(roughen(new THREE.CylinderGeometry(radius, radius * 0.95, 0.6, 12, 1), 0.06, (_x, y) => y > 0.29), mat(t.island.top ?? top, { roughness: 0.95 }), { receive: true }));
    const ringMat = mat(trim, { emissive: trim, emissiveIntensity: 0.22, roughness: 0.4, metalness: 0.6 });
    const ring = mesh(new THREE.TorusGeometry(radius * 0.93, 0.035, 6, 48), ringMat, { cast: false });
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.305;
    g.add(ring);
    const under = mesh(roughen(new THREE.ConeGeometry(radius * 0.96, radius * 1.45, 12, 5), 0.22, (_x, y) => y > radius * 0.72), mat(t.island.under));
    under.rotation.x = Math.PI;
    under.position.y = -0.3 - radius * 0.725;
    g.add(under);
    for (let i = 0; i < 6; i++) {
      const a = rand() * Math.PI * 2, r = radius * (0.4 + rand() * 0.5);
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
      new THREE.MeshStandardMaterial({ color: "#fff", roughness: 0.18, metalness: 0.25, flatShading: true, emissive: "#2a1250", emissiveIntensity: 0.5 }),
      max,
    );
    const coinsMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.11, 0.035, 14), gold(), max);
    gemsMesh.castShadow = coinsMesh.castShadow = true;
    const colors = ["#8f5bd6", "#c3a3f2", "#6d3db8", "#b48cff", "#e05a4f", "#3bb37f", "#8f5bd6"].map((c) => new THREE.Color(c));
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    let ng = 0, nc = 0;
    // Most gems lie on the surface of the mound, so its shape reads.
    for (let i = 0; i < max; i++) {
      const r = radius * Math.sqrt(rand()), a = rand() * Math.PI * 2;
      const top = height * Math.pow(1 - r / radius, 1.1);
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

  // ── Characters: a shared body, then each one's hat, face and props ──
  function limb(len: number, r: number, material: THREE.Material) {
    const pivot = new THREE.Group();
    pivot.add(at(mesh(new THREE.CapsuleGeometry(r, len, 4, 8), material), 0, -len / 2, 0));
    return pivot;
  }
  /** A pickaxe: steel on wood in the base look; a skin of the shop changes its handle, its head and what decorates it. */
  function pickaxe(t: Theme = base) {
    const p = t.pickaxe;
    const g = new THREE.Group();
    g.name = "pickaxe";
    g.add(at(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 6), mat(p.handle)), 0, 0.35, 0));
    const head = p.head
      ? mat(p.head, { metalness: p.decor === "snow" ? 0.1 : 0.5, roughness: 0.35, ...(p.glow ? { emissive: p.glow, emissiveIntensity: p.decor === "lava" ? 1.4 : 0.5 } : {}) })
      : steel();
    g.add(at(mesh(new THREE.TorusGeometry(0.22, 0.04, 6, 12, Math.PI * 0.9), head), 0, 0.62, 0));
    if (p.decor === "lava") {
      // Embers along the head, and a hot band on the handle.
      for (const a of [0.5, 1.4, 2.3]) g.add(at(mesh(new THREE.OctahedronGeometry(0.035, 0), mat("#ffd08a", { emissive: "#ff7a00", emissiveIntensity: 2 })), Math.cos(a) * 0.22, 0.62 + Math.sin(a) * 0.22, 0));
      g.add(at(mesh(new THREE.TorusGeometry(0.035, 0.012, 6, 10), mat("#ff8a2a", { emissive: "#ff5a00", emissiveIntensity: 1.2 })), 0, 0.5, 0));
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
  function body({ skin, tunic, legs = "#6d4426", beard = true, beardColor = "#f4efe6" }: { skin: string; tunic: string; legs?: string; beard?: boolean; beardColor?: string }) {
    const g = new THREE.Group() as Character;
    const skinM = mat(skin, { roughness: 0.6 }), tunicM = mat(tunic, { roughness: 0.7 });
    const torso = at(mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.5, 10), tunicM), 0, 0.47, 0);
    g.add(torso);
    g.add(at(mesh(new THREE.CylinderGeometry(0.235, 0.25, 0.07, 10), mat("#7a4a28")), 0, 0.4, 0));
    g.add(at(mesh(new THREE.BoxGeometry(0.09, 0.08, 0.04), gold()), 0, 0.4, 0.25));
    for (const x of [-0.1, 0.1]) {
      g.add(at(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.24, 8), mat(legs)), x, 0.14, 0));
      const boot = at(mesh(new THREE.SphereGeometry(0.09, 10, 8), mat("#4a2e17")), x, 0.04, 0.03);
      boot.scale.set(1, 0.6, 1.4);
      g.add(boot);
    }
    g.add(at(mesh(new THREE.SphereGeometry(0.21, 18, 14), skinM), 0, 0.88, 0));
    if (beard) {
      const b = at(mesh(new THREE.ConeGeometry(0.2, 0.42, 12), mat(beardColor, { roughness: 0.9 })), 0, 0.68, 0.09);
      b.rotation.x = Math.PI;
      g.add(b);
      g.add(at(mesh(new THREE.SphereGeometry(0.065, 10, 8), mat("#e8a07a", { roughness: 0.6 })), 0, 0.85, 0.21));
    }
    const armL = limb(0.26, 0.06, tunicM), armR = limb(0.26, 0.06, tunicM);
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
  const eyes = (g: THREE.Group, color = "#231a2e", glow = false) => {
    for (const s of [-1, 1]) {
      g.add(at(mesh(new THREE.SphereGeometry(0.035, 8, 6), glow ? mat(color, { emissive: color, emissiveIntensity: 1.4 }) : mat(color)), s * 0.075, 0.92, 0.19));
    }
  };
  const goggles = (g: THREE.Group, y = 1.0, z = 0.18) => {
    for (const s of [-1, 1]) {
      g.add(at(mesh(new THREE.TorusGeometry(0.06, 0.02, 6, 12), gold()), s * 0.085, y, z));
      g.add(at(mesh(new THREE.SphereGeometry(0.05, 10, 8), mat("#8fe3ff", { emissive: "#2aa7d6", emissiveIntensity: 0.6, roughness: 0.1 })), s * 0.085, y, z));
    }
  };
  const ears = (g: THREE.Group, skinM: THREE.Material, y = 0.9, size = 0.07) => {
    for (const s of [-1, 1]) {
      const ear = at(mesh(new THREE.ConeGeometry(size, size * 4.5, 6), skinM), s * 0.27, y, 0);
      ear.rotation.z = s * Math.PI * 0.42;
      g.add(ear);
    }
  };
  const halfSphere = (r: number, color: THREE.Material, cut = Math.PI / 2) => mesh(new THREE.SphereGeometry(r, 16, 10, 0, Math.PI * 2, 0, cut), color);

  /** Lava cracks, a cap of snow or tufts of moss on a creature of the cave folk, around a point of its body. */
  function folkDecor(g: THREE.Object3D, t: Theme, spots: Array<[number, number, number]>, size: number) {
    const f = t.folk;
    for (const [x, y, z] of spots) {
      if (f.decor === "lava") {
        const crack = at(mesh(new THREE.BoxGeometry(size * 1.6, size * 0.18, size * 0.18), mat("#ff8a2a", { emissive: "#ff4a00", emissiveIntensity: 1.8 }), { cast: false }), x, y, z);
        crack.rotation.set(rand(), rand() * Math.PI, rand());
        g.add(crack);
      } else if (f.decor === "snow") {
        const cap = at(mesh(new THREE.SphereGeometry(size, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat("#ffffff", { roughness: 1 })), x, y, z);
        cap.scale.y = 0.45;
        g.add(cap);
      } else {
        const tuft = at(mesh(roughen(new THREE.DodecahedronGeometry(size, 0), size * 0.25), mat(f.tufts, { roughness: 0.95 })), x, y, z);
        tuft.scale.y = 0.55;
        g.add(tuft);
      }
    }
  }
  const eyesAt = (g: THREE.Object3D, x: number, y: number, z: number, r = 0.045, color = "#231a2e", glow = false) => {
    for (const s of [-1, 1]) g.add(at(mesh(new THREE.SphereGeometry(r, 8, 6), glow ? mat(color, { emissive: color, emissiveIntensity: 1.6 }) : mat(color)), s * x, y, z));
  };

  const BUILD: Record<CharacterKind, (t: Theme) => Character> = {
    // The Crystal Growers (economy): a boulder on stubby feet, crystals growing from its back.
    grower(t) {
      const f = t.folk;
      const g = new THREE.Group() as Character;
      const rockM = mat(f.rock, f.glow ? { emissive: f.glow, emissiveIntensity: 0.05, roughness: 0.9 } : { roughness: 0.95 });
      const gemM = mat(f.gem.color, { emissive: f.gem.emissive, emissiveIntensity: 1.1, roughness: 0.2, metalness: 0.1 });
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
      if (f.decor !== "none") folkDecor(torso, t, [[0.25, -0.1, 0.25], [-0.28, 0.05, 0.2], [0.05, -0.25, 0.3], [-0.15, 0.2, 0.3], [0.3, 0.12, 0.12]], 0.08);
      torso.position.y = 0.55;
      g.add(torso);
      for (const x of [-0.18, 0.18]) {
        const foot = at(mesh(roughen(new THREE.DodecahedronGeometry(0.11, 0), 0.02), rockM), x, 0.09, 0.08);
        foot.scale.y = 0.7;
        g.add(foot);
      }
      const armL = limb(0.2, 0.07, rockM), armR = limb(0.2, 0.07, rockM);
      armL.position.set(-0.4, 0.62, 0.05);
      armL.rotation.z = -0.35;
      armR.position.set(0.4, 0.62, 0.05);
      inHand(armR, pickaxe(), -0.3).rotation.x = Math.PI / 2;
      g.add(armL, armR);
      g.userData = { torso, armL, armR, folk: true };
      return g;
    },
    // The Gem Slimes (attack): a wobbly jelly with the gems and coins it swallowed inside.
    slime(t) {
      const f = t.folk;
      const g = new THREE.Group() as Character;
      const jelly = new THREE.MeshStandardMaterial({ color: f.slime.color, emissive: f.slime.emissive, emissiveIntensity: 0.35, roughness: 0.25, metalness: 0, transparent: true, opacity: 0.82 });
      const torso = new THREE.Group();
      const blob = at(mesh(new THREE.SphereGeometry(0.42, 22, 16), jelly), 0, 0.46, 0);
      blob.scale.set(1, 1.12, 0.9);
      const drip = at(mesh(new THREE.ConeGeometry(0.15, 0.34, 14), jelly), 0.04, 1.0, -0.02);
      drip.rotation.z = -0.2;
      const puddle = at(mesh(new THREE.CylinderGeometry(0.44, 0.5, 0.1, 22), jelly), 0, 0.05, 0);
      torso.add(blob, drip, puddle);
      torso.add(at(mesh(new THREE.OctahedronGeometry(0.08, 0), mat("#ff7ad9", { emissive: "#c0287a", emissiveIntensity: 0.8 })), 0.12, 0.42, 0.02));
      torso.add(at(mesh(new THREE.OctahedronGeometry(0.06, 0), crystalOf(t)), -0.06, 0.62, -0.05));
      const coin = at(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.025, 12), gold()), -0.14, 0.3, 0.06);
      coin.rotation.set(1.2, 0.3, 0);
      torso.add(coin);
      eyesAt(torso, 0.11, 0.64, 0.34, 0.05);
      if (f.decor === "lava") for (const [x, y] of [[0.1, 0.25], [-0.15, 0.55]] as const) torso.add(at(mesh(new THREE.OctahedronGeometry(0.04, 0), mat("#ffd08a", { emissive: "#ff7a00", emissiveIntensity: 2 })), x, y, 0.1));
      else if (f.decor !== "none") folkDecor(torso, t, [[0, 0.93, 0]], 0.11);
      g.add(torso);
      const armL = limb(0.2, 0.065, jelly), armR = limb(0.22, 0.07, jelly);
      armL.position.set(-0.38, 0.6, 0.05);
      armL.rotation.z = -0.4;
      armR.position.set(0.38, 0.62, 0.05);
      inHand(armR, pickaxe(), -0.3).rotation.x = Math.PI / 2;
      g.add(armL, armR);
      g.userData = { torso, armL, armR, folk: true, squish: torso };
      return g;
    },
    // The Rock Golems (defense): stacked stone, a strongbox in the chest, a crystal lamp on the head.
    golem(t) {
      const f = t.folk;
      const g = new THREE.Group() as Character;
      const stoneM = mat(f.golem, f.glow ? { emissive: f.glow, emissiveIntensity: 0.05, roughness: 0.85 } : { roughness: 0.9 });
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
      folkDecor(torso, t, [[0.3, 0.9, 0], [-0.3, 0.9, 0], [0.18, 1.13, -0.05]], 0.09);
      g.add(torso);
      for (const x of [-0.15, 0.15]) g.add(at(mesh(roughen(new THREE.BoxGeometry(0.16, 0.24, 0.18), 0.02), stoneM), x, 0.12, 0));
      const armL = limb(0.3, 0.09, stoneM), armR = limb(0.3, 0.09, stoneM);
      armL.position.set(-0.42, 0.8, 0);
      armL.rotation.z = -0.2;
      armR.position.set(0.42, 0.8, 0);
      inHand(armR, pickaxe(), -0.42).rotation.x = Math.PI / 2;
      g.add(armL, armR);
      g.userData = { torso, armL, armR, folk: true };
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
      for (const [x, y, z, c, r] of spots) {
        const one = new THREE.Group();
        one.add(mesh(new THREE.SphereGeometry(r, 14, 10), mat(c, { emissive: c, emissiveIntensity: 2.2, roughness: 0.3 }), { cast: false }));
        one.add(mesh(new THREE.SphereGeometry(r * 1.7, 14, 10), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.22, depthWrite: false }), { cast: false }));
        for (let k = 0; k < 3; k++) {
          const spark = mesh(new THREE.BoxGeometry(r * 1.6, 0.012, 0.012), new THREE.MeshBasicMaterial({ color: "#ffffff" }), { cast: false });
          spark.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
          spark.position.set((rand() - 0.5) * r, (rand() - 0.5) * r, (rand() - 0.5) * r);
          one.add(spark);
        }
        one.position.set(x, y, z);
        g.add(one);
      }
      g.add(at(new THREE.PointLight(c1, 2, 3, 1.8), 0, 0.9, 0.2));
      g.userData = { flying: true, folk: true };
      return g;
    },
    foreman() {
      const { g, armR } = body({ skin: "#f2c6a0", tunic: "#f08a24" });
      const stripe = at(mesh(new THREE.TorusGeometry(0.245, 0.025, 6, 20), mat("#fff3b0", { emissive: "#fff3b0", emissiveIntensity: 0.5 })), 0, 0.55, 0);
      stripe.rotation.x = Math.PI / 2;
      g.add(stripe);
      g.add(at(halfSphere(0.25, mat("#f2c14e", { roughness: 0.4 })), 0, 1.0, 0));
      g.add(at(mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 16), mat("#e0a83a", { roughness: 0.4 })), 0, 1.0, 0.03));
      const lamp = at(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 10), mat("#fff3b0", { emissive: "#ffe9a0", emissiveIntensity: 0.9 })), 0, 1.13, 0.22);
      lamp.rotation.x = Math.PI / 2;
      g.add(lamp);
      eyes(g);
      inHand(armR, mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 10), mat("#8fc6ff", { roughness: 0.6 })), -0.36).rotation.z = Math.PI / 2;
      armR.rotation.x = -2.6;
      return g as Character;
    },
    engineer() {
      const { g, armR } = body({ skin: "#f2c6a0", tunic: "#4aa3df", beard: false });
      g.add(at(halfSphere(0.225, mat("#7a4a28")), 0, 0.92, -0.02));
      g.add(at(mesh(new THREE.SphereGeometry(0.1, 10, 8), mat("#7a4a28")), 0, 1.08, -0.16));
      goggles(g, 1.06, 0.15);
      eyes(g);
      g.add(at(mesh(new THREE.TorusGeometry(0.06, 0.025, 6, 8), gold()), 0.12, 0.6, 0.24));
      const wrench = inHand(armR, new THREE.Group(), -0.36);
      wrench.add(at(mesh(new THREE.BoxGeometry(0.06, 0.5, 0.04), steel()), 0, 0.2, 0));
      wrench.add(at(mesh(new THREE.TorusGeometry(0.08, 0.035, 6, 10, Math.PI * 1.5), steel()), 0, 0.5, 0));
      armR.rotation.x = -1.2;
      return g as Character;
    },
    ratTamer() {
      const { g, skinM, armR } = body({ skin: "#7cc47a", tunic: "#5a4a3a", legs: "#2f2540", beard: false });
      ears(g, skinM, 0.92, 0.06);
      g.add(at(mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 16), mat("#231a2e")), 0, 1.06, 0));
      const top = at(mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.36, 12), mat("#231a2e")), 0, 1.25, 0);
      top.rotation.z = -0.15;
      g.add(top, at(mesh(new THREE.CylinderGeometry(0.195, 0.195, 0.06, 12), mat("#e05a4f")), -0.02, 1.12, 0));
      eyes(g, "#ffd86b", true);
      const pipe = at(mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.36, 8), mat("#c98a4f")), 0.1, 0.8, 0.3);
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
      g.add(at(halfSphere(0.235, mat("#e05a4f"), Math.PI / 2.2), 0, 0.92, 0));
      const mask = at(mesh(new THREE.TorusGeometry(0.205, 0.04, 6, 20), mat("#231a2e")), 0, 0.93, 0);
      mask.rotation.x = Math.PI / 2;
      g.add(mask);
      eyes(g, "#ffffff");
      const sack = at(mesh(new THREE.SphereGeometry(0.24, 12, 10), mat("#a8794a")), 0, 0.62, -0.3);
      sack.scale.set(1, 1.1, 0.9);
      g.add(sack, at(mesh(new THREE.OctahedronGeometry(0.08, 0), crystalMat), 0.05, 0.86, -0.3));
      armR.rotation.x = -0.6;
      return g as Character;
    },
    sentinel() {
      const { g, armL, armR } = body({ skin: "#f2c6a0", tunic: "#6f7f92" });
      g.add(at(halfSphere(0.25, steel()), 0, 0.98, 0));
      g.add(at(mesh(new THREE.BoxGeometry(0.06, 0.18, 0.36), mat("#e05a4f")), 0, 1.3, -0.03));
      eyes(g);
      const shield = new THREE.Group();
      shield.add(mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 20), mat("#6f7f92", { metalness: 0.7, roughness: 0.35 })));
      const arrow = at(mesh(new THREE.TorusGeometry(0.17, 0.035, 6, 16, Math.PI * 1.4), gold()), 0, 0.04, 0);
      arrow.rotation.x = Math.PI / 2;
      shield.add(arrow);
      shield.rotation.x = Math.PI / 2;
      shield.position.set(-0.06, -0.2, 0.2);
      armL.add(shield);
      armL.rotation.set(-0.9, 0, -0.1);
      const spear = inHand(armR, new THREE.Group(), -0.36);
      spear.add(at(mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.3, 6), mat("#8a5a35")), 0, 0.3, 0));
      spear.add(at(mesh(new THREE.ConeGeometry(0.06, 0.22, 6), steel()), 0, 1.05, 0));
      armR.rotation.x = -0.4;
      return g as Character;
    },
    ferretBreeder() {
      const { g, armL, armR } = body({ skin: "#f2c6a0", tunic: "#c98a4f" });
      g.add(at(mesh(new THREE.BoxGeometry(0.3, 0.34, 0.05), mat("#e6dccb")), 0, 0.45, 0.25));
      g.add(at(mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 16), mat("#2f7a4a")), 0, 1.03, 0));
      g.add(at(mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.22, 12), mat("#3bb37f")), 0, 1.15, 0));
      const feather = at(mesh(new THREE.SphereGeometry(0.08, 8, 6), mat("#ffffff")), 0.18, 1.25, -0.05);
      feather.scale.set(0.4, 1.8, 0.4);
      feather.rotation.z = -0.5;
      g.add(feather);
      eyes(g);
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

  // ── Skins: what a theme adds on the same shapes ──
  const glowOf = (t: Theme): THREE.MeshStandardMaterialParameters => (t.dress.glow ? { emissive: t.dress.glow, emissiveIntensity: 0.6 } : {});
  const metalOf = (t: Theme) =>
    mat(t.buildings.metal, t.buildings.glow ? { emissive: t.buildings.glow, emissiveIntensity: 0.9, roughness: 0.5 } : { metalness: 0.6, roughness: 0.4 });
  /** Cracks of lava, snow or moss on the ground of an island. */
  function islandDecor(g: THREE.Group, radius: number, decor: Decor) {
    if (decor === "none") return;
    const n = decor === "lava" ? 7 : 9;
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, r = radius * (0.35 + rand() * 0.55);
      let m: THREE.Mesh;
      if (decor === "lava") {
        m = mesh(new THREE.BoxGeometry(0.5 + rand() * 0.5, 0.02, 0.05), mat("#ff7a1a", { emissive: "#ff4a00", emissiveIntensity: 1.6 }), { cast: false });
        m.rotation.y = rand() * Math.PI;
      } else if (decor === "snow") {
        m = mesh(new THREE.SphereGeometry(0.22 + rand() * 0.2, 10, 6), mat("#ffffff", { roughness: 1 }), { cast: false });
        m.scale.y = 0.18;
      } else {
        m = mesh(roughen(new THREE.DodecahedronGeometry(0.12 + rand() * 0.08, 0), 0.03), mat(rand() < 0.5 ? "#3bb37f" : "#5fcf7f", { roughness: 0.9 }));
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
      for (const [x, z] of [[-width, width * 0.4], [width * 0.8, -width * 0.5]] as const) {
        g.add(at(mesh(new THREE.DodecahedronGeometry(0.05, 0), mat("#ff8a2a", { emissive: "#ff4a00", emissiveIntensity: 2 }), { cast: false }), x, 0.05, z));
      }
    } else if (decor === "snow") {
      const cap = at(mesh(new THREE.SphereGeometry(width * 0.55, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat("#ffffff", { roughness: 1 })), 0, top - 0.02, 0);
      cap.scale.y = 0.45;
      g.add(cap);
      for (const x of [-width * 0.4, 0, width * 0.35]) {
        const ice = at(mesh(new THREE.ConeGeometry(0.025, 0.12, 5), mat("#dff6ff", { roughness: 0.2, metalness: 0.1 })), x, top - 0.1, width * 0.3);
        ice.rotation.x = Math.PI;
        g.add(ice);
      }
    } else if (decor === "moss") {
      for (const [x, y, z] of [[-width * 0.3, top, 0], [width * 0.25, top - 0.04, width * 0.2], [width * 0.7, 0.06, width * 0.5]] as const) {
        g.add(at(mesh(roughen(new THREE.DodecahedronGeometry(0.07, 0), 0.02), mat("#3bb37f", { roughness: 0.9 })), x, y, z));
      }
    }
  }
  /** What a theme puts on a miner or a hero, on top of their own clothes: they keep their hat and their colours. */
  function dress(c: Character, t: Theme) {
    if (t.dress.shoulders === "none" && !t.dress.collar) return;
    if (c.userData.flying) {
      for (let i = 0; i < 3; i++) c.add(at(mesh(new THREE.SphereGeometry(0.05, 8, 6), mat(t.dress.collar ?? "#ffffff", { emissive: t.dress.glow ?? t.dress.collar ?? "#ffffff", emissiveIntensity: 1 })), Math.cos(i * 2.1) * 0.4, 0.75 + i * 0.15, Math.sin(i * 2.1) * 0.3));
      return;
    }
    if (t.dress.collar) {
      const collar = at(mesh(new THREE.TorusGeometry(0.2, 0.055, 8, 18), mat(t.dress.collar, { roughness: 0.9, ...glowOf(t) })), 0, 0.7, 0);
      collar.rotation.x = Math.PI / 2;
      c.add(collar);
    }
    for (const s of [-1, 1]) {
      if (t.dress.shoulders === "spikes") {
        const spike = at(mesh(new THREE.ConeGeometry(0.05, 0.18, 6), mat("#2b1f26", { emissive: "#ff5a00", emissiveIntensity: 0.25 })), s * 0.25, 0.8, 0);
        spike.rotation.z = -s * 0.5;
        c.add(spike);
      } else if (t.dress.shoulders === "crystals") {
        c.add(at(mesh(new THREE.OctahedronGeometry(0.075, 0), crystalOf(t)), s * 0.26, 0.78, 0));
      } else if (t.dress.shoulders === "leaves") {
        const leaf = at(mesh(new THREE.SphereGeometry(0.08, 8, 6), mat("#3bb37f")), s * 0.25, 0.76, 0);
        leaf.scale.set(1.5, 0.35, 1);
        c.add(leaf);
      }
    }
  }
  const bursts = new Map<Theme, { geo: THREE.BufferGeometry; mat: THREE.Material }>();
  /** What flies from the crystal at a tap: gems, embers, snowflakes or leaves. */
  function burst(t: Theme = base) {
    let b = bursts.get(t);
    if (!b) {
      const k = t.burst;
      if (k.shape === "ember") b = { geo: new THREE.DodecahedronGeometry(0.06, 0), mat: mat(k.color, { emissive: k.emissive, emissiveIntensity: 2 }) };
      else if (k.shape === "flake") b = { geo: new THREE.CircleGeometry(0.09, 6), mat: mat(k.color, { emissive: k.emissive, emissiveIntensity: 0.8, side: THREE.DoubleSide }) };
      else if (k.shape === "leaf") b = { geo: new THREE.SphereGeometry(0.07, 6, 4).scale(1, 0.3, 1.6), mat: mat(k.color, { emissive: k.emissive, emissiveIntensity: 0.5 }) };
      else b = { geo: new THREE.OctahedronGeometry(0.08, 0), mat: crystalOf(t) };
      bursts.set(t, b);
    }
    return b;
  }

  // ── Buildings and props ──
  function prospector(t: Theme = base) {
    const g = new THREE.Group();
    const rock = at(mesh(roughen(new THREE.DodecahedronGeometry(0.3, 0), 0.05), mat(t.buildings.rock), { receive: true }), 0, 0.16, 0);
    rock.scale.set(1.2, 0.7, 1);
    const tool = at(pickaxe(), -0.1, 0.18, 0);
    tool.rotation.z = 0.6;
    tool.scale.setScalar(0.8);
    g.add(rock, at(mesh(new THREE.OctahedronGeometry(0.1, 0), crystalOf(t)), 0.12, 0.3, 0.12), tool);
    buildingDecor(g, t, 0.34, 0.3);
    return g;
  }
  function mineShaft(t: Theme = base) {
    const g = new THREE.Group();
    const wood = mat(t.buildings.wood);
    const legs: Array<[number, number, number, number]> = [[-0.35, -0.25, -0.18, 0.12], [0.35, -0.25, 0.18, 0.12], [-0.35, 0.25, -0.18, -0.12], [0.35, 0.25, 0.18, -0.12]];
    for (const [x, z, rz, rx] of legs) {
      const leg = at(mesh(new THREE.BoxGeometry(0.09, 1.2, 0.09), wood), x, 0.6, z);
      leg.rotation.set(rx, 0, rz);
      g.add(leg);
    }
    g.add(at(mesh(new THREE.BoxGeometry(0.6, 0.09, 0.09), wood), 0, 1.18, 0));
    g.add(at(mesh(new THREE.TorusGeometry(0.2, 0.045, 8, 18), metalOf(t)), 0, 1.3, 0));
    g.add(at(mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.04, 16), mat("#0d0814"), { cast: false }), 0, 0.02, 0));
    g.add(at(mesh(new THREE.BoxGeometry(0.34, 0.2, 0.24), mat(t === base ? "#6d5a85" : t.buildings.plank, { metalness: 0.3 })), 0.55, 0.13, 0.25));
    g.add(at(mesh(new THREE.OctahedronGeometry(0.1, 0), crystalOf(t)), 0.55, 0.28, 0.25));
    buildingDecor(g, t, 1.36, 0.45);
    return g;
  }
  function crystalForge(t: Theme = base) {
    const g = new THREE.Group();
    const stone = mat(t.buildings.stone);
    g.add(at(mesh(roughen(new THREE.CylinderGeometry(0.42, 0.5, 0.7, 8), 0.03), stone, { receive: true }), 0, 0.35, 0));
    g.add(at(mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.5, 8), t === base ? mat("#3a3346") : metalOf(t)), 0.18, 0.9, -0.1));
    const mouth = at(mesh(new THREE.CircleGeometry(0.17, 12), new THREE.MeshBasicMaterial({ color: t === base ? "#c08cff" : t.crystal.light }), { cast: false }), 0, 0.32, 0.47);
    g.add(mouth);
    const core = prism(0.35, 0.12, crystalOf(t));
    core.position.set(0, 0.7, 0);
    g.add(core, at(new THREE.PointLight(t.crystal.light, 2.5, 3, 1.8), 0, 0.5, 0.6));
    buildingDecor(g, t, 1.16, 0.4);
    return g;
  }
  function strongbox(t: Theme = base) {
    const g = new THREE.Group();
    g.add(at(mesh(new THREE.BoxGeometry(0.56, 0.32, 0.38), mat(t.buildings.plank), { receive: true }), 0, 0.16, 0));
    const lid = at(mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.56, 12, 1, false, 0, Math.PI), mat(t === base ? "#c98a4f" : t.buildings.wood)), 0, 0.32, 0);
    lid.rotation.z = Math.PI / 2;
    g.add(lid);
    const bands = t === base ? mat("#6f7f92", { metalness: 0.8, roughness: 0.35 }) : metalOf(t);
    for (const x of [-0.17, 0.17]) g.add(at(mesh(new THREE.BoxGeometry(0.06, 0.34, 0.4), bands), x, 0.17, 0));
    g.add(at(mesh(new THREE.BoxGeometry(0.1, 0.12, 0.04), gold()), 0, 0.2, 0.2));
    buildingDecor(g, t, 0.52, 0.3);
    return g;
  }
  function torch(): Torch {
    const g = new THREE.Group() as Torch;
    g.add(at(mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.8, 6), mat("#5c4129")), 0, 0.4, 0));
    g.add(at(mesh(new THREE.CylinderGeometry(0.09, 0.06, 0.1, 8), mat("#3a3346", { metalness: 0.6 })), 0, 0.82, 0));
    const flame = at(mesh(new THREE.ConeGeometry(0.08, 0.26, 8), new THREE.MeshBasicMaterial({ color: "#ffb347" }), { cast: false }), 0, 0.98, 0);
    const light = at(new THREE.PointLight("#ffa040", 3.2, 5, 1.8), 0, 1.05, 0);
    g.add(flame, light);
    g.userData = { flame, light, seed: rand() * 10 };
    return g;
  }
  function crown() {
    const g = new THREE.Group();
    const m = mat("#ffc94a", { metalness: 0.95, roughness: 0.22, emissive: "#8a5a00", emissiveIntensity: 0.6, side: THREE.DoubleSide });
    g.add(mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 14, 1, true), m));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      g.add(at(mesh(new THREE.ConeGeometry(0.06, 0.18, 6), m), Math.cos(a) * 0.19, 0.14, Math.sin(a) * 0.19));
    }
    g.add(at(mesh(new THREE.OctahedronGeometry(0.06, 0), mat("#e05a4f", { emissive: "#c02a1a", emissiveIntensity: 1 })), 0, 0.02, 0.2));
    return g;
  }
  /** The stone base a hero stands on, with the ring of its power. */
  function pedestal(): Pedestal {
    const g = new THREE.Group() as Pedestal;
    g.add(at(mesh(roughen(new THREE.CylinderGeometry(0.46, 0.52, 0.14, 14), 0.02), mat("#3a2d57"), { receive: true }), 0, 0.07, 0));
    const track = at(mesh(new THREE.RingGeometry(0.5, 0.62, 48), new THREE.MeshBasicMaterial({ color: "#2a1f3d", side: THREE.DoubleSide }), { cast: false }), 0, 0.15, 0);
    track.rotation.x = -Math.PI / 2;
    const ringMat = new THREE.MeshBasicMaterial({ color: "#5be0a0", side: THREE.DoubleSide });
    const ring = at(mesh(new THREE.RingGeometry(0.5, 0.62, 48), ringMat, { cast: false }), 0, 0.155, 0);
    ring.rotation.x = -Math.PI / 2;
    g.add(track, ring, hitArea(0.62, 1.9));
    g.userData = { ring, ringMat, steps: -1, state: "" };
    return g;
  }
  function rat(th: Theme = base) {
    const g = new THREE.Group();
    const grey = mat("#8a8698", { roughness: 0.7 });
    const b = at(mesh(new THREE.CapsuleGeometry(0.11, 0.18, 4, 8), grey), 0, 0.12, 0);
    b.rotation.x = Math.PI / 2;
    const h = at(mesh(new THREE.ConeGeometry(0.09, 0.18, 8), grey), 0, 0.13, 0.25);
    h.rotation.x = Math.PI / 2;
    const t = at(mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.34, 5), mat("#e8a0b0")), 0, 0.16, -0.28);
    t.rotation.x = Math.PI / 2.4;
    g.add(b, h, t);
    if (th.rats === "helmet") g.add(at(halfSphere(0.085, mat("#2b1f26", { emissive: "#ff5a00", emissiveIntensity: 0.15 })), 0, 0.17, 0.2));
    if (th.rats === "scarf") g.add(at(mesh(new THREE.TorusGeometry(0.09, 0.028, 6, 14), mat("#e05a4f")), 0, 0.13, 0.15));
    if (th.rats === "leaf") {
      const leaf = at(mesh(new THREE.SphereGeometry(0.07, 8, 6), mat("#3bb37f")), 0, 0.24, -0.02);
      leaf.scale.set(1, 0.3, 1.7);
      g.add(leaf);
    }
    return g;
  }
  function raidSack(t: Theme = base) {
    const g = new THREE.Group();
    const s = at(mesh(new THREE.SphereGeometry(0.18, 10, 8), mat("#a8794a")), 0, 0.2, 0);
    s.scale.set(1, 1.15, 1);
    const tie = at(mesh(new THREE.TorusGeometry(0.07, 0.025, 6, 10), t.dress.collar ? mat(t.dress.collar, glowOf(t)) : mat("#5c4129")), 0, 0.38, 0);
    tie.rotation.x = Math.PI / 2;
    g.add(s, tie);
    return g;
  }
  /** A boulder rolling over the bridge: a cave-in on its way. */
  function boulder() {
    const g = new THREE.Group();
    g.add(at(mesh(roughen(new THREE.DodecahedronGeometry(0.2, 1), 0.04), mat("#6d6478", { roughness: 0.95 })), 0, 0.2, 0));
    return g;
  }
  /** The tunnel troll: a big grey-green brute with a club. */
  function troll() {
    const g = new THREE.Group();
    const hide = mat("#8fae86", { roughness: 0.85 });
    const dark = mat("#6f8f6a", { roughness: 0.9 });
    const body = at(mesh(new THREE.CapsuleGeometry(0.42, 0.5, 6, 12), hide), 0, 0.78, 0);
    const belly = at(mesh(new THREE.SphereGeometry(0.36, 12, 10), dark), 0, 0.62, 0.16);
    const head = at(mesh(new THREE.SphereGeometry(0.3, 14, 12), hide), 0, 1.46, 0.05);
    const brow = at(mesh(new THREE.BoxGeometry(0.42, 0.08, 0.16), dark), 0, 1.56, 0.24);
    const eyes = [-0.1, 0.1].map((x) => at(mesh(new THREE.SphereGeometry(0.04, 8, 6), mat("#f2c14e", { emissive: "#a07a10", emissiveIntensity: 0.8 })), x, 1.48, 0.3));
    const tusks = [-0.08, 0.08].map((x) => at(mesh(new THREE.ConeGeometry(0.025, 0.12, 6), mat("#fffaf2")), x, 1.32, 0.3));
    const armL = at(mesh(new THREE.CapsuleGeometry(0.1, 0.45, 4, 8), hide), -0.5, 0.95, 0);
    armL.rotation.z = 0.5;
    const armR = at(mesh(new THREE.CapsuleGeometry(0.1, 0.45, 4, 8), hide), 0.5, 1.0, 0.05);
    armR.rotation.z = -0.9;
    const club = at(mesh(new THREE.CylinderGeometry(0.06, 0.14, 0.9, 8), mat("#8a5a35", { roughness: 0.9 })), 0.78, 1.38, 0.05);
    club.rotation.z = -0.6;
    const legs = [-0.2, 0.2].map((x) => at(mesh(new THREE.CapsuleGeometry(0.13, 0.25, 4, 8), dark), x, 0.22, 0));
    g.add(body, belly, head, brow, ...eyes, ...tusks, armL, armR, club, ...legs, hitArea(0.7, 2));
    return g;
  }
  /** Fallen rocks over a building a cave-in disabled. */
  function rubble() {
    const g = new THREE.Group();
    const stone = mat("#5a5266", { roughness: 0.95 });
    const rocks: Array<[number, number, number, number]> = [[0, 0.35, 0, 0.32], [0.3, 0.2, 0.2, 0.22], [-0.28, 0.18, 0.15, 0.2], [0.05, 0.15, -0.3, 0.18]];
    for (const [x, y, z, r] of rocks) g.add(at(mesh(roughen(new THREE.DodecahedronGeometry(r, 0), 0.03), stone), x, y, z));
    return g;
  }
  /** A trap set in a mine, by setting: 0 a Jaw trap, 1 a puddle of glue, 2 a tangle of brambles. */
  function trap(setting: number) {
    const g = new THREE.Group();
    if (setting === 1) {
      const goo = mat("#c9d64a", { roughness: 0.3, emissive: "#4a5a00", emissiveIntensity: 0.3 });
      const pool = at(mesh(new THREE.SphereGeometry(0.32, 16, 8), goo, { receive: true }), 0, 0.02, 0);
      pool.scale.set(1, 0.16, 0.78);
      const shine = at(mesh(new THREE.SphereGeometry(0.08, 10, 6), mat("#eef7a0", { roughness: 0.2 }), { cast: false }), -0.1, 0.065, -0.06);
      shine.scale.set(1.4, 0.2, 0.6);
      g.add(pool, shine);
      for (const [x, z, r] of [[0.28, 0.12, 0.07], [-0.26, 0.16, 0.06], [0.08, -0.25, 0.05]] as const) g.add(at(mesh(new THREE.SphereGeometry(r, 8, 6), goo), x, 0.03, z));
      for (const [x, z] of [[0.1, 0.08], [-0.05, 0.14]] as const) g.add(at(mesh(new THREE.SphereGeometry(0.035, 8, 6), mat("#f4ffb0", { roughness: 0.1 }), { cast: false }), x, 0.07, z));
    } else if (setting === 2) {
      const stem = mat("#6b8f3a", { roughness: 0.8 });
      const thorn = mat("#efe6cf");
      for (let i = 0; i < 3; i++) {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.34, 0.03, 0.02),
          new THREE.Vector3(-0.14, 0.26, -0.04),
          new THREE.Vector3(0.08, 0.1, 0.05),
          new THREE.Vector3(0.32, 0.22, -0.02),
        ]);
        const branch = new THREE.Group();
        branch.add(mesh(new THREE.TubeGeometry(curve, 16, 0.032, 6), stem));
        for (let k = 1; k < 8; k++) {
          const p = curve.getPointAt(k / 8);
          const spike = at(mesh(new THREE.ConeGeometry(0.016, 0.08, 5), thorn), p.x, p.y + 0.03, p.z);
          spike.rotation.z = (k % 2 ? 1 : -1) * 0.7;
          branch.add(spike);
        }
        const berry = curve.getPointAt(0.55);
        branch.add(at(mesh(new THREE.SphereGeometry(0.045, 8, 6), mat("#b8325a", { emissive: "#5a0a20", emissiveIntensity: 0.4 })), berry.x, berry.y + 0.05, berry.z));
        branch.rotation.y = (i * Math.PI) / 3;
        g.add(branch);
      }
    } else {
      const steel = mat("#9fb3c8", { metalness: 0.7, roughness: 0.35 });
      g.add(at(mesh(new THREE.CylinderGeometry(0.27, 0.29, 0.04, 16), mat("#6f7f92", { metalness: 0.6, roughness: 0.4 }), { receive: true }), 0, 0.02, 0));
      for (const side of [-1, 1]) {
        const jaw = new THREE.Group();
        jaw.add(mesh(new THREE.TorusGeometry(0.24, 0.03, 6, 18, Math.PI), steel));
        for (let k = 1; k < 7; k++) {
          const a = (k * Math.PI) / 7;
          const tooth = at(mesh(new THREE.ConeGeometry(0.025, 0.09, 5), steel), Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0);
          tooth.rotation.z = a + Math.PI / 2;
          jaw.add(tooth);
        }
        jaw.position.y = 0.04;
        jaw.rotation.x = side * 0.6;
        g.add(jaw);
      }
      g.add(at(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 12), mat("#f2c14e", { metalness: 0.6, roughness: 0.3 })), 0, 0.05, 0));
    }
    return g;
  }
  /** A Guard post: a small lookout on stilts, with a lantern and a spear that taps the intruders. */
  function guardPost(t: Theme = base) {
    const g = new THREE.Group();
    const wood = mat(t.buildings.wood), plank = mat(t.buildings.plank);
    for (const [x, z] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]] as const) g.add(at(mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.72, 6), wood), x, 0.36, z));
    g.add(at(mesh(new THREE.BoxGeometry(0.5, 0.06, 0.5), plank, { receive: true }), 0, 0.73, 0));
    for (const [x, z] of [[-0.21, -0.21], [0.21, -0.21], [-0.21, 0.21], [0.21, 0.21]] as const) g.add(at(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.36, 5), wood), x, 0.94, z));
    const roof = at(mesh(new THREE.ConeGeometry(0.4, 0.3, 4), mat("#3a6f9a", { roughness: 0.7 })), 0, 1.26, 0);
    roof.rotation.y = Math.PI / 4;
    g.add(roof);
    const lanternMat = new THREE.MeshBasicMaterial({ color: "#9fe0ff" });
    const light = at(new THREE.PointLight("#7fd3ff", 1.2, 2.4, 1.8), 0, 0.95, 0);
    g.add(at(mesh(new THREE.SphereGeometry(0.07, 10, 8), lanternMat, { cast: false }), 0, 0.98, 0), light);
    // The spear leans out of the lookout; it jabs when the post taps.
    const spear = new THREE.Group();
    spear.add(at(mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.8, 5), wood), 0, 0.4, 0));
    spear.add(at(mesh(new THREE.ConeGeometry(0.04, 0.14, 6), mat("#dfe8f2", { metalness: 0.8, roughness: 0.25 })), 0, 0.86, 0));
    spear.position.set(0.16, 0.76, 0.12);
    spear.rotation.x = 0.7;
    g.add(spear);
    buildingDecor(g, t, 1.4, 0.3);
    g.userData = { spear, lanternMat, light };
    return g;
  }
  function ferret(t: Theme = base) {
    const g = new THREE.Group();
    const fb = at(mesh(new THREE.CapsuleGeometry(0.09, 0.34, 4, 8), mat("#f4efe6")), 0, 0.12, 0);
    fb.rotation.x = Math.PI / 2;
    g.add(fb, at(mesh(new THREE.SphereGeometry(0.085, 10, 8), mat("#8a5a35")), 0, 0.14, 0.27));
    if (t.dress.collar) g.add(at(mesh(new THREE.TorusGeometry(0.09, 0.03, 6, 14), mat(t.dress.collar, glowOf(t))), 0, 0.14, 0.2));
    return g;
  }

  return {
    rand,
    mat,
    mesh,
    at,
    roughen,
    crystalMat,
    island,
    crystalCluster,
    hoard,
    /** A character in theme t; `pick`, the theme of the pickaxe in its hands (the miner's own skin). */
    character: (kind: CharacterKind, t: Theme = base, pick: Theme = base) => {
      const c = BUILD[kind](t);
      if (!c.userData.folk) dress(c, t);
      dressPickaxe(c, pick);
      return c;
    },
    crystalOf,
    burst,
    prospector,
    mineShaft,
    crystalForge,
    strongbox,
    torch,
    crown,
    pedestal,
    rat,
    raidSack,
    boulder,
    rubble,
    trap,
    guardPost,
    troll,
    ferret,
  };
}

export type Kit = ReturnType<typeof createKit>;
