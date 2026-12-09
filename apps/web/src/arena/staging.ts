import * as THREE from "three";

// The staging of the arena, in world units: where the two islands float,
// the bridge between them, the camera, and where everything stands on each
// island. The camera stands low behind my island, over my shoulder: my
// island fills the bottom of the screen, theirs faces me across the bridge.

/** A spot on an island: x, z, and a turn about the vertical axis, in radians. */
export type Spot = [number, number, number?];

export interface Layout {
  crystal: Spot;
  crystalScale: number;
  hoard: Spot;
  /** The hoard's radius, its height, and how many gems and coins it heaps. */
  hoardSize: [number, number, number];
  miner: Spot;
  minerScale: number;
  /** Where the miner's swing starts, in seconds: the two miners do not strike together. */
  minerSwingDelay: number;
  heroes: Spot[];
  heroScale: number;
  prospector: Spot[];
  shaft: Spot[];
  forge: Spot[];
  box: Spot[];
  /** The Guard posts, at the island's rim. */
  guard: Spot[];
  torches: Spot[];
  /** Where the bridge meets the island: intruders come in and thieves go out there. */
  exit: Spot;
  /** The two bends of a thief's way from the hoard to the bridge. */
  thiefPath: [Spot, Spot];
  intruderScale: number;
  /**
   * Where the props of the shop stand: the low one of the front slot
   * and the tall one of the back slot, at the rim, clear of the intruders'
   * ways, the bridge, the buildings, the Guard posts and the heroes' rings,
   * where they hide nothing that can be tapped.
   */
  front: Spot;
  back: Spot;
  propScale: number;
}

export const MY_LAYOUT: Layout = {
  crystal: [2.05, 1.35],
  crystalScale: 1.15,
  hoard: [0.05, -1.2],
  hoardSize: [1.0, 1.1, 240],
  miner: [0.85, 1.85, 0.9],
  minerScale: 1.3,
  minerSwingDelay: 0,
  heroes: [
    [-0.95, 1.25, 0.2],
    [-2.1, 0.35, 0.4],
    [-1.35, -0.85, 0.3],
  ],
  heroScale: 1.2,
  prospector: [
    [-3.15, -0.55, 0.6],
    [-2.6, -1.85, 0.5],
    [-1.6, -2.75, 0.3],
    [-2.35, 1.95, 0.6],
    [-0.55, -2.3, 0.2],
  ],
  shaft: [
    [3.0, 0.2, -0.8],
    [2.85, -1.5, -0.5],
  ],
  forge: [[2.35, -0.6, -0.4]],
  box: [[1.7, -2.35, -0.4]],
  guard: [
    [0.25, -2.85, 0.1],
    [2.45, -2.25, -0.3],
    [3.0, 1.45, -0.6],
  ],
  torches: [
    [-0.85, -3.2],
    [-2.95, 1.0],
  ],
  exit: [1.0, -3.2],
  thiefPath: [
    [-0.2, 0.7],
    [0.9, -1.2],
  ],
  intruderScale: 1.35,
  // The front prop on the right, by the crystal; the back one on the far rim, left of the bridge.
  front: [2.55, 2.15, -0.3],
  back: [-1.25, -3.1, 0.1],
  propScale: 1,
};

export const THEIR_LAYOUT: Layout = {
  crystal: [0.7, -0.6],
  crystalScale: 0.8,
  hoard: [-0.9, -0.8],
  hoardSize: [0.8, 0.9, 180],
  miner: [0.1, -0.2, -0.4],
  minerScale: 1.3,
  minerSwingDelay: 1.3,
  heroes: [
    [-0.9, 1.4, 0.2],
    [0.4, 1.65, 0],
    [1.5, 1.0, -0.2],
  ],
  heroScale: 1.15,
  prospector: [
    [-1.8, 0.4, 0.5],
    [-1.9, -0.7, 0.2],
  ],
  shaft: [[1.8, -0.5, 0.3]],
  forge: [[1.0, -1.8, 0]],
  box: [[-0.6, -1.9, 0]],
  guard: [
    [-1.85, 1.35, 0.4],
    [2.1, 0.3, -0.4],
    [-0.2, 0.8, 0],
  ],
  torches: [[1.9, -1.6]],
  exit: [-0.7, 2.3],
  thiefPath: [
    [-1.7, 0.5],
    [-1.4, 1.8],
  ],
  intruderScale: 1.05,
  // Their front rim is lined with the heroes' rings and the bridge: both props stand at the back.
  front: [-0.2, -2.45, 0],
  back: [-1.4, -2.0, 0.3],
  propScale: 0.85,
};

/** An island of the arena: where it floats, its radius, its size, the colours of its top and of its rim, and what stands where on it. */
export interface IslandStage {
  at: THREE.Vector3;
  radius: number;
  /** The island and everything on it grow by this much: theirs is laid out small and stands about as big as mine. */
  scale: number;
  top: string;
  trim: string;
  layout: Layout;
}

/** My island, close up. */
export const MY_ISLAND: IslandStage = {
  at: new THREE.Vector3(0, 0, 1.4),
  radius: 3.4,
  scale: 1,
  top: "#54467c",
  trim: "#ffd86b",
  layout: MY_LAYOUT,
};

/** The opponent's island, across the bridge, facing me. */
export const THEIR_ISLAND: IslandStage = {
  at: new THREE.Vector3(0.9, 1.3, -11),
  radius: 2.6,
  scale: 1.3,
  top: "#5e3a58",
  trim: "#ff7a6b",
  layout: THEIR_LAYOUT,
};

/** The two ends of the rope bridge: at my island, at theirs. */
export const BRIDGE: [THREE.Vector3, THREE.Vector3] = [
  new THREE.Vector3(1.0, 0.32, -1.8),
  new THREE.Vector3(-0.01, 1.69, -8.01),
];
export const CAMERA = new THREE.Vector3(0.5, 8.9, 18.3);
export const LOOK_AT = new THREE.Vector3(0.5, 1.7, -0.69);
/** Half the horizontal field of view, as a tangent: keeps the island's width whatever the stage's shape. */
export const HALF_WIDTH = 0.19;
/** The least of the scene shown above and below its middle (tan of half the vertical view): about what a phone shows, on a laptop's wider arena. */
export const MIN_HALF_HEIGHT = 0.23;
/** How far above a sheet the foot of my crystal stays, in CSS pixels, while the scene slides up over it: room for the miner's feet. */
export const ABOVE_SHEET = 40;
/** The height the bar, the two scores and the lead take at the top of the arena, in CSS pixels (.arena-top in arena.css): the islands are framed under it, and the cave goes on behind it. */
export const TOP_ROOM = 140;

/** Stands `object` on `island` at `spot`, turned and scaled. */
export function placeOn<T extends THREE.Object3D>(
  island: THREE.Object3D,
  object: T,
  [x, z, rotationY = 0]: Spot,
  scale = 1,
): T {
  object.position.set(x, 0.3, z);
  object.rotation.y = rotationY;
  object.scale.multiplyScalar(scale);
  island.add(object);
  return object;
}
