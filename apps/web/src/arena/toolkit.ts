import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { type CelMaterial, createLook, InkHull } from "./look.ts";
import { THEMES, type Theme } from "./themes.ts";

/** One of the specks of an outfit: the object that places it, and where it started (angle, radius, phase, speed). */
export interface Speck {
  object: THREE.Object3D;
  angle: number;
  radius: number;
  phase: number;
  speed: number;
}

/** A geometry, a material or a texture the GPU holds, that frees itself. */
export type GpuResource = THREE.BufferGeometry | THREE.Material | THREE.Texture;

/** A surface the toolkit paints: in tones, or shiny for what glows or lets light through. */
export type Paint = THREE.MeshStandardMaterial | CelMaterial;

/**
 * The toolkit every builder of the kit shares: the seeded random numbers, the
 * materials and small shapes, and the caches of the crystal and jelly
 * materials. One per kit, so all its builders draw from the same seed.
 */
export function createToolkit(seedStart: number) {
  let seed = seedStart;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  /**
   * What several models use at once (the cached materials and shapes): a
   * model's removal must not free them; the kit's owner does, once, with
   * disposeShared.
   */
  const shared = new Set<GpuResource>();
  const share = <T extends GpuResource>(resource: T): T => {
    shared.add(resource);
    return resource;
  };
  /** Frees every shared material and shape: when the scene that used the kit is gone. */
  const disposeShared = () => {
    for (const resource of shared) resource.dispose();
    shared.clear();
  };
  /** Shares every geometry and material under root: a model built once, whose copies share its meshes. */
  const shareAll = (root: THREE.Object3D) => {
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      share(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) share(material);
    });
  };
  /** The cel look (look.ts): how surfaces are painted, shapes rounded and parts outlined in ink. */
  const look = createLook(shared, share);
  /** A surface, described by its colour and its glow (a roughness under 0.2 shines, a metalness over 0.5 is metal): painted in the cel look. */
  const material = look.paint;
  /** A part of a model: its shape rounded for its surface, and its ink line. */
  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, { cast = true, receive = false } = {}) => {
    const made = new THREE.Mesh(look.shape(geometry, material), material);
    made.castShadow = cast;
    made.receiveShadow = receive;
    look.outline(made);
    return made;
  };
  const at = <T extends THREE.Object3D>(object: T, x: number, y: number, z: number): T => {
    object.position.set(x, y, z);
    return object;
  };
  /** Moves every vertex by a noise of its position, so shared vertices stay together. */
  const roughen = (
    geometry: THREE.BufferGeometry,
    amount: number,
    keep: (x: number, y: number, z: number) => boolean = () => false,
  ) => {
    const positions = geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i),
        y = positions.getY(i),
        z = positions.getZ(i);
      if (keep(x, y, z)) continue;
      const noise = (scale: number) =>
        (Math.sin(x * 12.9898 * scale + y * 78.233 + z * 37.719 * scale) * 43758.5453) % 1;
      positions.setXYZ(i, x + noise(1.1) * amount, y + noise(1.7) * amount, z + noise(2.3) * amount);
    }
    geometry.computeVertexNormals();
    return geometry;
  };
  const crystalMaterial = share(
    new THREE.MeshStandardMaterial({
      color: "#a47bff",
      emissive: "#6a2fd0",
      emissiveIntensity: 1.3,
      roughness: 0.12,
      metalness: 0.1,
      flatShading: true,
    }),
  );
  const base = THEMES.base!;
  const crystalMaterials = new Map<Theme, THREE.MeshStandardMaterial>([[base, crystalMaterial]]);
  /** The crystal material of a theme, shared by everything of that theme. */
  const crystalOf = (theme: Theme) => {
    let crystal = crystalMaterials.get(theme);
    if (!crystal) {
      crystal = share(
        new THREE.MeshStandardMaterial({
          color: theme.crystal.color,
          emissive: theme.crystal.emissive,
          emissiveIntensity: 1.3,
          roughness: 0.12,
          metalness: 0.1,
          flatShading: true,
        }),
      );
      crystalMaterials.set(theme, crystal);
    }
    return crystal;
  };
  const jellies = new Map<Theme, THREE.MeshPhysicalMaterial>();
  let plain = false;
  /** The Gem Slime's see-through jelly in a theme: the scene shows through it, bent, and lights the loot inside. */
  const jellyOf = (theme: Theme) => {
    let jelly = jellies.get(theme);
    if (!jelly) {
      const color = theme.folk.slime.color;
      jelly = share(
        new THREE.MeshPhysicalMaterial({
          color,
          emissive: theme.folk.slime.emissive,
          emissiveIntensity: 0.4,
          transmission: 1,
          thickness: 0.35,
          roughness: 0.08,
          ior: 1.25,
          attenuationColor: new THREE.Color(color),
          attenuationDistance: 2.2,
          clearcoat: 1,
          clearcoatRoughness: 0.03,
          sheen: 1,
          sheenColor: new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.5),
          sheenRoughness: 0.3,
        }),
      );
      if (plain) makePlain(jelly);
      jellies.set(theme, jelly);
    }
    return jelly;
  };
  const makePlain = (jelly: THREE.MeshPhysicalMaterial) => {
    jelly.transmission = 0;
    jelly.transparent = true;
    jelly.opacity = 0.82;
    jelly.needsUpdate = true;
  };
  /** Small phones: the jelly stops showing the scene through it (that draws the scene a second time) and turns simply translucent. */
  const plainJelly = () => {
    plain = true;
    for (const jelly of jellies.values()) makePlain(jelly);
  };
  /** An invisible volume that takes the taps, larger than the model, so a thumb finds it easily. */
  const hitArea = (radius: number, height: number) => {
    const area = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 10), new THREE.MeshBasicMaterial());
    area.visible = false;
    area.position.y = height / 2;
    return area;
  };
  const gold = () => material("#ffc94a", { metalness: 0.9, emissive: "#6a4500", emissiveIntensity: 0.4 });
  const steel = () => material("#b8c4d2", { metalness: 0.85 });
  const glowing = (color: string, emissive: string, intensity = 2) =>
    material(color, { emissive, emissiveIntensity: intensity });
  /** A flat ring lying around the body at height y: a collar, a brim's seam. */
  const hoop = (radius: number, tubeRadius: number, material: THREE.Material, y: number) => {
    const ring = at(mesh(new THREE.TorusGeometry(radius, tubeRadius, 8, 28), material), 0, y, 0);
    ring.rotation.x = Math.PI / 2;
    return ring;
  };
  /** A bent cone through points, thinning along its radii: horns, icicles. */
  function tube(points: Array<[number, number, number]>, radii: number[], material: THREE.Material) {
    const group = new THREE.Group(),
      up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < points.length - 1; i++) {
      const from = new THREE.Vector3(...points[i]!),
        to = new THREE.Vector3(...points[i + 1]!);
      const direction = to.clone().sub(from),
        length = direction.length();
      const segment = mesh(new THREE.CylinderGeometry(radii[i + 1]!, radii[i]!, length, 10), material);
      segment.position.copy(from).addScaledVector(direction, 0.5);
      segment.quaternion.setFromUnitVectors(up, direction.normalize());
      group.add(segment);
      if (i > 0) group.add(at(mesh(new THREE.SphereGeometry(radii[i]!, 10, 8), material), ...points[i]!));
    }
    return group;
  }
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.quadraticCurveTo(0.5, 0.45, 0, 1);
  leafShape.quadraticCurveTo(-0.5, 0.45, 0, 0);
  const leafGeometry = share(new THREE.ShapeGeometry(leafShape, 6));
  /** A flat pointed leaf, its stem at the origin, pointing up. */
  const leaf = (color: string, length = 0.2, width = 0.1) => {
    const blade = mesh(leafGeometry, material(color, { side: THREE.DoubleSide }));
    blade.scale.set(width * 2, length, 1);
    return blade;
  };
  /** Moving specks around a character in one draw: embers, snowflakes, fireflies. `place` sets each one at a time. */
  function specks(
    count: number,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    place: (speck: Speck, time: number) => void,
  ) {
    const swarm = new THREE.InstancedMesh(geometry, material, count);
    swarm.frustumCulled = false;
    const list: Speck[] = Array.from({ length: count }, () => ({
      object: new THREE.Object3D(),
      angle: random() * Math.PI * 2,
      radius: 0.22 + random() * 0.3,
      phase: random(),
      speed: 0.14 + random() * 0.1,
    }));
    const tick = (time: number) => {
      list.forEach((speck, i) => {
        place(speck, time);
        speck.object.updateMatrix();
        swarm.setMatrixAt(i, speck.object.matrix);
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
    const toRoot = root.matrixWorld.clone().invert();
    const sets = new Map<string, { material: Paint; geometries: THREE.BufferGeometry[] }>();
    root.traverse((part) => {
      // A part's ink goes with it: the merged mesh gets its own.
      if (!(part instanceof THREE.Mesh) || part instanceof THREE.InstancedMesh || part instanceof InkHull) return;
      const partMaterial = part.material as Paint;
      const shine =
        partMaterial instanceof THREE.MeshStandardMaterial
          ? [partMaterial.roughness, partMaterial.metalness, partMaterial.flatShading]
          : [];
      const key = [
        partMaterial.type,
        partMaterial.emissive.getHex(),
        partMaterial.emissiveIntensity,
        partMaterial.side,
        partMaterial.transparent,
        partMaterial.opacity,
        ...shine,
      ].join();
      const source = part.geometry as THREE.BufferGeometry;
      const geometry = source.index ? source.toNonIndexed() : source.clone();
      for (const name of Object.keys(geometry.attributes))
        if (name !== "position" && name !== "normal" && name !== "uv") geometry.deleteAttribute(name);
      geometry.clearGroups();
      geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toRoot, part.matrixWorld));
      const vertices = geometry.attributes.position!.count,
        rgb = new Float32Array(vertices * 3);
      for (let i = 0; i < vertices; i++) partMaterial.color.toArray(rgb, i * 3);
      geometry.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
      let set = sets.get(key);
      if (!set) {
        set = { material: partMaterial, geometries: [] };
        sets.set(key, set);
      }
      set.geometries.push(geometry);
    });
    const merged: THREE.Mesh[] = [];
    for (const { material, geometries } of sets.values()) {
      const geometry = mergeGeometries(geometries, false);
      if (!geometry) return root;
      const painted = material.clone();
      painted.color.set("#ffffff");
      painted.vertexColors = true;
      merged.push(mesh(geometry, painted));
    }
    root.clear();
    for (const part of merged) root.add(part);
    return root;
  }

  return {
    random,
    look,
    shared: shared as ReadonlySet<GpuResource>,
    share,
    shareAll,
    disposeShared,
    material,
    mesh,
    at,
    roughen,
    crystalMaterial,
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
