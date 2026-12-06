import * as THREE from "three";
import type { Kit } from "./models.ts";
import type { Theme } from "./themes.ts";

// What flies from the crystal at a tap: a handful of gems (or embers,
// snowflakes, leaves: the skin of the burst) that fly up, turn over
// and fall. They all draw with the kit's shared shape and material, so a
// gem that lands leaves nothing to free.

/** How a burst flies. */
export interface BurstStyle {
  /** Gems per tap. */
  count: number;
  /** How long a gem flies, in seconds. */
  life: number;
  /** How fast a gem turns over, in radians a second. */
  spin: number;
  /** A gem's speed out from the crystal: from `spread` up to `spread + spreadRange`. */
  spread: number;
  spreadRange: number;
  /** A gem's speed up: from `rise` up to `rise + riseRange`. */
  rise: number;
  riseRange: number;
}

interface Gem {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  life: number;
}

/** The pull that brings the gems down, in world units a second squared. */
const GRAVITY = 9.8;

export class GemBursts {
  private readonly gems: Gem[] = [];

  /** `random` draws the gems' ways: the kit's seeded one in the arena. */
  constructor(
    private readonly scene: THREE.Scene,
    private readonly kit: Kit,
    private readonly style: BurstStyle,
    private readonly random: () => number,
  ) {}

  /** A burst from `origin`, in the skin `theme`. */
  spawn(origin: THREE.Vector3, theme: Theme) {
    const { geometry, material } = this.kit.burst(theme);
    const { count, life, spread, spreadRange, rise, riseRange } = this.style;
    for (let i = 0; i < count; i++) {
      const mesh = this.kit.mesh(geometry, material, { cast: false });
      mesh.position.copy(origin);
      const angle = this.random() * Math.PI * 2;
      const velocity = new THREE.Vector3(
        Math.cos(angle) * (spread + this.random() * spreadRange),
        rise + this.random() * riseRange,
        Math.sin(angle) * (spread + this.random() * spreadRange),
      );
      this.scene.add(mesh);
      this.gems.push({ mesh, velocity, life });
    }
  }

  /** The gems fly on by `delta` seconds; the ones that landed leave the scene. */
  tick(delta: number) {
    for (let i = this.gems.length - 1; i >= 0; i--) {
      const gem = this.gems[i]!;
      gem.velocity.y -= GRAVITY * delta;
      gem.mesh.position.addScaledVector(gem.velocity, delta);
      gem.mesh.rotation.x += delta * this.style.spin;
      gem.life -= delta;
      if (gem.life <= 0) {
        gem.mesh.removeFromParent();
        this.gems.splice(i, 1);
      }
    }
  }

  /** Takes every gem in flight out of the scene. */
  clear() {
    for (const gem of this.gems) gem.mesh.removeFromParent();
    this.gems.length = 0;
  }
}
