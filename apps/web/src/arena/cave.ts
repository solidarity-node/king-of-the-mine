import * as THREE from "three";
import type { Kit } from "./models.ts";

// The cave around the islands: its dark air and fog, its lights (the sky's
// glow, a warm sun that casts the shadows, a violet light from behind), the
// dust in the air and the far stalactites. The lights are strong: the scene
// is drawn without tone mapping, its colours as painted (look.ts).

/** A coordinate of a mote of dust, by its axis (0 x, 1 y, 2 z): across the cave, from the floor up, from near to far. */
function dustCoordinate(axis: number, random: () => number): number {
  if (axis === 0) return (random() - 0.5) * 20;
  if (axis === 1) return random() * 10 - 2;
  return random() * -20 + 6;
}

/** The air of the cave, and of its fog. */
const CAVE_AIR = "#1a1029";

export class Cave {
  private readonly dust: THREE.Points;

  constructor(kit: Kit, scene: THREE.Scene) {
    scene.background = new THREE.Color(CAVE_AIR);
    scene.fog = new THREE.Fog(CAVE_AIR, 17, 38);
    scene.add(new THREE.HemisphereLight("#9a86e0", "#140b22", 1.7));
    const sun = new THREE.DirectionalLight("#ffe2b8", 2.6);
    sun.position.set(-6, 12, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 45 });
    sun.shadow.bias = -0.0008;
    scene.add(sun);
    const rim = new THREE.DirectionalLight("#8f5bd6", 1);
    rim.position.set(6, 4, -10);
    scene.add(rim);

    const random = kit.random;
    this.dust = new THREE.Points(
      new THREE.BufferGeometry().setAttribute(
        "position",
        new THREE.Float32BufferAttribute(
          Array.from({ length: 220 * 3 }, (_, i) => dustCoordinate(i % 3, random)),
          3,
        ),
      ),
      new THREE.PointsMaterial({
        color: "#c9a6ff",
        size: 0.06,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    scene.add(this.dust);
    for (let i = 0; i < 14; i++) {
      const height = 2 + random() * 4;
      const stalactite = kit.mesh(new THREE.ConeGeometry(0.4 + random() * 0.6, height, 6), kit.material("#120b1e"), {
        cast: false,
      });
      stalactite.rotation.x = Math.PI;
      stalactite.position.set((random() - 0.5) * 28, 10 - height / 2 + random(), -16 - random() * 6);
      scene.add(stalactite);
    }
  }

  /** The dust rises slowly, by `delta` seconds, and comes back from below. */
  rise(delta: number) {
    const positions = this.dust.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < positions.count; i++) {
      let y = positions.getY(i) + delta * 0.15;
      if (y > 8) y = -2;
      positions.setY(i, y);
    }
    positions.needsUpdate = true;
  }
}
