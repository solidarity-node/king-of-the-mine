import type * as THREE from "three";
import type { Character } from "./characters.ts";

// The gestures of the shop, played on a mascot: it dances, laughs,
// stomps, shivers, waves or raises a fist. The arena and the fitting room of
// the shop (Showcase) play them the same way.

/** Where a mascot stands at rest: x and z on its island, and its turn about the vertical axis. */
export interface Rest {
  x: number;
  z: number;
  rotationY: number;
}

/** The gestures during which a slime squashes and stretches, and its jelly sways livelier. */
const SQUASHING = new Set(["dance", "laugh", "stomp"]);

/** Whether `gesture` squashes a slime, and sways its jelly livelier. */
export function squashes(gesture: string | null | undefined): boolean {
  return !!gesture && SQUASHING.has(gesture);
}

/** The turn of each mascot's left arm at rest, read before a wave first lifts it. */
const leftArmRest = new WeakMap<THREE.Object3D, number>();

/**
 * Puts a mascot back at rest at its spot (a flying one keeps its height),
 * then plays `gesture` on it, or none when null. Returns whether the gesture
 * moved it: an unknown gesture, or a wave without a left arm, leaves it at
 * rest.
 */
export function playGesture(miner: Character, rest: Rest, gesture: string | null, time: number): boolean {
  const { armL, armR, squish, flying } = miner.userData;
  if (armL && !leftArmRest.has(armL)) leftArmRest.set(armL, armL.rotation.z);
  if (!flying) miner.position.y = 0.3;
  miner.position.x = rest.x;
  miner.position.z = rest.z;
  miner.rotation.y = rest.rotationY;
  if (armL) armL.rotation.z = leftArmRest.get(armL)!;
  squish?.scale.set(1, 1, 1);
  if (!gesture) return false;
  // A slime squashes and stretches as it moves.
  if (squish && squashes(gesture)) {
    const squash = Math.abs(Math.sin(time * (gesture === "laugh" ? 16 : 9)));
    squish.scale.set(1 + squash * 0.1, 1 - squash * 0.16, 1 + squash * 0.1);
  }
  if (gesture === "dance") {
    miner.rotation.y = rest.rotationY + Math.sin(time * 9) * 0.7;
    miner.position.y += Math.abs(Math.sin(time * 9)) * 0.18;
  } else if (gesture === "laugh") miner.position.y += Math.abs(Math.sin(time * 16)) * 0.1;
  else if (gesture === "stomp") miner.position.y += Math.abs(Math.sin(time * 6)) * 0.35;
  else if (gesture === "shiver") miner.position.x = rest.x + Math.sin(time * 45) * 0.04;
  else if (gesture === "wave" && armL) armL.rotation.z = -2.5 + Math.sin(time * 10) * 0.35;
  else if (gesture === "fist") {
    if (armR) armR.rotation.x = -3.0;
    miner.position.y += Math.abs(Math.sin(time * 5)) * 0.12;
  } else return false;
  return true;
}
