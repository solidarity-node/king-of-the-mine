import * as THREE from "three";
import type { Characters } from "./characters.ts";
import type { Skins } from "./skins.ts";
import type { Theme } from "./themes.ts";
import type { Toolkit } from "./toolkit.ts";

export interface Pedestal extends THREE.Group {
  userData: { ring: THREE.Mesh; ringMaterial: THREE.MeshBasicMaterial; steps: number; state: string };
}

export interface Torch extends THREE.Group {
  userData: { flame: THREE.Mesh; light: THREE.PointLight; seed: number };
}

/** The moving parts of the buildings in view: the pennants, the wheels, the carts, the smoke, the forge's light. */
export function animateBuildings(buildings: readonly THREE.Object3D[], time: number, delta: number) {
  for (const building of buildings) if (building.visible) building.userData.tick?.(time, delta);
}

/**
 * The buildings of a mine, and everything else that stands in a match: the
 * torches, the leader's crown, the heroes' pedestals, the intruders (rats,
 * raid sacks, boulders, rubble, traps), the Guard posts, the troll and the
 * ferret.
 */
export function createBuildings(
  toolkit: Toolkit,
  { halfSphere }: Pick<Characters, "halfSphere">,
  { glowOf, metalOf, buildingDecor }: Pick<Skins, "glowOf" | "metalOf" | "buildingDecor">,
) {
  const { at, bake, base, crystalOf, gold, hitArea, material, mesh, random, roughen } = toolkit;
  const TAU = Math.PI * 2;
  /** A part of a model: a shape in a paint at (x, y, z), turned by (rx, ry, rz). */
  const part = (
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    paint: THREE.Material,
    [x, y, z]: [number, number, number],
    [rx, ry, rz]: [number, number, number] = [0, 0, 0],
  ) => {
    const made = at(mesh(geometry, paint), x, y, z);
    made.rotation.set(rx, ry, rz);
    parent.add(made);
    return made;
  };
  /** A round beam from one point to another. */
  const beam = (
    parent: THREE.Object3D,
    from: [number, number, number],
    to: [number, number, number],
    radius: number,
    paint: THREE.Material,
  ) => {
    const start = new THREE.Vector3(...from),
      direction = new THREE.Vector3(...to).sub(start);
    const made = mesh(new THREE.CylinderGeometry(radius, radius, direction.length(), 8), paint);
    made.position.copy(start).addScaledVector(direction, 0.5);
    made.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    parent.add(made);
    return made;
  };
  /** A prism on its side, ridge up, `length` long from front to back, standing on y: a tent, a roof. */
  const ridge = (
    parent: THREE.Object3D,
    radius: number,
    length: number,
    paint: THREE.Material,
    [x, y, z]: [number, number, number],
  ) =>
    part(
      parent,
      new THREE.CylinderGeometry(radius, radius, length, 3),
      paint,
      [x, y + radius / 2, z],
      [-Math.PI / 2, 0, 0],
    );
  /** What is drawn as it is, with no light and no ink: a dark doorway, a glowing mouth, a pennant. */
  const flat = (color: string) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
  /** A lamp's glass: it glows. */
  const lampGlow = () => material("#ffd27a", { emissive: "#ffd27a", emissiveIntensity: 2.5 });
  /** The dark metal of a building, or the skin's. */
  const ironOf = (theme: Theme) => (theme === base ? material("#3a3346", { metalness: 0.6 }) : metalOf(theme));
  /** The bright metal of a building (rails, wheels, a pan), or the skin's. */
  const brightOf = (theme: Theme) => (theme === base ? material("#b8c4d2", { metalness: 0.85 }) : metalOf(theme));
  /** Puffs of smoke that rise from (x, y, z), swell and fade, on a loop: plain shapes, with no ink. */
  function smoke(parent: THREE.Object3D, color: string, [x, y, z]: [number, number, number]) {
    const puffs = [0, 1, 2].map(() => {
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(0.08, 10, 8),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false }),
      );
      parent.add(puff);
      return puff;
    });
    return (time: number) =>
      puffs.forEach((puff, i) => {
        const rise = (time * 0.45 + i / puffs.length) % 1;
        puff.position.set(x + Math.sin(rise * 5 + i) * 0.05, y + rise * 0.7, z);
        puff.scale.setScalar(0.6 + rise * 1.2);
        puff.material.opacity = Math.min(0.95, (1 - rise) * 1.6);
      });
  }
  const GEM_COLOURS = ["#ff6b9a", "#5be0a0", "#4aa3df", "#ffd86b", "#c3a3f2"];

  // The buildings of a mine, as a miners' camp: what stays still is merged
  // into a few parts (bake), so five tents cost the phone little; what moves
  // (the pennant, the wheel, the cart, the smoke, the forge's light) runs in
  // userData.tick, called by the island each frame.

  /** The Prospector: a canvas tent, its lantern on a stump, a pan of gems, a pickaxe against the side, a pennant that flaps. */
  function prospector(theme: Theme = base) {
    const group = new THREE.Group(),
      body = new THREE.Group();
    const plain = theme === base;
    const wood = material(theme.buildings.wood),
      bright = brightOf(theme),
      iron = ironOf(theme);
    ridge(body, 0.35, 0.62, material(plain ? "#f1dfbc" : theme.buildings.rock), [-0.05, 0, -0.08]);
    part(
      body,
      new THREE.BoxGeometry(0.06, 0.035, 0.66),
      plain ? material("#d9603b") : metalOf(theme),
      [-0.05, 0.525, -0.08],
    );
    part(body, new THREE.CylinderGeometry(0.012, 0.012, 0.4, 6), wood, [-0.05, 0.68, -0.36]);
    part(body, new THREE.CylinderGeometry(0.06, 0.07, 0.12, 8), wood, [0.3, 0.06, 0.2]);
    part(body, new THREE.BoxGeometry(0.09, 0.03, 0.09), iron, [0.3, 0.135, 0.2]);
    part(body, new THREE.SphereGeometry(0.045, 10, 8), lampGlow(), [0.3, 0.19, 0.2]);
    part(body, new THREE.ConeGeometry(0.065, 0.07, 4), iron, [0.3, 0.26, 0.2], [0, Math.PI / 4, 0]);
    part(body, new THREE.CylinderGeometry(0.11, 0.08, 0.03, 12), bright, [-0.26, 0.015, 0.27]);
    GEM_COLOURS.forEach((colour, i) => {
      const angle = (i / GEM_COLOURS.length) * TAU + 0.4,
        away = i === 0 ? 0 : 0.056;
      part(
        body,
        new THREE.OctahedronGeometry(0.04, 0),
        material(colour),
        [-0.26 + Math.cos(angle) * away, i === 0 ? 0.078 : 0.058, 0.27 + Math.sin(angle) * away],
        [0.3 * i, i, 0],
      );
    });
    part(body, new THREE.CylinderGeometry(0.015, 0.015, 0.38, 6), wood, [0.22, 0.18, -0.12], [0, 0, -0.35]);
    part(body, new THREE.TorusGeometry(0.09, 0.018, 6, 10, Math.PI * 0.9), bright, [0.29, 0.34, -0.12], [0, 0, 0.2]);
    group.add(bake(body));
    part(group, new THREE.CircleGeometry(0.17, 3), flat("#2a1a10"), [-0.05, 0.085, 0.233], [0, 0, Math.PI / 2]);
    const pennant = part(
      group,
      new THREE.CircleGeometry(0.08, 3),
      flat(plain ? "#e0703f" : theme.buildings.metal),
      [0.03, 0.82, -0.36],
    );
    buildingDecor(group, theme, 0.53, 0.35);
    const phase = random() * 10;
    group.userData.tick = (time: number) => {
      pennant.rotation.y = Math.sin(time * 3 + phase) * 0.35;
    };
    return group;
  }
  /** The Mine Shaft: a tunnel dug into a rock, its headframe and turning wheel on top, rails and a cart of crystals that rolls. */
  function mineShaft(theme: Theme = base) {
    const group = new THREE.Group(),
      body = new THREE.Group();
    const plain = theme === base;
    const wood = material(theme.buildings.wood),
      bright = brightOf(theme),
      iron = ironOf(theme);
    const mound = part(
      body,
      roughen(new THREE.SphereGeometry(0.5, 14, 10, 0, TAU, 0, Math.PI / 2), 0.05),
      material(theme.buildings.rock),
      [0, 0, -0.15],
    );
    mound.scale.set(1.1, 0.75, 0.9);
    for (const x of [-0.21, 0.21]) part(body, new THREE.BoxGeometry(0.05, 0.27, 0.06), wood, [x, 0.135, 0.31]);
    part(body, new THREE.BoxGeometry(0.52, 0.06, 0.08), wood, [0, 0.28, 0.31]);
    for (const side of [-1, 1]) beam(body, [side * 0.3, 0.3, -0.12], [side * 0.14, 1.18, -0.1], 0.03, wood);
    part(body, new THREE.BoxGeometry(0.38, 0.05, 0.06), wood, [0, 0.9, -0.11]);
    ridge(body, 0.21, 0.3, material(plain ? "#b04a35" : theme.buildings.plank), [0, 1.38, -0.08]);
    for (const x of [-0.09, 0.09]) part(body, new THREE.BoxGeometry(0.025, 0.02, 0.56), bright, [x, 0.01, 0.6]);
    for (const z of [0.38, 0.55, 0.72, 0.86]) part(body, new THREE.BoxGeometry(0.28, 0.02, 0.05), wood, [0, 0.005, z]);
    part(body, new THREE.SphereGeometry(0.035, 10, 8), lampGlow(), [0.27, 0.36, 0.33]);
    group.add(bake(body));
    part(group, new THREE.CircleGeometry(0.19, 14, 0, Math.PI), flat("#0d0814"), [0, 0, 0.3]);
    const wheel = new THREE.Group();
    wheel.position.set(0, 1.18, -0.04);
    part(wheel, new THREE.TorusGeometry(0.17, 0.025, 8, 22), bright, [0, 0, 0]);
    for (let i = 0; i < 3; i++)
      part(wheel, new THREE.BoxGeometry(0.32, 0.02, 0.02), bright, [0, 0, 0], [0, 0, (i * Math.PI) / 3]);
    part(wheel, new THREE.CylinderGeometry(0.04, 0.04, 0.06, 10), iron, [0, 0, 0], [Math.PI / 2, 0, 0]);
    group.add(bake(wheel));
    const cart = new THREE.Group();
    cart.position.set(0, 0, 0.66);
    part(
      cart,
      new THREE.BoxGeometry(0.3, 0.15, 0.22),
      material(plain ? "#5c3b22" : theme.buildings.plank),
      [0, 0.13, 0],
    );
    for (const x of [-0.1, 0.1]) part(cart, new THREE.BoxGeometry(0.03, 0.16, 0.23), bright, [x, 0.13, 0]);
    for (const [x, z] of [
      [-0.14, -0.07],
      [0.14, -0.07],
      [-0.14, 0.07],
      [0.14, 0.07],
    ] as const)
      part(cart, new THREE.CylinderGeometry(0.04, 0.04, 0.03, 10), iron, [x, 0.045, z], [0, 0, Math.PI / 2]);
    for (const [x, z, size] of [
      [-0.06, 0, 0.07],
      [0.06, 0.03, 0.06],
      [0.02, -0.05, 0.055],
    ] as const)
      part(cart, new THREE.OctahedronGeometry(size, 0), crystalOf(theme), [x, 0.24, z]).scale.y = 1.6;
    group.add(bake(cart));
    buildingDecor(group, theme, 1.7, 0.45);
    const phase = random() * 10;
    group.userData.tick = (time: number, delta: number) => {
      wheel.rotation.z -= delta * 1.6;
      cart.position.z = 0.66 + Math.sin(time * 0.9 + phase) * 0.06;
    };
    return group;
  }
  /** The Crystal Forge: a round brick kiln with a glowing mouth, a crystal on top, a chimney that smokes, an anvil and logs. */
  function crystalForge(theme: Theme = base) {
    const group = new THREE.Group(),
      body = new THREE.Group();
    const plain = theme === base;
    const brick = material(plain ? "#94503d" : theme.buildings.plank),
      iron = ironOf(theme);
    part(
      body,
      roughen(new THREE.CylinderGeometry(0.46, 0.5, 0.36, 12), 0.025),
      material(theme.buildings.stone),
      [0, 0.18, 0],
    );
    part(body, roughen(new THREE.SphereGeometry(0.46, 14, 10, 0, TAU, 0, Math.PI / 2), 0.03), brick, [0, 0.36, 0]);
    part(body, new THREE.TorusGeometry(0.47, 0.03, 6, 28), iron, [0, 0.37, 0], [Math.PI / 2, 0, 0]);
    part(
      body,
      new THREE.TorusGeometry(0.19, 0.04, 6, 12, Math.PI),
      material(plain ? "#5a4f6e" : theme.buildings.stone),
      [0, 0.01, 0.5],
    );
    part(body, new THREE.CylinderGeometry(0.09, 0.11, 0.5, 10), brick, [0.2, 0.86, -0.16]);
    part(body, new THREE.CylinderGeometry(0.13, 0.13, 0.05, 10), iron, [0.2, 1.12, -0.16]);
    part(body, new THREE.OctahedronGeometry(0.1, 0), crystalOf(theme), [-0.12, 0.88, 0.08]).scale.y = 1.8;
    part(body, new THREE.BoxGeometry(0.09, 0.12, 0.08), iron, [-0.5, 0.06, 0.32]);
    part(body, new THREE.BoxGeometry(0.22, 0.06, 0.1), iron, [-0.5, 0.15, 0.32]);
    part(body, new THREE.ConeGeometry(0.04, 0.1, 6), iron, [-0.65, 0.15, 0.32], [0, 0, Math.PI / 2]);
    part(
      body,
      new THREE.OctahedronGeometry(0.05, 0),
      material("#ff9a4f", { emissive: "#ff9a4f", emissiveIntensity: 2.2 }),
      [-0.48, 0.22, 0.32],
    );
    const wood = material(theme.buildings.wood);
    for (const [x, y, z] of [
      [0.48, 0.05, 0.28],
      [0.48, 0.05, 0.16],
      [0.48, 0.13, 0.22],
    ] as const)
      part(body, new THREE.CylinderGeometry(0.05, 0.05, 0.24, 8), wood, [x, y, z], [0, 0, Math.PI / 2]);
    group.add(bake(body));
    part(
      group,
      new THREE.CircleGeometry(0.17, 14, 0, Math.PI),
      flat(plain ? "#d9a8ff" : theme.crystal.light),
      [0, 0.01, 0.497],
    );
    const light = at(new THREE.PointLight(theme.crystal.light, 2.5, 3, 1.8), 0, 0.25, 0.7);
    group.add(light);
    const puffs = smoke(group, plain ? "#e2c8ff" : theme.crystal.light, [0.2, 1.18, -0.16]);
    buildingDecor(group, theme, 0.82, 0.4);
    const phase = random() * 10;
    group.userData.tick = (time: number) => {
      puffs(time + phase);
      light.intensity = 2.5 + Math.sin(time * 4 + phase) * 0.5;
    };
    return group;
  }
  function strongbox(theme: Theme = base) {
    const group = new THREE.Group();
    group.add(
      at(mesh(new THREE.BoxGeometry(0.56, 0.32, 0.38), material(theme.buildings.plank), { receive: true }), 0, 0.16, 0),
    );
    const lid = at(
      mesh(
        new THREE.CylinderGeometry(0.19, 0.19, 0.56, 12, 1, false, 0, Math.PI),
        material(theme === base ? "#c98a4f" : theme.buildings.wood),
      ),
      0,
      0.32,
      0,
    );
    lid.rotation.z = Math.PI / 2;
    group.add(lid);
    const bands = theme === base ? material("#6f7f92", { metalness: 0.8 }) : metalOf(theme);
    for (const x of [-0.17, 0.17]) group.add(at(mesh(new THREE.BoxGeometry(0.06, 0.34, 0.4), bands), x, 0.17, 0));
    group.add(at(mesh(new THREE.BoxGeometry(0.1, 0.12, 0.04), gold()), 0, 0.2, 0.2));
    buildingDecor(group, theme, 0.52, 0.3);
    return group;
  }
  function torch(): Torch {
    const group = new THREE.Group() as Torch;
    group.add(at(mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.8, 6), material("#5c4129")), 0, 0.4, 0));
    group.add(
      at(mesh(new THREE.CylinderGeometry(0.09, 0.06, 0.1, 8), material("#3a3346", { metalness: 0.6 })), 0, 0.82, 0),
    );
    const flame = at(
      mesh(new THREE.ConeGeometry(0.08, 0.26, 8), new THREE.MeshBasicMaterial({ color: "#ffb347" }), { cast: false }),
      0,
      0.98,
      0,
    );
    const light = at(new THREE.PointLight("#ffa040", 3.2, 5, 1.8), 0, 1.05, 0);
    group.add(flame, light);
    group.userData = { flame, light, seed: random() * 10 };
    return group;
  }
  function crown() {
    const group = new THREE.Group();
    const metal = material("#ffc94a", {
      metalness: 0.95,
      emissive: "#8a5a00",
      emissiveIntensity: 0.6,
      side: THREE.DoubleSide,
    });
    group.add(mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 14, 1, true), metal));
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2;
      group.add(
        at(mesh(new THREE.ConeGeometry(0.06, 0.18, 6), metal), Math.cos(angle) * 0.19, 0.14, Math.sin(angle) * 0.19),
      );
    }
    group.add(
      at(
        mesh(new THREE.OctahedronGeometry(0.06, 0), material("#e05a4f", { emissive: "#c02a1a", emissiveIntensity: 1 })),
        0,
        0.02,
        0.2,
      ),
    );
    return group;
  }
  /** The stone base a hero stands on, with the ring of its power. */
  function pedestal(): Pedestal {
    const group = new THREE.Group() as Pedestal;
    group.add(
      at(
        mesh(roughen(new THREE.CylinderGeometry(0.46, 0.52, 0.14, 14), 0.02), material("#3a2d57"), { receive: true }),
        0,
        0.07,
        0,
      ),
    );
    const track = at(
      mesh(
        new THREE.RingGeometry(0.5, 0.62, 48),
        new THREE.MeshBasicMaterial({ color: "#2a1f3d", side: THREE.DoubleSide }),
        { cast: false },
      ),
      0,
      0.15,
      0,
    );
    track.rotation.x = -Math.PI / 2;
    const ringMaterial = new THREE.MeshBasicMaterial({ color: "#5be0a0", side: THREE.DoubleSide });
    const ring = at(mesh(new THREE.RingGeometry(0.5, 0.62, 48), ringMaterial, { cast: false }), 0, 0.155, 0);
    ring.rotation.x = -Math.PI / 2;
    group.add(track, ring, hitArea(0.62, 1.9));
    group.userData = { ring, ringMaterial, steps: -1, state: "" };
    return group;
  }
  function rat(theme: Theme = base) {
    const group = new THREE.Group();
    const grey = material("#8a8698");
    const body = at(mesh(new THREE.CapsuleGeometry(0.11, 0.18, 4, 8), grey), 0, 0.12, 0);
    body.rotation.x = Math.PI / 2;
    const head = at(mesh(new THREE.ConeGeometry(0.09, 0.18, 8), grey), 0, 0.13, 0.25);
    head.rotation.x = Math.PI / 2;
    const tail = at(mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.34, 5), material("#e8a0b0")), 0, 0.16, -0.28);
    tail.rotation.x = Math.PI / 2.4;
    group.add(body, head, tail);
    if (theme.rats === "helmet")
      group.add(
        at(halfSphere(0.085, material("#2b1f26", { emissive: "#ff5a00", emissiveIntensity: 0.15 })), 0, 0.17, 0.2),
      );
    if (theme.rats === "scarf")
      group.add(at(mesh(new THREE.TorusGeometry(0.09, 0.028, 6, 14), material("#e05a4f")), 0, 0.13, 0.15));
    if (theme.rats === "leaf") {
      const leaf = at(mesh(new THREE.SphereGeometry(0.07, 8, 6), material("#3bb37f")), 0, 0.24, -0.02);
      leaf.scale.set(1, 0.3, 1.7);
      group.add(leaf);
    }
    return group;
  }
  function raidSack(theme: Theme = base) {
    const group = new THREE.Group();
    const bag = at(mesh(new THREE.SphereGeometry(0.18, 10, 8), material("#a8794a")), 0, 0.2, 0);
    bag.scale.set(1, 1.15, 1);
    const tie = at(
      mesh(
        new THREE.TorusGeometry(0.07, 0.025, 6, 10),
        theme.trim.color ? material(theme.trim.color, glowOf(theme)) : material("#5c4129"),
      ),
      0,
      0.38,
      0,
    );
    tie.rotation.x = Math.PI / 2;
    group.add(bag, tie);
    return group;
  }
  /** A boulder rolling over the bridge: a cave-in on its way. */
  function boulder() {
    const group = new THREE.Group();
    group.add(at(mesh(roughen(new THREE.DodecahedronGeometry(0.2, 1), 0.04), material("#6d6478")), 0, 0.2, 0));
    return group;
  }
  /** The tunnel troll: a big grey-green brute with a club. */
  function troll() {
    const group = new THREE.Group();
    const hide = material("#8fae86");
    const dark = material("#6f8f6a");
    const body = at(mesh(new THREE.CapsuleGeometry(0.42, 0.5, 6, 12), hide), 0, 0.78, 0);
    const belly = at(mesh(new THREE.SphereGeometry(0.36, 12, 10), dark), 0, 0.62, 0.16);
    const head = at(mesh(new THREE.SphereGeometry(0.3, 14, 12), hide), 0, 1.46, 0.05);
    const brow = at(mesh(new THREE.BoxGeometry(0.42, 0.08, 0.16), dark), 0, 1.56, 0.24);
    const eyes = [-0.1, 0.1].map((x) =>
      at(
        mesh(
          new THREE.SphereGeometry(0.04, 8, 6),
          material("#f2c14e", { emissive: "#a07a10", emissiveIntensity: 0.8 }),
        ),
        x,
        1.48,
        0.3,
      ),
    );
    const tusks = [-0.08, 0.08].map((x) =>
      at(mesh(new THREE.ConeGeometry(0.025, 0.12, 6), material("#fffaf2")), x, 1.32, 0.3),
    );
    const armL = at(mesh(new THREE.CapsuleGeometry(0.1, 0.45, 4, 8), hide), -0.5, 0.95, 0);
    armL.rotation.z = 0.5;
    const armR = at(mesh(new THREE.CapsuleGeometry(0.1, 0.45, 4, 8), hide), 0.5, 1.0, 0.05);
    armR.rotation.z = -0.9;
    const club = at(mesh(new THREE.CylinderGeometry(0.06, 0.14, 0.9, 8), material("#8a5a35")), 0.78, 1.38, 0.05);
    club.rotation.z = -0.6;
    const legs = [-0.2, 0.2].map((x) => at(mesh(new THREE.CapsuleGeometry(0.13, 0.25, 4, 8), dark), x, 0.22, 0));
    group.add(body, belly, head, brow, ...eyes, ...tusks, armL, armR, club, ...legs, hitArea(0.7, 2));
    return group;
  }
  /** Fallen rocks over a building a cave-in disabled. */
  function rubble() {
    const group = new THREE.Group();
    const stone = material("#5a5266");
    const rocks: Array<[number, number, number, number]> = [
      [0, 0.35, 0, 0.32],
      [0.3, 0.2, 0.2, 0.22],
      [-0.28, 0.18, 0.15, 0.2],
      [0.05, 0.15, -0.3, 0.18],
    ];
    for (const [x, y, z, radius] of rocks)
      group.add(at(mesh(roughen(new THREE.DodecahedronGeometry(radius, 0), 0.03), stone), x, y, z));
    return group;
  }
  /** A trap set in a mine, by setting: 0 a Jaw trap, 1 a puddle of glue, 2 a tangle of brambles. */
  function trap(setting: number) {
    const group = new THREE.Group();
    if (setting === 1) {
      const goo = material("#c9d64a", { emissive: "#4a5a00", emissiveIntensity: 0.3 });
      const pool = at(mesh(new THREE.SphereGeometry(0.32, 16, 8), goo, { receive: true }), 0, 0.02, 0);
      pool.scale.set(1, 0.16, 0.78);
      const shine = at(
        mesh(new THREE.SphereGeometry(0.08, 10, 6), material("#eef7a0"), { cast: false }),
        -0.1,
        0.065,
        -0.06,
      );
      shine.scale.set(1.4, 0.2, 0.6);
      group.add(pool, shine);
      for (const [x, z, radius] of [
        [0.28, 0.12, 0.07],
        [-0.26, 0.16, 0.06],
        [0.08, -0.25, 0.05],
      ] as const)
        group.add(at(mesh(new THREE.SphereGeometry(radius, 8, 6), goo), x, 0.03, z));
      for (const [x, z] of [
        [0.1, 0.08],
        [-0.05, 0.14],
      ] as const)
        group.add(
          at(
            mesh(new THREE.SphereGeometry(0.035, 8, 6), material("#f4ffb0", { roughness: 0.1 }), { cast: false }),
            x,
            0.07,
            z,
          ),
        );
    } else if (setting === 2) {
      const stem = material("#6b8f3a");
      const thorn = material("#efe6cf");
      for (let i = 0; i < 3; i++) {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.34, 0.03, 0.02),
          new THREE.Vector3(-0.14, 0.26, -0.04),
          new THREE.Vector3(0.08, 0.1, 0.05),
          new THREE.Vector3(0.32, 0.22, -0.02),
        ]);
        const branch = new THREE.Group();
        branch.add(mesh(new THREE.TubeGeometry(curve, 16, 0.032, 6), stem));
        for (let j = 1; j < 8; j++) {
          const point = curve.getPointAt(j / 8);
          const spike = at(mesh(new THREE.ConeGeometry(0.016, 0.08, 5), thorn), point.x, point.y + 0.03, point.z);
          spike.rotation.z = (j % 2 ? 1 : -1) * 0.7;
          branch.add(spike);
        }
        const berry = curve.getPointAt(0.55);
        branch.add(
          at(
            mesh(
              new THREE.SphereGeometry(0.045, 8, 6),
              material("#b8325a", { emissive: "#5a0a20", emissiveIntensity: 0.4 }),
            ),
            berry.x,
            berry.y + 0.05,
            berry.z,
          ),
        );
        branch.rotation.y = (i * Math.PI) / 3;
        group.add(branch);
      }
    } else {
      const steel = material("#9fb3c8", { metalness: 0.7 });
      group.add(
        at(
          mesh(new THREE.CylinderGeometry(0.27, 0.29, 0.04, 16), material("#6f7f92", { metalness: 0.6 }), {
            receive: true,
          }),
          0,
          0.02,
          0,
        ),
      );
      for (const side of [-1, 1]) {
        const jaw = new THREE.Group();
        jaw.add(mesh(new THREE.TorusGeometry(0.24, 0.03, 6, 18, Math.PI), steel));
        for (let i = 1; i < 7; i++) {
          const angle = (i * Math.PI) / 7;
          const tooth = at(
            mesh(new THREE.ConeGeometry(0.025, 0.09, 5), steel),
            Math.cos(angle) * 0.2,
            Math.sin(angle) * 0.2,
            0,
          );
          tooth.rotation.z = angle + Math.PI / 2;
          jaw.add(tooth);
        }
        jaw.position.y = 0.04;
        jaw.rotation.x = side * 0.6;
        group.add(jaw);
      }
      group.add(
        at(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 12), material("#f2c14e", { metalness: 0.6 })), 0, 0.05, 0),
      );
    }
    return group;
  }
  /** A Guard post: a small lookout on stilts, with a lantern and a spear that taps the intruders. */
  function guardPost(theme: Theme = base) {
    const group = new THREE.Group();
    const wood = material(theme.buildings.wood),
      plank = material(theme.buildings.plank);
    for (const [x, z] of [
      [-0.18, -0.18],
      [0.18, -0.18],
      [-0.18, 0.18],
      [0.18, 0.18],
    ] as const)
      group.add(at(mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.72, 6), wood), x, 0.36, z));
    group.add(at(mesh(new THREE.BoxGeometry(0.5, 0.06, 0.5), plank, { receive: true }), 0, 0.73, 0));
    for (const [x, z] of [
      [-0.21, -0.21],
      [0.21, -0.21],
      [-0.21, 0.21],
      [0.21, 0.21],
    ] as const)
      group.add(at(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.36, 5), wood), x, 0.94, z));
    const roof = at(mesh(new THREE.ConeGeometry(0.4, 0.3, 4), material("#3a6f9a")), 0, 1.26, 0);
    roof.rotation.y = Math.PI / 4;
    group.add(roof);
    const lanternMaterial = new THREE.MeshBasicMaterial({ color: "#9fe0ff" });
    const light = at(new THREE.PointLight("#7fd3ff", 1.2, 2.4, 1.8), 0, 0.95, 0);
    group.add(at(mesh(new THREE.SphereGeometry(0.07, 10, 8), lanternMaterial, { cast: false }), 0, 0.98, 0), light);
    // The spear leans out of the lookout; it jabs when the post taps.
    const spear = new THREE.Group();
    spear.add(at(mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.8, 5), wood), 0, 0.4, 0));
    spear.add(at(mesh(new THREE.ConeGeometry(0.04, 0.14, 6), material("#dfe8f2", { metalness: 0.8 })), 0, 0.86, 0));
    spear.position.set(0.16, 0.76, 0.12);
    spear.rotation.x = 0.7;
    group.add(spear);
    buildingDecor(group, theme, 1.4, 0.3);
    group.userData = { spear, lanternMaterial, light };
    return group;
  }
  function ferret(theme: Theme = base) {
    const group = new THREE.Group();
    const body = at(mesh(new THREE.CapsuleGeometry(0.09, 0.34, 4, 8), material("#f4efe6")), 0, 0.12, 0);
    body.rotation.x = Math.PI / 2;
    group.add(body, at(mesh(new THREE.SphereGeometry(0.085, 10, 8), material("#8a5a35")), 0, 0.14, 0.27));
    if (theme.trim.color)
      group.add(
        at(mesh(new THREE.TorusGeometry(0.09, 0.03, 6, 14), material(theme.trim.color, glowOf(theme))), 0, 0.14, 0.2),
      );
    return group;
  }

  return {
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
    troll,
    rubble,
    trap,
    guardPost,
    ferret,
  };
}
