import type * as THREE from "three";
import type { ArenaState } from "./arenaState.ts";
import { disposeObject } from "./dispose.ts";
import type { Kit } from "./models.ts";
import type { TagLayer } from "./tags.ts";

// The troll in the tunnel: it stands in the middle of the bridge while it is
// out, its health in a tag over it; a tap makes it reel.

export class BridgeTroll {
  private readonly model: THREE.Group;
  private readonly tag: HTMLElement;
  /** A tap's reel, from 1 down to 0. */
  private hit = 0;

  /** `spot`: the middle of the bridge, where it stands. */
  constructor(
    private readonly kit: Kit,
    scene: THREE.Scene,
    private readonly spot: THREE.Vector3,
    private readonly tags: TagLayer,
  ) {
    this.model = kit.troll();
    this.model.visible = false;
    scene.add(this.model);
    this.tag = document.createElement("span");
    this.tag.className = "arena-tag troll";
  }

  /** Whether a ray (a tap) goes through the troll, while it stands. */
  isUnder(raycaster: THREE.Raycaster): boolean {
    return this.model.visible && raycaster.intersectObject(this.model, true).length > 0;
  }

  /** A tap reaches it: it reels. */
  strike() {
    this.hit = 1;
  }

  /** It stands while it is out, and sways; a hit makes it reel. */
  animate(troll: ArenaState["troll"], time: number, delta: number, reduced: boolean) {
    this.model.visible = !!troll;
    if (!troll) {
      if (this.tag.isConnected) this.tag.remove();
      return;
    }
    if (!this.tag.isConnected) this.tags.attach(this.tag);
    this.model.position.set(this.spot.x, this.spot.y + 0.05, this.spot.z);
    this.model.scale.setScalar(1.15);
    this.hit = Math.max(0, this.hit - delta * 4);
    this.model.rotation.z = reduced ? 0 : Math.sin(time * 1.6) * 0.04 + this.hit * 0.25;
    this.tag.textContent = troll.label;
    this.tags.pin(this.model, 2.1, this.tag);
  }

  /** Takes the troll out of the scene, frees it, and takes its tag off. */
  dispose() {
    this.model.removeFromParent();
    disposeObject(this.model, this.kit.shared);
    this.tag.remove();
  }
}
