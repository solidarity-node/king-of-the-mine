import * as THREE from "three";

// The shape of the Gem Slime (characters.ts): a gumdrop of jelly that sways
// and breathes.
export type Profile = THREE.Vector2[];
/** A gumdrop of jelly turned on a lathe, with a lip where it pools on the ground; its profile is kept to place things on it. */
export function gumdrop(h: number, w: number, flare: number): { geo: THREE.LatheGeometry; profile: Profile } {
  const ctrl: Array<[number, number]> = [
    [w, 0],
    [flare, 0.035],
    [w * 1.03, 0.1],
    [w, 0.24],
    [w * 0.93, 0.4],
    [w * 0.8, 0.57],
    [w * 0.6, 0.73],
    [w * 0.36, 0.86],
    [w * 0.13, 0.95],
    [0, 0.975],
  ];
  const curve = new THREE.SplineCurve(ctrl.map(([r, y]) => new THREE.Vector2(r, y * h)));
  const profile = [new THREE.Vector2(0, 0), ...curve.getPoints(40)];
  return { geo: new THREE.LatheGeometry(profile, 48), profile };
}
/** The radius of the jelly at height y. */
export function radiusAt(profile: Profile, y: number) {
  for (let i = 2; i < profile.length; i++) {
    const a = profile[i - 1]!,
      b = profile[i]!;
    if (b.y >= y) return a.x + ((b.x - a.x) * (y - a.y)) / Math.max(1e-6, b.y - a.y);
  }
  return 0;
}
/** A point on the jelly at height y, `angle` from the front, `out` above its surface. */
export function surf(profile: Profile, y: number, angle: number, out = 0) {
  const r = radiusAt(profile, y) + out;
  return new THREE.Vector3(Math.sin(angle) * r, y, Math.cos(angle) * r);
}
/** Sways and breathes the jelly's vertices, and moves what sits on it (its riders) the same way. */
export function wobbler(geo: THREE.BufferGeometry, amp: number) {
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
