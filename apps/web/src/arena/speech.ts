import * as THREE from "three";
import type { SideState } from "./arenaState.ts";
import type { TagLayer } from "./tags.ts";

// What a player says (an emote), in a bubble over their mascot: theirs over
// their island, mine over my miner. The bubble pops in with each new phrase
// and follows the mascot frame after frame. Mine stands over my miner's
// head (over the crown, when I lead, it hides it a moment); theirs stands
// beside their miner's face, since their island stands right under the
// scores and leaves no room above it.

/** Where a bubble stands: over the head, or beside the face. */
export type Placement = "above" | "beside";

/** The room between the head and the tip of a bubble over it, in miner sizes. */
const GAP = 0.1;
/** Where the tip of a bubble beside the face stands, as a share of the miner's height. */
const FACE = 0.8;

export class SpeechBubble {
  private readonly element = document.createElement("span");
  private readonly name = document.createElement("small");
  private readonly text = document.createTextNode("");
  private key = "";
  private readonly box = new THREE.Box3();
  private readonly point = new THREE.Vector3();
  /** The miner last measured, and the top of its model over its feet, in world units. */
  private measured: THREE.Object3D | null = null;
  private top = 0;

  /** `mine`: the bubble of the viewpoint's mascot, in its own colour. */
  constructor(
    private readonly tags: TagLayer,
    mine: boolean,
    private readonly placement: Placement,
  ) {
    this.element.className = `arena-say ${placement}${mine ? " mine" : ""}`;
    this.element.append(this.name, this.text);
  }

  /** Shows `saying` by `miner`, `size` its scale, or takes the bubble off when there is nothing to say. */
  animate(saying: SideState["saying"], miner: THREE.Object3D | null, size: number) {
    if (!saying || !miner) {
      this.element.remove();
      this.key = "";
      return;
    }
    if (saying.key !== this.key) {
      this.key = saying.key;
      // Text only: a player's name is never read as HTML.
      this.name.textContent = saying.name;
      this.text.textContent = saying.text;
      // Put back over the arena, the bubble pops in again.
      this.element.remove();
    }
    if (!this.element.isConnected) this.tags.attach(this.element);
    // Mascots differ in height: each is measured once, when it first speaks.
    if (miner !== this.measured) {
      this.measured = miner;
      miner.updateWorldMatrix(true, true);
      this.top = this.box.setFromObject(miner).max.y - miner.getWorldPosition(this.point).y;
    }
    this.tags.pin(miner, this.placement === "above" ? this.top + size * GAP : this.top * FACE, this.element);
  }

  dispose() {
    this.element.remove();
  }
}
