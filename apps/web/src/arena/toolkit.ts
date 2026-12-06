import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { THEMES, type Theme } from "./themes.ts";

/** One of the specks of an outfit: its place, and where it started (angle, radius, phase, speed). */
export interface Speck {
  o: THREE.Object3D;
  a: number;
  r: number;
  p: number;
  sp: number;
}

/**
 * The toolkit every builder of the kit shares: the seeded random numbers, the
 * materials and small shapes, and the caches of the crystal and jelly
 * materials. One per kit, so all its builders draw from the same seed.
 */
export function createToolkit(seedStart: number) {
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
  const roughen = (
    geo: THREE.BufferGeometry,
    amount: number,
    keep: (x: number, y: number, z: number) => boolean = () => false,
  ) => {
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      if (keep(x, y, z)) continue;
      const n = (a: number) => (Math.sin(x * 12.9898 * a + y * 78.233 + z * 37.719 * a) * 43758.5453) % 1;
      p.setXYZ(i, x + n(1.1) * amount, y + n(1.7) * amount, z + n(2.3) * amount);
    }
    geo.computeVertexNormals();
    return geo;
  };
  const crystalMat = new THREE.MeshStandardMaterial({
    color: "#a47bff",
    emissive: "#6a2fd0",
    emissiveIntensity: 1.3,
    roughness: 0.12,
    metalness: 0.1,
    flatShading: true,
  });
  const base = THEMES.base!;
  const crystalMats = new Map<Theme, THREE.MeshStandardMaterial>([[base, crystalMat]]);
  /** The crystal material of a theme, shared by everything of that theme. */
  const crystalOf = (t: Theme) => {
    let m = crystalMats.get(t);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color: t.crystal.color,
        emissive: t.crystal.emissive,
        emissiveIntensity: 1.3,
        roughness: 0.12,
        metalness: 0.1,
        flatShading: true,
      });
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
    const g = new THREE.Group(),
      up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < points.length - 1; i++) {
      const a = new THREE.Vector3(...points[i]!),
        b = new THREE.Vector3(...points[i + 1]!);
      const d = b.clone().sub(a),
        len = d.length();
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
  /** Moving specks around a character in one draw: embers, snowflakes, fireflies. `place` sets each one at a time. */
  function specks(
    n: number,
    geo: THREE.BufferGeometry,
    material: THREE.Material,
    place: (q: Speck, time: number) => void,
  ) {
    const swarm = new THREE.InstancedMesh(geo, material, n);
    swarm.frustumCulled = false;
    const list: Speck[] = Array.from({ length: n }, () => ({
      o: new THREE.Object3D(),
      a: rand() * Math.PI * 2,
      r: 0.22 + rand() * 0.3,
      p: rand(),
      sp: 0.14 + rand() * 0.1,
    }));
    const tick = (time: number) => {
      list.forEach((q, i) => {
        place(q, time);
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
      const key = [
        m.type,
        m.emissive.getHex(),
        m.emissiveIntensity,
        m.roughness,
        m.metalness,
        m.side,
        m.transparent,
        m.opacity,
        m.flatShading,
      ].join();
      const src = o.geometry as THREE.BufferGeometry;
      const geo = src.index ? src.toNonIndexed() : src.clone();
      for (const name of Object.keys(geo.attributes))
        if (name !== "position" && name !== "normal" && name !== "uv") geo.deleteAttribute(name);
      geo.clearGroups();
      geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      const n = geo.attributes.position!.count,
        rgb = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) m.color.toArray(rgb, i * 3);
      geo.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
      let set = sets.get(key);
      if (!set) {
        set = { material: m, geos: [] };
        sets.set(key, set);
      }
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

  return {
    rand,
    mat,
    mesh,
    at,
    roughen,
    crystalMat,
    base,
    crystalOf,
    jellyOf,
    plainJelly,
    hitArea,
    gold,
    steel,
    glowing,
    hoop,
    tube,
    leaf,
    specks,
    bake,
  };
}

export type Toolkit = ReturnType<typeof createToolkit>;
