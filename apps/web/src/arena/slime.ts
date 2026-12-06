import * as THREE from "three";

// The shape of the Gem Slime (characters.ts): a gumdrop of jelly that sways
// and breathes.
export type Profile = THREE.Vector2[];
/** A gumdrop of jelly turned on a lathe, with a lip where it pools on the ground; its profile is kept to place things on it. */
export function gumdrop(
  height: number,
  width: number,
  flare: number,
): { geometry: THREE.LatheGeometry; profile: Profile } {
  const controlPoints: Array<[number, number]> = [
    [width, 0],
    [flare, 0.035],
    [width * 1.03, 0.1],
    [width, 0.24],
    [width * 0.93, 0.4],
    [width * 0.8, 0.57],
    [width * 0.6, 0.73],
    [width * 0.36, 0.86],
    [width * 0.13, 0.95],
    [0, 0.975],
  ];
  const curve = new THREE.SplineCurve(controlPoints.map(([radius, y]) => new THREE.Vector2(radius, y * height)));
  const profile = [new THREE.Vector2(0, 0), ...curve.getPoints(40)];
  return { geometry: new THREE.LatheGeometry(profile, 48), profile };
}
/** The radius of the jelly at height y. */
export function radiusAt(profile: Profile, y: number) {
  for (let i = 2; i < profile.length; i++) {
    const below = profile[i - 1]!,
      above = profile[i]!;
    if (above.y >= y) return below.x + ((above.x - below.x) * (y - below.y)) / Math.max(1e-6, above.y - below.y);
  }
  return 0;
}
/** A point on the jelly at height y, `angle` from the front, `out` above its surface. */
export function surf(profile: Profile, y: number, angle: number, out = 0) {
  const radius = radiusAt(profile, y) + out;
  return new THREE.Vector3(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
}
/** Sways and breathes the jelly's vertices, and moves what sits on it (its riders) the same way. */
export function wobbler(geometry: THREE.BufferGeometry, amplitude: number) {
  const positions = geometry.attributes.position as THREE.BufferAttribute;
  const rest = Float32Array.from(positions.array as Float32Array);
  const riders: Array<{ object: THREE.Object3D; base: THREE.Vector3 }> = [];
  const move = (x: number, y: number, z: number, time: number, lively: number, out: THREE.Vector3) => {
    const sway = Math.sin(time * 2.6 - y * 2.5) * amplitude * y * lively;
    const breathe = 1 + Math.sin(time * 3.4 + y * 1.5) * amplitude * 0.5 * Math.min(1, y * 2) * lively;
    out.set(x * breathe + sway, y * (2 - breathe), z * breathe);
  };
  const point = new THREE.Vector3();
  return {
    ride<T extends THREE.Object3D>(object: T): T {
      riders.push({ object, base: object.position.clone() });
      return object;
    },
    tick(time: number, lively: number) {
      for (let i = 0; i < positions.count; i++) {
        move(rest[3 * i]!, rest[3 * i + 1]!, rest[3 * i + 2]!, time, lively, point);
        positions.setXYZ(i, point.x, point.y, point.z);
      }
      positions.needsUpdate = true;
      for (const rider of riders) move(rider.base.x, rider.base.y, rider.base.z, time, lively, rider.object.position);
    },
  };
}
