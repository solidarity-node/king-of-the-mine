import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { THEMES, type Decor, type Theme } from "./themes.ts";

// The 3D models of the arena (ArenaView), built from simple shapes in the
// flat cartoon style of the game: flat shading, ink-dark outlines left to
// the light, gem colours. UI decoration only: nothing here knows a rule of
// the game. Option 1 of public/mockups/match-3d.html. A skin of the shop
// (themes.ts) changes colours, materials and accessories, never a shape;
// the Gem Slime and the heroes' outfits follow public/mockups/skins-3d.html
// (option B, "Jelly", for the slime).

/** The races' mascots, the cave folk, then the heroes. */
export type CharacterKind = "grower" | "slime" | "golem" | "wisps" | "foreman" | "engineer" | "ratTamer" | "pilferer" | "sentinel" | "ferretBreeder";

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

// ── The shape of the Gem Slime: a gumdrop of jelly that sways and breathes ──
type Profile = THREE.Vector2[];
/** A gumdrop of jelly turned on a lathe, with a lip where it pools on the ground; its profile is kept to place things on it. */
function gumdrop(h: number, w: number, flare: number): { geo: THREE.LatheGeometry; profile: Profile } {
  const ctrl: Array<[number, number]> = [[w, 0], [flare, 0.035], [w * 1.03, 0.1], [w, 0.24], [w * 0.93, 0.4], [w * 0.8, 0.57], [w * 0.6, 0.73], [w * 0.36, 0.86], [w * 0.13, 0.95], [0, 0.975]];
  const curve = new THREE.SplineCurve(ctrl.map(([r, y]) => new THREE.Vector2(r, y * h)));
  const profile = [new THREE.Vector2(0, 0), ...curve.getPoints(40)];
  return { geo: new THREE.LatheGeometry(profile, 48), profile };
}
/** The radius of the jelly at height y. */
function radiusAt(profile: Profile, y: number) {
  for (let i = 2; i < profile.length; i++) {
    const a = profile[i - 1]!, b = profile[i]!;
    if (b.y >= y) return a.x + ((b.x - a.x) * (y - a.y)) / Math.max(1e-6, b.y - a.y);
  }
  return 0;
}
/** A point on the jelly at height y, `angle` from the front, `out` above its surface. */
function surf(profile: Profile, y: number, angle: number, out = 0) {
  const r = radiusAt(profile, y) + out;
  return new THREE.Vector3(Math.sin(angle) * r, y, Math.cos(angle) * r);
}
/** Sways and breathes the jelly's vertices, and moves what sits on it (its riders) the same way. */
function wobbler(geo: THREE.BufferGeometry, amp: number) {
  const p = geo.attributes.position as THREE.BufferAttribute;
  const rest = Float32Array.from(p.array as Float32Array);
  const riders: Array<{ obj: THREE.Object3D; base: THREE.Vector3 }> = [];
  const move = (x: number, y: number, z: number, time: number, k: number, out: THREE.Vector3) => {
    const sway = Math.sin(time * 2.6 - y * 2.5) * amp * y * k;
    const breathe = 1 + Math.sin(time * 3.4 + y * 1.5) * amp * 0.5 * Math.min(1, y * 2) * k;
    out.set(x * breathe + sway, y * (2 - breathe), z * breathe);
  };
  const v = new THREE.Vector3();
  return {
    ride<T extends THREE.Object3D>(obj: T): T {
      riders.push({ obj, base: obj.position.clone() });
      return obj;
    },
    tick(time: number, k: number) {
      for (let i = 0; i < p.count; i++) {
        move(rest[3 * i]!, rest[3 * i + 1]!, rest[3 * i + 2]!, time, k, v);
        p.setXYZ(i, v.x, v.y, v.z);
      }
      p.needsUpdate = true;
      for (const r of riders) move(r.base.x, r.base.y, r.base.z, time, k, r.obj.position);
    },
  };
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

/** What a part of a hero is made of, for the dye of an outfit. */
type Role = "hat" | "legs" | "boot" | "belt" | "buckle" | "metal" | "wood" | "paper" | "cloth" | "beard" | "crest" | "trim";

/**
 * Where an outfit goes on each hero: its hat as a dome [centre y, radius] or
 * a crown [top y, radius], its brim and its sides [y, radius], how far the
 * hat leans, whether something in front (goggles, a mask, a visor) must stay
 * clear, whether its back is free for a cape, and whether it has a beard.
 */
interface Fit {
  dome?: [number, number];
  crown?: [number, number];
  brim: [number, number];
  side: [number, number];
  lean: number;
  front: boolean;
  back: boolean;
  beard: boolean;
}
const FITS: Record<HeroKind, Fit> = {
  foreman: { dome: [1.0, 0.25], brim: [1.0, 0.3], side: [1.1, 0.23], lean: 0, front: false, back: true, beard: true },
  engineer: { dome: [0.92, 0.225], brim: [0.97, 0.235], side: [1.02, 0.21], lean: 0, front: true, back: true, beard: false },
  ratTamer: { crown: [1.43, 0.17], brim: [1.06, 0.3], side: [1.28, 0.18], lean: 0.03, front: false, back: true, beard: false },
  pilferer: { dome: [0.92, 0.235], brim: [0.95, 0.235], side: [1.0, 0.22], lean: 0, front: true, back: false, beard: true },
  sentinel: { dome: [0.98, 0.25], brim: [0.98, 0.25], side: [1.07, 0.235], lean: 0, front: true, back: true, beard: true },
  ferretBreeder: { crown: [1.26, 0.17], brim: [1.03, 0.28], side: [1.15, 0.18], lean: 0, front: false, back: true, beard: true },
};

/** One of the specks of an outfit: its place, and where it started (angle, radius, phase, speed). */
interface Speck {
  o: THREE.Object3D;
  a: number;
  r: number;
  p: number;
  sp: number;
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
  const jellies = new Map<Theme, THREE.MeshPhysicalMaterial>();
  let plain = false;
  /** The Gem Slime's see-through jelly in theme t: the scene shows through it, bent, and lights the loot inside. */
  const jellyOf = (t: Theme) => {
    let m = jellies.get(t);
    if (!m) {
      const c = t.folk.slime.color;
      m = new THREE.MeshPhysicalMaterial({
        color: c,
        emissive: t.folk.slime.emissive,
        emissiveIntensity: 0.4,
        transmission: 1,
        thickness: 0.35,
        roughness: 0.08,
        ior: 1.25,
        attenuationColor: new THREE.Color(c),
        attenuationDistance: 2.2,
        clearcoat: 1,
        clearcoatRoughness: 0.03,
        sheen: 1,
        sheenColor: new THREE.Color(c).lerp(new THREE.Color("#ffffff"), 0.5),
        sheenRoughness: 0.3,
      });
      if (plain) makePlain(m);
      jellies.set(t, m);
    }
    return m;
  };
  const makePlain = (m: THREE.MeshPhysicalMaterial) => {
    m.transmission = 0;
    m.transparent = true;
    m.opacity = 0.82;
    m.needsUpdate = true;
  };
  /** Small phones: the jelly stops showing the scene through it (that draws the scene a second time) and turns simply translucent. */
  const plainJelly = () => {
    plain = true;
    for (const m of jellies.values()) makePlain(m);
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
  const glowing = (color: string, emissive: string, k = 2) => mat(color, { emissive, emissiveIntensity: k });
  /** A flat ring lying around the body at height y: a collar, a brim's seam. */
  const hoop = (r: number, tube: number, material: THREE.Material, y: number) => {
    const m = at(mesh(new THREE.TorusGeometry(r, tube, 8, 28), material), 0, y, 0);
    m.rotation.x = Math.PI / 2;
    return m;
  };
  /** A bent cone through points, thinning along its radii: horns, icicles. */
  function tube(points: Array<[number, number, number]>, radii: number[], material: THREE.Material) {
    const g = new THREE.Group(), up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < points.length - 1; i++) {
      const a = new THREE.Vector3(...points[i]!), b = new THREE.Vector3(...points[i + 1]!);
      const d = b.clone().sub(a), len = d.length();
      const m = mesh(new THREE.CylinderGeometry(radii[i + 1]!, radii[i]!, len, 10), material);
      m.position.copy(a).addScaledVector(d, 0.5);
      m.quaternion.setFromUnitVectors(up, d.normalize());
      g.add(m);
      if (i > 0) g.add(at(mesh(new THREE.SphereGeometry(radii[i]!, 10, 8), material), ...points[i]!));
    }
    return g;
  }
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.quadraticCurveTo(0.5, 0.45, 0, 1);
  leafShape.quadraticCurveTo(-0.5, 0.45, 0, 0);
  const leafGeo = new THREE.ShapeGeometry(leafShape, 6);
  /** A flat pointed leaf, its stem at the origin, pointing up. */
  const leaf = (color: string, len = 0.2, wid = 0.1) => {
    const m = mesh(leafGeo, mat(color, { roughness: 0.7, side: THREE.DoubleSide }));
    m.scale.set(wid * 2, len, 1);
    return m;
  };
  /** Moving specks around a character in one draw: embers, snowflakes, fireflies. `place` sets each one at time t. */
  function specks(n: number, geo: THREE.BufferGeometry, material: THREE.Material, place: (q: Speck, t: number) => void) {
    const swarm = new THREE.InstancedMesh(geo, material, n);
    swarm.frustumCulled = false;
    const list: Speck[] = Array.from({ length: n }, () => ({ o: new THREE.Object3D(), a: rand() * Math.PI * 2, r: 0.22 + rand() * 0.3, p: rand(), sp: 0.14 + rand() * 0.1 }));
    const tick = (t: number) => {
      list.forEach((q, i) => {
        place(q, t);
        q.o.updateMatrix();
        swarm.setMatrixAt(i, q.o.matrix);
      });
      swarm.instanceMatrix.needsUpdate = true;
    };
    tick(0);
    return { swarm, tick };
  }
  /**
   * Bakes the still parts under `root` into one mesh per kind of material,
   * their colours kept on the vertices, so a dressed hero costs a few draws
   * instead of dozens. Keeps root's own place.
   */
  function bake<T extends THREE.Object3D>(root: T): T {
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert();
    const sets = new Map<string, { material: THREE.MeshStandardMaterial; geos: THREE.BufferGeometry[] }>();
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) return;
      const m = o.material as THREE.MeshStandardMaterial;
      const key = [m.type, m.emissive.getHex(), m.emissiveIntensity, m.roughness, m.metalness, m.side, m.transparent, m.opacity, m.flatShading].join();
      const src = o.geometry as THREE.BufferGeometry;
      const geo = src.index ? src.toNonIndexed() : src.clone();
      for (const name of Object.keys(geo.attributes)) if (name !== "position" && name !== "normal" && name !== "uv") geo.deleteAttribute(name);
      geo.clearGroups();
      geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      const n = geo.attributes.position!.count, rgb = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) m.color.toArray(rgb, i * 3);
      geo.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
      let set = sets.get(key);
      if (!set) sets.set(key, (set = { material: m, geos: [] }));
      set.geos.push(geo);
    });
    const merged: THREE.Mesh[] = [];
    for (const { material, geos } of sets.values()) {
      const geo = mergeGeometries(geos, false);
      if (!geo) return root;
      const painted = material.clone();
      painted.color.set("#ffffff");
      painted.vertexColors = true;
      merged.push(mesh(geo, painted));
    }
    root.clear();
    for (const m of merged) root.add(m);
    return root;
  }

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
      const b = role(at(mesh(new THREE.ConeGeometry(0.2, 0.42, 12), mat(beardColor, { roughness: 0.9 })), 0, 0.68, 0.09), "beard");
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
  const goggles = (g: THREE.Group, y = 1.0, z = 0.18) => {
    for (const s of [-1, 1]) {
      g.add(role(at(mesh(new THREE.TorusGeometry(0.06, 0.02, 6, 12), gold()), s * 0.085, y, z), "trim"));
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
      const armL = limb(0.2, 0.07, rockM), armR = limb(0.2, 0.07, rockM);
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
      for (const [x, y, z, r] of [[-0.16, 0.2, 0.1, 1.2], [0.16, 0.6, -0.1, 0.4], [0.02, 0.14, -0.18, 2]] as const) {
        const coin = at(mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.022, 14), gold()), x, y, z);
        coin.rotation.set(r, r * 0.6, 0);
        loot.add(coin);
      }
      const inside = (): [number, number, number] => [(rand() - 0.5) * 0.4, 0.18 + rand() * 0.45, (rand() - 0.5) * 0.3];
      if (f.decor === "lava") for (let i = 0; i < 4; i++) loot.add(at(mesh(new THREE.OctahedronGeometry(0.035, 0), glowing("#ffd08a", "#ff7a00", 2.6)), ...inside()));
      else if (f.decor === "snow") for (let i = 0; i < 3; i++) loot.add(at(mesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), mat("#e8fbff", { roughness: 0.1, emissive: "#7fd8ff", emissiveIntensity: 0.3 })), ...inside()));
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
      const bubbles = specks(9, new THREE.SphereGeometry(0.027, 10, 8), mat("#ffffff", { roughness: 0.05, emissive: "#ffffff", emissiveIntensity: 0.25, flatShading: false }), (q, time) => {
        const y = 0.08 + ((q.p + time * q.sp) % 1) * 0.7;
        const room = radiusAt(profile, y) * 0.62 * q.r * 1.6;
        q.o.position.set(Math.cos(q.a) * room + Math.sin(time * 3 + q.a) * 0.015, y, Math.sin(q.a) * room);
        q.o.scale.setScalar(0.65 + q.r);
      });
      bubbles.swarm.castShadow = false;
      torso.add(bubbles.swarm);
      // Round eyes floating at the surface, and a small round mouth.
      const white = mat("#ffffff", { roughness: 0.2, emissive: "#ffffff", emissiveIntensity: 0.15, flatShading: false });
      const dark = mat("#140c1e", { roughness: 0.1, flatShading: false });
      for (const s of [-1, 1]) {
        const eye = at(new THREE.Group(), ...surf(profile, 0.58, s * 0.3, -0.025).toArray());
        eye.rotation.set(-0.2, s * 0.3, 0);
        const ball = mesh(new THREE.SphereGeometry(0.085, 20, 14), white);
        ball.scale.set(0.9, 1, 0.55);
        const pupil = at(mesh(new THREE.SphereGeometry(0.05, 16, 12), dark), 0, -0.005, 0.03);
        pupil.scale.z = 0.6;
        eye.add(ball, pupil, at(mesh(new THREE.SphereGeometry(0.016, 10, 8), new THREE.MeshBasicMaterial({ color: "#ffffff" })), -0.018, 0.02, 0.062));
        torso.add(w.ride(eye));
      }
      const mouth = at(mesh(new THREE.TorusGeometry(0.03, 0.013, 8, 16), dark), ...surf(profile, 0.45, 0, -0.004).toArray());
      mouth.scale.y = 0.75;
      torso.add(w.ride(mouth));
      // Embers caught under its skin, a cap of snow, or tufts of moss and a sprout.
      const top = profile[profile.length - 1]!.y;
      if (f.decor === "lava") {
        for (const [y, a] of [[0.3, 0.9], [0.62, -1.0], [0.48, 2.4], [0.2, -2.2]] as const) {
          const e = at(mesh(new THREE.OctahedronGeometry(0.045, 0), glowing("#ffd08a", "#ff7a00", 2.4)), ...surf(profile, y, a, -0.12).toArray());
          e.rotation.set(rand() * 3, rand() * 3, 0);
          torso.add(w.ride(e));
        }
      } else if (f.decor === "snow") {
        torso.add(w.ride(at(mesh(new THREE.SphereGeometry(0.31, 24, 10, 0, Math.PI * 2, 0, 0.92), mat("#ffffff", { roughness: 1, flatShading: false })), 0, top - 0.28, 0)));
      } else if (f.decor === "moss") {
        for (const [x, z, r] of [[0.06, 0.05, 0.09], [-0.1, -0.02, 0.07], [0.02, -0.12, 0.075], [-0.05, 0.12, 0.06]] as const) {
          const tuft = at(mesh(roughen(new THREE.DodecahedronGeometry(r, 0), r * 0.25), mat(f.tufts, { roughness: 0.95 })), x, top - 0.04 - Math.hypot(x, z) * 0.5, z);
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
      const armL = arm(-1), armR = arm(1);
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
      // A hat sits small on the crystal lamp, which stays in sight under it.
      const head = at(new THREE.Group(), 0, 1.3, 0);
      head.rotation.z = 0.12;
      head.scale.setScalar(0.55);
      torso.add(head);
      g.add(torso);
      for (const x of [-0.15, 0.15]) g.add(at(mesh(roughen(new THREE.BoxGeometry(0.16, 0.24, 0.18), 0.02), stoneM), x, 0.12, 0));
      const armL = limb(0.3, 0.09, stoneM), armR = limb(0.3, 0.09, stoneM);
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
      g.userData = { flying: true, folk: true, head };
      return g;
    },
    foreman() {
      const { g, armR } = body({ skin: "#f2c6a0", tunic: "#f08a24" });
      const stripe = at(mesh(new THREE.TorusGeometry(0.245, 0.025, 6, 20), mat("#fff3b0", { emissive: "#fff3b0", emissiveIntensity: 0.5 })), 0, 0.55, 0);
      stripe.rotation.x = Math.PI / 2;
      g.add(stripe);
      g.add(role(at(halfSphere(0.25, mat("#f2c14e", { roughness: 0.4 })), 0, 1.0, 0), "hat"));
      g.add(role(at(mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 16), mat("#e0a83a", { roughness: 0.4 })), 0, 1.0, 0.03), "hat"));
      const lamp = at(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 10), mat("#fff3b0", { emissive: "#ffe9a0", emissiveIntensity: 0.9 })), 0, 1.13, 0.22);
      lamp.rotation.x = Math.PI / 2;
      g.add(lamp);
      inHand(armR, role(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 10), mat("#8fc6ff", { roughness: 0.6 })), "paper"), -0.36).rotation.z = Math.PI / 2;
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
      wrench.add(role(at(mesh(new THREE.TorusGeometry(0.08, 0.035, 6, 10, Math.PI * 1.5), steel()), 0, 0.5, 0), "metal"));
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
      const pipe = role(at(mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.36, 8), mat("#c98a4f")), 0.1, 0.8, 0.3), "wood");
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
      shield.add(role(mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 20), mat("#6f7f92", { metalness: 0.7, roughness: 0.35 })), "metal"));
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

  // ── Skins: what a theme adds on the same shapes ──
  const glowOf = (t: Theme): THREE.MeshStandardMaterialParameters => (t.trim.glow ? { emissive: t.trim.glow, emissiveIntensity: 0.6 } : {});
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
  // ── The outfits of the heroes: a dye for each part, then what the theme adds ──
  const obsidian = () => mat("#241820", { roughness: 0.32, metalness: 0.35, emissive: "#ff4a00", emissiveIntensity: 0.05 });
  const molten = () => mat("#ff8a2a", { emissive: "#ff5a00", emissiveIntensity: 1.3, roughness: 0.4, metalness: 0.3 });
  const ice = () => mat("#bfefff", { emissive: "#2aa7d6", emissiveIntensity: 0.45, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.9 });
  const fur = (c = "#f2f8ff") => mat(c, { roughness: 1 });
  const tinted = (m: THREE.MeshStandardMaterial, toward: string, k: number, o: THREE.MeshStandardMaterialParameters = {}) => mat(m.color.clone().lerp(new THREE.Color(toward), k), o);
  type Dye = (m: THREE.MeshStandardMaterial) => THREE.Material;
  /** What each part of a hero becomes: the hat darkens or frosts, the tools turn to hot iron, ice or mossy stone. */
  const DYES: Record<Exclude<Decor, "none">, Partial<Record<Role, Dye>>> = {
    lava: {
      hat: (m) => tinted(m, "#241820", 0.74, { roughness: 0.38, metalness: 0.35, emissive: "#ff4a00", emissiveIntensity: 0.05 }),
      legs: () => mat("#2b1f26"),
      boot: obsidian,
      belt: () => mat("#3b2a2f", { roughness: 0.5, metalness: 0.4 }),
      buckle: molten,
      metal: () => mat("#e0702a", { emissive: "#ff5a00", emissiveIntensity: 0.55, roughness: 0.35, metalness: 0.5 }),
      wood: obsidian,
      paper: () => mat("#5a1d12", { emissive: "#ff5a00", emissiveIntensity: 0.35 }),
      cloth: () => mat("#4a2a24"),
      beard: () => mat("#a8968c", { roughness: 0.9 }),
      crest: () => glowing("#ff8a2a", "#ff4a00", 1.1),
    },
    snow: {
      hat: (m) => tinted(m, "#eef8ff", 0.3, { roughness: 0.7 }),
      legs: () => mat("#4f7fa8"),
      boot: () => fur("#e8f2fb"),
      belt: () => mat("#a9d3ee"),
      buckle: steel,
      metal: ice,
      wood: () => mat("#d6eefc"),
      paper: () => mat("#cfeaff"),
      cloth: () => mat("#bcd8ee"),
      beard: () => mat("#eaf6ff", { roughness: 0.9 }),
    },
    moss: {
      legs: () => mat("#4a3a24"),
      boot: () => mat("#5c3d22", { roughness: 0.95 }),
      belt: () => mat("#3b7a3a"),
      buckle: () => mat("#ff9ad5"),
      metal: () => mat("#7d8f68", { roughness: 0.95 }),
      wood: () => mat("#6b4a2a"),
      paper: () => mat("#5fcf7f"),
      cloth: () => mat("#7a6a3a"),
    },
  };
  /** Lumps of fur in a ring: the trim of a hat, a hem, a boot's cuff. */
  function furRing(m: THREE.Material, r: number, y: number, n: number, size: number, from = 0, to = Math.PI * 2) {
    const g = new THREE.Group();
    for (let i = 0; i < n; i++) {
      const a = from + ((to - from) * (i + 0.5)) / n;
      const lump = at(mesh(roughen(new THREE.DodecahedronGeometry(size, 0), size * 0.2), m), Math.sin(a) * r, y + (rand() - 0.5) * 0.01, Math.cos(a) * r);
      lump.scale.y = 0.8;
      g.add(lump);
    }
    return g;
  }
  /** A cape hanging from the neck, its hem in another material; it sways a little. */
  function cape(cloth: THREE.Material, hem: THREE.Material | null) {
    const from = Math.PI - 1.1, len = 2.2;
    const pivot = at(new THREE.Group(), 0, 0.73, -0.02);
    pivot.add(at(mesh(new THREE.CylinderGeometry(0.21, 0.33, 0.56, 16, 4, true, from, len), cloth), 0, -0.28, 0));
    if (hem) pivot.add(at(mesh(new THREE.CylinderGeometry(0.333, 0.338, 0.05, 16, 1, true, from, len), hem), 0, -0.545, 0));
    return pivot;
  }
  /** Lava Forge: an obsidian hat with horns and a seam of lava, armoured shoulders, a cape with a glowing hem, rising embers. */
  function lavaOutfit(c: Character, still: THREE.Group, capes: THREE.Object3D[], fit: Fit) {
    const [sy, sr] = fit.side, [by, br] = fit.brim;
    const horn = mat("#2b1f26", { roughness: 0.4, metalness: 0.2 }), hot = molten(), dark = obsidian();
    for (const s of [-1, 1]) {
      const h = tube([[0, 0, 0], [s * 0.09, 0.03, 0], [s * 0.15, 0.1, 0], [s * 0.16, 0.21, -0.02]], [0.05, 0.04, 0.026, 0.004], horn);
      const band = mesh(new THREE.TorusGeometry(0.05, 0.014, 6, 14), hot);
      band.rotation.y = Math.PI / 2;
      h.add(band);
      h.position.set(s * sr * 0.92 + fit.lean, sy, 0);
      still.add(h);
    }
    still.add(hoop(br + 0.004, 0.014, hot, by + 0.025), hoop(0.205, 0.05, dark, 0.71), hoop(0.214, 0.012, hot, 0.735));
    for (const s of [-1, 1]) {
      const pad = at(new THREE.Group(), s * 0.25, 0.74, 0);
      pad.rotation.z = -s * 0.45;
      const plate = halfSphere(0.12, dark);
      plate.scale.set(1, 0.75, 1.05);
      const spike = at(mesh(new THREE.ConeGeometry(0.03, 0.14, 6), dark), s * 0.02, 0.13, 0);
      spike.rotation.z = -s * 0.25;
      const crack = at(mesh(new THREE.BoxGeometry(0.014, 0.014, 0.17), hot), 0, 0.085, 0);
      crack.rotation.y = 0.5;
      pad.add(plate, spike, crack, at(mesh(new THREE.SphereGeometry(0.014, 8, 6), hot), s * 0.035, 0.2, 0));
      still.add(pad);
    }
    if (fit.back) capes.push(cape(mat("#6e1a10", { side: THREE.DoubleSide, roughness: 0.8 }), glowing("#ff8a2a", "#ff4a00", 1.6)));
    for (const x of [-0.1, 0.1]) still.add(at(mesh(new THREE.BoxGeometry(0.1, 0.012, 0.012), hot), x, 0.06, 0.14));
    const embers = specks(14, new THREE.OctahedronGeometry(0.022, 0), glowing("#ffd08a", "#ff7a00", 3), (q, t) => {
      const f = (q.p + t * q.sp) % 1;
      q.o.position.set(Math.cos(q.a + f * 2) * q.r, 0.15 + f * 1.5, Math.sin(q.a + f * 2) * q.r);
      q.o.scale.setScalar(Math.sin(f * Math.PI) * 1.3);
      q.o.rotation.set(t * 3, t * 2, 0);
    });
    c.add(embers.swarm);
    return embers.tick;
  }
  /** Frost Cave: snow, fur and icicles on the hat, a striped scarf, a fur cloak and boots, falling snow and a puff of breath. */
  function frostOutfit(c: Character, still: THREE.Group, capes: THREE.Object3D[], fit: Fit) {
    const [by, br] = fit.brim;
    const snow = fur("#ffffff"), soft = fur(), icy = ice();
    if (fit.dome) still.add(at(mesh(new THREE.SphereGeometry(fit.dome[1] + 0.016, 20, 8, 0, Math.PI * 2, 0, 0.78), snow), 0, fit.dome[0], 0));
    else if (fit.crown) {
      const cap = at(mesh(new THREE.SphereGeometry(fit.crown[1] * 1.08, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2), snow), fit.lean, fit.crown[0] - 0.01, 0);
      cap.scale.y = 0.4;
      still.add(cap);
    }
    still.add(furRing(soft, br + 0.012, by + 0.012, 18, 0.042));
    // Icicles around the brim, none over goggles or a visor.
    for (const a of fit.front ? [Math.PI, Math.PI - 1.5, Math.PI + 1.5, 1.9, -1.9] : [Math.PI, 0.9, -0.9, 2.1, -2.1, 0]) {
      const len = 0.07 + rand() * 0.06, x = Math.sin(a) * br * 0.95, z = Math.cos(a) * br * 0.95;
      still.add(tube([[x, by - 0.005, z], [x, by - len, z]], [0.02, 0.002], icy));
    }
    // A striped scarf, its end hanging in front.
    const wool = mat("#5fa8e0", { roughness: 0.95 }), stripe = mat("#f4fbff", { roughness: 0.95 });
    still.add(hoop(0.195, 0.058, wool, 0.72));
    const end = at(new THREE.Group(), 0.13, 0.66, 0.19);
    end.rotation.set(0.15, 0, 0.18);
    for (let i = 0; i < 4; i++) end.add(at(mesh(new THREE.BoxGeometry(0.1, 0.075, 0.03), i % 2 ? stripe : wool), 0, -i * 0.075, 0));
    for (const x of [-0.03, 0, 0.03]) end.add(at(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 4), stripe), x, -0.31, 0));
    still.add(end);
    for (const s of [-1, 1]) {
      const pad = at(new THREE.Group(), s * 0.24, 0.77, 0);
      for (let i = 0; i < 3; i++) pad.add(at(mesh(roughen(new THREE.DodecahedronGeometry(0.06, 0), 0.012), soft), s * (i - 1) * 0.03, 0, (i - 1) * 0.06));
      still.add(pad);
    }
    if (fit.back) {
      const cloak = cape(mat("#dceaf6", { side: THREE.DoubleSide, roughness: 1 }), null);
      cloak.add(furRing(soft, 0.335, -0.55, 11, 0.045, Math.PI - 1.1, Math.PI + 1.1));
      capes.push(cloak);
    }
    for (const x of [-0.1, 0.1]) still.add(furRing(soft, 0.085, 0.1, 8, 0.03).translateX(x));
    if (fit.beard) for (const x of [-0.05, 0, 0.05]) still.add(tube([[x, 0.5, 0.12], [x * 1.2, 0.43, 0.13]], [0.015, 0.002], icy));
    const flakes = specks(16, new THREE.OctahedronGeometry(0.02, 0), mat("#ffffff", { emissive: "#bfefff", emissiveIntensity: 0.6 }), (q, t) => {
      const f = (q.p + t * q.sp * 0.6) % 1;
      q.o.position.set(Math.cos(q.a) * (q.r + 0.15) + Math.sin(t * 1.5 + q.a * 4) * 0.06, 1.7 - f * 1.6, Math.sin(q.a) * (q.r + 0.15));
      q.o.scale.set(1, 0.35, 1).multiplyScalar(Math.min(1, Math.sin(f * Math.PI) * 2));
      q.o.rotation.y = t + q.a;
    });
    c.add(flakes.swarm);
    const breath = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0, depthWrite: false });
    const puff = at(mesh(new THREE.SphereGeometry(1, 12, 10), breath, { cast: false }), 0, 0.84, 0.26);
    puff.visible = false;
    c.add(puff);
    return (t: number) => {
      flakes.tick(t);
      const p = (t % 3) / 3;
      puff.visible = p < 0.4;
      if (!puff.visible) return;
      const k = p / 0.4;
      puff.scale.setScalar(0.03 + k * 0.09);
      breath.opacity = 0.6 * (1 - k);
      puff.position.set(0, 0.84 + k * 0.04, 0.26 + k * 0.16);
    };
  }
  /** A small flower of five petals around a gold heart, facing +z. */
  const flower = (color: string) => {
    const f = new THREE.Group(), petal = mat(color);
    for (let i = 0; i < 5; i++) f.add(at(mesh(new THREE.SphereGeometry(0.026, 8, 6), petal), Math.cos((i / 5) * Math.PI * 2) * 0.032, Math.sin((i / 5) * Math.PI * 2) * 0.032, 0));
    f.add(at(mesh(new THREE.SphereGeometry(0.02, 8, 6), mat("#ffd86b", { emissive: "#a06a00", emissiveIntensity: 0.4 })), 0, 0, 0.012));
    return f;
  };
  /** Moss: a crown of leaves with flowers and a mushroom, leaf shoulders and a cloak of leaves, fireflies. */
  function mossOutfit(c: Character, still: THREE.Group, capes: THREE.Object3D[], fit: Fit) {
    const [by, br] = fit.brim, greens = ["#3bb37f", "#2f8a4a", "#5fcf7f", "#4f9a4a"];
    /** Puts obj at `angle` around the body, `out` from its axis. */
    const around = (obj: THREE.Object3D, angle: number, y: number, out: number) => {
      const holder = new THREE.Group();
      holder.rotation.y = angle;
      holder.add(at(obj, 0, y, out));
      still.add(holder);
      return obj;
    };
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      if (fit.front && Math.abs(Math.sin(a / 2)) < 0.3) continue;
      around(leaf(greens[i % 4]!, 0.15, 0.08), a, by + 0.015, br - 0.01).rotation.x = 1.15;
    }
    for (const [a, color] of [[fit.front ? 1.2 : -0.55, "#ff9ad5"], [fit.front ? -1.25 : 0.45, "#fff3b0"], [Math.PI - 0.4, "#ff9ad5"]] as const) around(flower(color), a, by + 0.04, br + 0.02);
    const shroom = at(new THREE.Group(), Math.sin(2.1) * br, by + 0.02, Math.cos(2.1) * br);
    shroom.add(at(mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.07, 8), mat("#f4efe6")), 0, 0.035, 0), at(halfSphere(0.05, mat("#e0603a")), 0, 0.065, 0));
    for (const [x, z] of [[0.02, 0.02], [-0.022, 0.01], [0, -0.025]] as const) shroom.add(at(mesh(new THREE.SphereGeometry(0.009, 6, 4), mat("#ffffff")), x, 0.1, z));
    still.add(shroom);
    const tuft = at(mesh(roughen(new THREE.DodecahedronGeometry(0.08, 0), 0.02), mat("#3bb37f", { roughness: 0.95 })), fit.lean, (fit.dome ? fit.dome[0] + fit.dome[1] : fit.crown![0]) - 0.02, 0);
    tuft.scale.y = 0.5;
    still.add(tuft);
    // A collar of vine, leaf shoulders, a cloak of leaves.
    still.add(hoop(0.2, 0.026, mat("#3b7a3a"), 0.715));
    for (let i = 0; i < 6; i++) around(leaf(greens[i % 4]!, 0.12, 0.07), (i / 6) * Math.PI * 2 + 0.3, 0.71, 0.2).rotation.x = 2.3;
    for (const s of [-1, 1]) {
      for (const [k, color] of [[1, "#2f8a4a"], [0.75, "#5fcf7f"]] as const) {
        const pad = at(mesh(new THREE.SphereGeometry(1, 12, 8), mat(color, { roughness: 0.7 })), s * 0.27, 0.77 + (1 - k) * 0.05, 0);
        pad.scale.set(0.17 * k, 0.03, 0.12 * k);
        pad.rotation.z = -s * 0.35;
        still.add(pad);
      }
    }
    if (fit.back) {
      const cloak = at(new THREE.Group(), 0, 0.73, -0.02);
      let i = 0;
      for (const [y, r] of [[-0.06, 0.23], [-0.22, 0.27], [-0.38, 0.31]] as const) {
        for (const a of [Math.PI - 0.95, Math.PI - 0.32, Math.PI + 0.32, Math.PI + 0.95]) {
          const holder = new THREE.Group();
          holder.rotation.y = a + (y < -0.2 ? 0.16 : 0);
          const l = at(leaf(greens[i++ % 4]!, 0.24, 0.15), 0, y, r);
          l.rotation.set(-0.2, 0, Math.PI);
          holder.add(l);
          cloak.add(holder);
        }
      }
      capes.push(cloak);
    }
    for (const x of [-0.1, 0.1]) {
      const m = at(mesh(roughen(new THREE.DodecahedronGeometry(0.04, 0), 0.01), mat("#3bb37f")), x, 0.09, 0.12);
      m.scale.y = 0.5;
      still.add(m);
    }
    const flies = specks(6, new THREE.SphereGeometry(0.022, 8, 6), glowing("#e8ff6b", "#c8ff3b", 3), (q, t) => {
      const a = q.a + t * 0.5;
      q.o.position.set(Math.cos(a) * (q.r + 0.25), 0.4 + q.p + Math.sin(t * 1.3 + q.a * 5) * 0.1, Math.sin(a) * (q.r + 0.25));
      q.o.scale.setScalar(0.5 + 0.5 * Math.max(0, Math.sin(t * 3 + q.a * 7)));
    });
    c.add(flies.swarm);
    return flies.tick;
  }
  /** Dresses a hero in the outfit of theme t: it keeps its hat's shape, its tool and its ring. */
  function outfit(c: Character, kind: HeroKind, t: Theme) {
    if (t.hero === "none") return;
    const dyes = DYES[t.hero];
    const parts: THREE.Mesh[] = [];
    c.traverse((o) => {
      if (o instanceof THREE.Mesh && dyes[o.userData.role as Role]) parts.push(o);
    });
    for (const m of parts) m.material = dyes[m.userData.role as Role]!(m.material as THREE.MeshStandardMaterial);
    const still = new THREE.Group(), capes: THREE.Object3D[] = [];
    const build = t.hero === "lava" ? lavaOutfit : t.hero === "snow" ? frostOutfit : mossOutfit;
    const move = build(c, still, capes, FITS[kind]);
    c.add(bake(still));
    for (const k of capes) c.add(bake(k));
    c.userData.idle = (time) => {
      move(time);
      for (const k of capes) k.rotation.x = 0.1 + Math.sin(time * 2.2) * 0.05;
    };
    c.userData.idle(0, 0, 1);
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
    const tie = at(mesh(new THREE.TorusGeometry(0.07, 0.025, 6, 10), t.trim.color ? mat(t.trim.color, glowOf(t)) : mat("#5c4129")), 0, 0.38, 0);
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
    if (t.trim.color) g.add(at(mesh(new THREE.TorusGeometry(0.09, 0.03, 6, 14), mat(t.trim.color, glowOf(t))), 0, 0.14, 0.2));
    return g;
  }

  // ── The decorations of the nugget shop: a hat on the mascot, props at the rim of the island ──
  // Looks only, like a skin: each is built once, its parts baked into
  // a few meshes, then copied, the copies sharing those meshes. What glows is
  // only emissive: a decoration adds no light to the scene.
  /** The hats, in their own units: y = 0 is the top of the head, a ball of radius 0.22 below it, the face toward +z. */
  const HATS: Record<string, () => THREE.Group> = {
    // A red cone with gold stripes and a gold pompom.
    party() {
      const g = new THREE.Group(), trim = mat("#ffd86b", { roughness: 0.45, metalness: 0.3, emissive: "#6a4500", emissiveIntensity: 0.3 });
      g.add(at(mesh(new THREE.ConeGeometry(0.14, 0.42, 14), mat("#e05a4f", { roughness: 0.6 })), 0, 0.15, 0));
      for (const f of [0.16, 0.4, 0.64]) {
        const stripe = at(mesh(new THREE.TorusGeometry(0.14 * (1 - f) + 0.004, 0.014, 6, 18), trim), 0, -0.06 + 0.42 * f, 0);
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
      g.add(at(mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.024, 22), mat("#c9952a", { roughness: 0.45 })), 0, -0.118, 0));
      const housing = at(mesh(new THREE.CylinderGeometry(0.058, 0.064, 0.07, 12), mat("#3a3346", { metalness: 0.6, roughness: 0.4 })), 0, -0.03, 0.225);
      const lens = at(mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.016, 12), glowing("#fff7c9", "#ffe9a0", 2.6)), 0, -0.03, 0.262);
      housing.rotation.x = lens.rotation.x = Math.PI / 2;
      g.add(housing, lens);
      return g;
    },
    // A green ring with four small flowers, pink, gold, blue and pink, and a leaf.
    crown() {
      const g = new THREE.Group();
      g.add(hoop(0.19, 0.028, mat("#3bb37f", { roughness: 0.8 }), -0.1));
      for (const [a, color] of [[-0.95, "#ff8fc8"], [-0.32, "#ffd86b"], [0.32, "#7fd3ff"], [0.95, "#ff8fc8"]] as const) {
        const holder = new THREE.Group();
        holder.rotation.y = a;
        const f = at(flower(color), 0, -0.08, 0.205);
        f.rotation.x = -0.5;
        holder.add(f);
        g.add(holder);
      }
      const l = at(leaf("#5be0a0", 0.15, 0.08), 0, -0.05, 0.2);
      l.rotation.x = -0.3;
      g.add(l);
      return g;
    },
    // A red winter hat with a white fur trim and a white pompom, its tip flopped to the side.
    winter() {
      const g = new THREE.Group(), white = fur("#ffffff");
      g.add(tube([[0, -0.12, 0], [0, 0.05, 0], [-0.07, 0.18, 0], [-0.2, 0.13, 0]], [0.205, 0.15, 0.08, 0.03], mat("#d8332a", { roughness: 0.9 })));
      g.add(furRing(white, 0.205, -0.11, 14, 0.05));
      g.add(at(mesh(roughen(new THREE.DodecahedronGeometry(0.06, 1), 0.012), white), -0.225, 0.11, 0));
      return g;
    },
  };
  /** The props, in island units: standing at the origin, their front toward +z. */
  const PROPS: Record<string, () => THREE.Group> = {
    // Two red-capped mushrooms with white spots, one small.
    mushrooms() {
      const g = new THREE.Group(), stem = mat("#f4ecd8"), cap = mat("#e05a4f", { roughness: 0.6 }), white = mat("#ffffff");
      const one = (x: number, z: number, s: number, lean: number) => {
        const m = at(new THREE.Group(), x, 0, z);
        m.add(at(mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.22, 10), stem), 0, 0.11, 0));
        const top = at(halfSphere(0.19, cap), 0, 0.2, 0);
        top.scale.y = 0.7;
        m.add(top);
        // White spots on the cap: [around, down from its top].
        for (const [a, p] of [[0.5, 0.35], [2.2, 0.8], [-0.6, 0.85], [3.8, 0.7], [1.2, 1.05]] as const) {
          m.add(at(mesh(new THREE.SphereGeometry(0.03, 8, 6), white), Math.sin(a) * Math.sin(p) * 0.19, 0.2 + Math.cos(p) * 0.133, Math.cos(a) * Math.sin(p) * 0.19));
        }
        m.scale.setScalar(s);
        m.rotation.z = lean;
        return m;
      };
      g.add(one(-0.08, 0, 1, 0.08), one(0.2, 0.12, 0.55, -0.18));
      return g;
    },
    // A wooden minecart with a metal rim on a short rail, purple gems on top.
    minecart() {
      const g = new THREE.Group(), wood = mat("#7a5a3c"), metal = mat("#9fb3c8", { metalness: 0.7, roughness: 0.35 }), dark = mat("#3a2a52");
      for (const x of [-0.27, -0.09, 0.09, 0.27]) g.add(at(mesh(new THREE.BoxGeometry(0.07, 0.025, 0.36), mat("#5c4129")), x, 0.0125, 0));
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
      for (const [x, z, r] of [[-0.11, 0.02, 0.075], [0.02, -0.03, 0.09], [0.12, 0.03, 0.07]] as const) {
        const c = at(mesh(new THREE.OctahedronGeometry(r, 0), gem), x, 0.36 + r * 0.5, z);
        c.rotation.set(rand() * 3, rand() * 3, 0);
        g.add(c);
      }
      return g;
    },
    // A snowman of two snowballs, with a carrot nose, a red scarf and stick arms.
    snowman() {
      const g = new THREE.Group(), snow = mat("#ffffff", { roughness: 1 }), coal = mat("#231a2e"), scarf = mat("#e05a4f", { roughness: 0.95 });
      g.add(at(mesh(new THREE.SphereGeometry(0.2, 16, 12), snow), 0, 0.17, 0), at(mesh(new THREE.SphereGeometry(0.14, 16, 12), snow), 0, 0.47, 0));
      for (const s of [-1, 1]) g.add(at(mesh(new THREE.SphereGeometry(0.018, 6, 4), coal), s * 0.05, 0.5, 0.127));
      for (const [y, z] of [[0.25, 0.185], [0.15, 0.2]] as const) g.add(at(mesh(new THREE.SphereGeometry(0.02, 6, 4), coal), 0, y, z));
      const nose = at(mesh(new THREE.ConeGeometry(0.024, 0.12, 8), mat("#ff8a2a")), 0, 0.47, 0.19);
      nose.rotation.x = Math.PI / 2;
      const end = at(mesh(new THREE.BoxGeometry(0.06, 0.16, 0.03), scarf), 0.07, 0.28, 0.16);
      end.rotation.set(-0.4, 0, -0.15);
      g.add(nose, hoop(0.115, 0.038, scarf, 0.36), end);
      for (const s of [-1, 1]) g.add(tube([[s * 0.16, 0.3, 0], [s * 0.3, 0.42, 0], [s * 0.36, 0.52, 0.02]], [0.014, 0.011, 0.005], mat("#7a5a3c")));
      return g;
    },
    // A wooden post with a lantern hanging from its arm, glowing.
    lantern() {
      const g = new THREE.Group(), wood = mat("#7a5a3c"), iron = mat("#3a3346", { metalness: 0.6, roughness: 0.4 });
      g.add(at(mesh(roughen(new THREE.DodecahedronGeometry(0.1, 0), 0.02), mat("#5a5266", { roughness: 0.95 })), 0, 0.03, 0));
      g.add(at(mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.95, 6), wood), 0, 0.475, 0), at(mesh(new THREE.BoxGeometry(0.3, 0.035, 0.035), wood), 0.13, 0.93, 0));
      const brace = at(mesh(new THREE.BoxGeometry(0.025, 0.17, 0.025), wood), 0.06, 0.855, 0);
      brace.rotation.z = -Math.PI / 4;
      g.add(brace);
      g.add(at(mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.07, 4), iron), 0.24, 0.88, 0), at(mesh(new THREE.ConeGeometry(0.075, 0.06, 6), iron), 0.24, 0.82, 0));
      g.add(at(mesh(new THREE.CylinderGeometry(0.052, 0.06, 0.14, 6), glowing("#ffe38f", "#ffb347", 2.4)), 0.24, 0.72, 0));
      g.add(at(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.024, 6), iron), 0.24, 0.64, 0));
      return g;
    },
    // A pole with a purple pennant, a small green gem on it.
    banner() {
      const g = new THREE.Group();
      g.add(at(mesh(new THREE.CylinderGeometry(0.025, 0.032, 1.15, 6), mat("#5c4129")), 0, 0.575, 0), at(mesh(new THREE.SphereGeometry(0.04, 10, 8), gold()), 0, 1.17, 0));
      const pennant = new THREE.Shape();
      pennant.moveTo(0, 0);
      pennant.lineTo(0.44, 0);
      pennant.lineTo(0.35, -0.15);
      pennant.lineTo(0.44, -0.3);
      pennant.lineTo(0, -0.3);
      pennant.closePath();
      g.add(at(mesh(new THREE.ShapeGeometry(pennant), mat("#8f5bd6", { roughness: 0.8, side: THREE.DoubleSide })), 0.02, 1.1, 0));
      // The gem shows on both faces of the pennant.
      const gem = at(mesh(new THREE.OctahedronGeometry(0.06, 0), mat("#6fdc5a", { emissive: "#2f8a4a", emissiveIntensity: 0.6, roughness: 0.3 })), 0.2, 0.95, 0);
      gem.scale.z = 0.4;
      g.add(gem);
      return g;
    },
  };
  const built = new Map<string, THREE.Group>();
  /** A decoration: built and baked the first time, then a copy that shares its meshes. */
  function decoration(key: string, build: () => THREE.Group) {
    let g = built.get(key);
    if (!g) built.set(key, (g = bake(build())));
    return g.clone();
  }
  /** A hat of the shop by its look ("party", "helmet", "crown", "winter"), in hat units; null for an unknown look. */
  const hat = (look: string) => (Object.hasOwn(HATS, look) ? decoration(`hat:${look}`, HATS[look]!) : null);
  /** A prop of the shop by its look ("mushrooms", "minecart", "snowman", "lantern", "banner"), standing at the origin; null for an unknown look. */
  const prop = (look: string) => (Object.hasOwn(PROPS, look) ? decoration(`prop:${look}`, PROPS[look]!) : null);
  /** Puts a hat of the shop on a mascot's head, where it follows the head's motion; a hero has no place for one. */
  function wearHat(c: Character, look: string) {
    const head = c.userData.head, h = head ? hat(look) : null;
    if (head && h) head.add(h);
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
    /**
     * A character in theme t; `pick`, the theme of the pickaxe in its hands
     * (the miner's own skin); `hatLook`, the hat of the shop a mascot wears
     * on its head, none when absent.
     */
    character: (kind: CharacterKind, t: Theme = base, pick: Theme = base, hatLook?: string) => {
      const c = BUILD[kind](t);
      if (!c.userData.folk) outfit(c, kind as HeroKind, t);
      dressPickaxe(c, pick);
      if (hatLook) wearHat(c, hatLook);
      c.userData.idle?.(0, 0, 1);
      return c;
    },
    /** A thief of a raid: a small Gem Slime running off with a sack, whoever sent it; no glow inside, so a raid adds no light to the scene. */
    thief: (t: Theme = base) => {
      const c = BUILD.slime(t);
      c.userData.light?.removeFromParent();
      c.userData.idle?.(0, 0, 1);
      const sack = raidSack(t);
      sack.position.set(0, 0.84, -0.06);
      sack.scale.setScalar(1.4);
      c.add(sack);
      return c;
    },
    plainJelly,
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
    hat,
    prop,
  };
}

export type Kit = ReturnType<typeof createKit>;
