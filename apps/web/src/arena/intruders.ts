import type * as THREE from "three";
import type { IntruderSpot } from "./arenaState.ts";
import { disposeObject } from "./dispose.ts";
import type { Kit } from "./models.ts";
import type { Layout } from "./staging.ts";
import type { TagLayer } from "./tags.ts";
import { themeOf } from "./themes.ts";

// The intruders in a mine: rats that eat, thieves
// that run to the bridge, traps and rocks. They come in and leave as the
// match says; in between they run about on their own, between two reads of
// the match. On my island the dots of the taps each still takes float over
// it, and a tap near one chases it.

/** An intruder on an island, and the dots of its taps over it (my island only). */
export interface Intruder {
  spot: IntruderSpot;
  model: THREE.Group;
  /** Its size on this island. */
  scale: number;
  pips: HTMLElement | null;
  /** A rat's next spot; a thief's start, by the hoard. */
  target: [number, number];
  /** A thief's progress, run on between two reads of the match. */
  progress: number;
  /** A tap's bounce, from 1 down to 0. */
  bump: number;
  /** Leaving: from 1 down to 0, then gone; 0 while it stays. */
  leaving: number;
}

/** How far from a tap an intruder still takes it, in pixels: a thumb's reach. */
const THUMB_REACH = 40;

/** Where the rocks of a cave-in fall around the building they stop, one after the other. */
const ROCKS_AROUND: Array<[number, number]> = [
  [-0.55, 0.5],
  [0.4, 0.55],
  [-0.6, -0.35],
  [0.3, -0.5],
];

/** An intruder's size, against a rat's. */
function intruderSize(kind: IntruderSpot["kind"]): number {
  if (kind === "thief") return 0.62;
  if (kind === "rock") return 2.1;
  if (kind === "trap") return 1.15;
  return 1;
}

/** How high above an intruder its dots float. */
function pipHeight(kind: IntruderSpot["kind"], intruderScale: number): number {
  if (kind === "thief") return 1.15 * intruderScale;
  if (kind === "rock") return 0.75;
  if (kind === "trap") return 0.55;
  return 0.5;
}

/** The taps an intruder still takes, over it: a dot each, or a bar past 6; a trap's cut above them. */
function showTaps(pips: HTMLElement, { taps, maxTaps, kind, label }: IntruderSpot) {
  const dots = maxTaps <= 6;
  pips.className = `arena-pips ${kind}${dots ? "" : " bar"}`;
  pips.style.display = "";
  const cut = label ? `<b class="cut">${label}</b>` : "";
  if (dots) {
    pips.innerHTML =
      cut + Array.from({ length: maxTaps }, (_, i) => `<i class="${i < taps ? "" : "off"}"></i>`).join("");
    return;
  }
  const width = Math.round((100 * taps) / Math.max(1, maxTaps));
  pips.innerHTML = `${cut}<span class="track"><i style="width:${width}%"></i></span><b>${taps}</b>`;
}

/** The intruders of one island. */
export class MineIntruders {
  private readonly intruders = new Map<string, Intruder>();

  /**
   * `wanderSpot` gives a free spot of the island to run to; `tags`, on my
   * island only, shows the dots of their taps.
   */
  constructor(
    private readonly kit: Kit,
    private readonly island: THREE.Group,
    private readonly layout: Layout,
    private readonly wanderSpot: () => [number, number],
    private readonly tags: TagLayer | null,
  ) {}

  /** Brings the intruders in line with the match: new ones come in at the bridge, gone ones leave. */
  sync(spots: IntruderSpot[]) {
    const seen = new Set<string>();
    for (const spot of spots) {
      const key = `${spot.attack}/${spot.index}`;
      seen.add(key);
      let intruder = this.intruders.get(key);
      if (!intruder) {
        intruder = this.land(spot);
        this.intruders.set(key, intruder);
      }
      if (intruder.leaving > 0) intruder.leaving = 0; // a tap the server did not count: it is back
      if (spot.taps < intruder.spot.taps) intruder.bump = 1;
      if (Math.abs(spot.progress - intruder.progress) > 0.08) intruder.progress = spot.progress;
      intruder.spot = spot;
    }
    for (const [key, intruder] of this.intruders) if (!seen.has(key) && intruder.leaving === 0) intruder.leaving = 1;
  }

  /** An intruder that just landed, with the dots of its taps on my island. */
  private land(spot: IntruderSpot): Intruder {
    const theme = themeOf(spot.theme);
    let model: THREE.Group;
    if (spot.kind === "rat") model = this.kit.rat(theme);
    else if (spot.kind === "rock") model = this.kit.boulder();
    else if (spot.kind === "trap") model = this.kit.trap(spot.setting ?? 0);
    else model = this.kit.thief(theme);
    const scale = this.layout.intruderScale * intruderSize(spot.kind);
    model.scale.multiplyScalar(scale);
    const target = this.placeIntruder(model, spot);
    this.island.add(model);
    const pips = this.tags?.tag() ?? null;
    return { spot, model, scale, pips, target, progress: spot.progress, bump: 0, leaving: 0 };
  }

  /**
   * Where an intruder comes in, and where it heads first: rats at the bridge,
   * running to a spot of the island; thieves by the hoard, their start; a
   * trap on open ground; rocks around the building they stop.
   */
  private placeIntruder(model: THREE.Group, spot: IntruderSpot): [number, number] {
    const [exitX, exitZ] = this.layout.exit;
    let target: [number, number] = this.wanderSpot();
    if (spot.kind === "rat") model.position.set(exitX + (this.kit.random() - 0.5) * 0.8, 0.3, exitZ + 0.3);
    else if (spot.kind === "thief") {
      const [hoardX, hoardZ] = this.layout.hoard;
      target = [hoardX + (this.kit.random() - 0.5) * 1.2, hoardZ + (this.kit.random() - 0.5) * 1.2];
      model.position.set(target[0], 0.3, target[1]);
    } else if (spot.kind === "trap") {
      // A trap stays where it fell, on open ground.
      model.position.set(target[0], 0.3, target[1]);
      model.rotation.y = this.kit.random() * 6;
    } else {
      const [buildingX, buildingZ] = this.layout[spot.building ?? "prospector"][0] ?? [0, 0];
      const [offsetX, offsetZ] = ROCKS_AROUND[spot.index % ROCKS_AROUND.length]!;
      model.position.set(buildingX + offsetX, 0.3, buildingZ + offsetZ);
      model.rotation.y = this.kit.random() * 6;
    }
    return target;
  }

  /** The intruders run, bounce and leave; the dots over mine follow them. */
  animate(delta: number, time: number, reduced: boolean) {
    for (const [key, intruder] of this.intruders) {
      const model = intruder.model;
      if (intruder.leaving > 0) {
        intruder.leaving -= delta * 2.5;
        model.scale.setScalar(Math.max(0.001, intruder.scale * intruder.leaving));
        if (intruder.spot.kind === "rat") model.position.y += delta * 0.6;
        if (intruder.pips) intruder.pips.style.display = "none";
        if (intruder.leaving <= 0) {
          model.removeFromParent();
          disposeObject(model, this.kit.shared);
          intruder.pips?.remove();
          this.intruders.delete(key);
        }
        continue;
      }
      intruder.bump = Math.max(0, intruder.bump - delta * 5);
      model.scale.setScalar(intruder.scale * (1 + intruder.bump * 0.35));
      if (intruder.spot.kind === "rat") this.runRat(intruder, delta, reduced);
      else if (intruder.spot.kind === "thief") this.runThief(intruder, delta, time, reduced);
      if (intruder.pips && this.tags) {
        showTaps(intruder.pips, intruder.spot);
        this.tags.pin(model, pipHeight(intruder.spot.kind, this.layout.intruderScale), intruder.pips);
      }
    }
  }

  /** A rat runs to its spot, then picks another. */
  private runRat(intruder: Intruder, delta: number, reduced: boolean) {
    const model = intruder.model;
    const towardX = intruder.target[0] - model.position.x,
      towardZ = intruder.target[1] - model.position.z,
      distance = Math.hypot(towardX, towardZ);
    if (distance < 0.1) intruder.target = this.wanderSpot();
    else if (!reduced) {
      model.position.x += (towardX / distance) * 1.1 * delta;
      model.position.z += (towardZ / distance) * 1.1 * delta;
      model.rotation.y = Math.atan2(towardX, towardZ);
    }
  }

  /** A thief runs from the hoard to the bridge, along a curve (a cubic Bézier), in its own lane. */
  private runThief(intruder: Intruder, delta: number, time: number, reduced: boolean) {
    const model = intruder.model;
    intruder.progress = Math.min(1, intruder.progress + intruder.spot.speed * delta);
    const done = intruder.progress,
      left = 1 - done;
    // The weights of the start, the two bends and the exit.
    const startWeight = left * left * left,
      firstBendWeight = 3 * left * left * done,
      secondBendWeight = 3 * left * done * done,
      exitWeight = done * done * done;
    const [[firstBendX, firstBendZ], [secondBendX, secondBendZ]] = this.layout.thiefPath,
      [exitX, exitZ] = this.layout.exit;
    const lane = Math.sin(Math.PI * Math.min(1, done * 1.3)) * ((intruder.spot.index % 5) - 2) * 0.35;
    const x =
        startWeight * intruder.target[0] +
        firstBendWeight * firstBendX +
        secondBendWeight * secondBendX +
        exitWeight * exitX +
        lane,
      z =
        startWeight * intruder.target[1] +
        firstBendWeight * firstBendZ +
        secondBendWeight * secondBendZ +
        exitWeight * exitZ;
    if (Math.hypot(x - model.position.x, z - model.position.z) > 1e-4)
      model.rotation.y = Math.atan2(x - model.position.x, z - model.position.z);
    model.position.set(x, 0.3 + (reduced ? 0 : Math.abs(Math.sin(time * 14 + intruder.spot.index)) * 0.05), z);
  }

  /** The intruder nearest a tap at (tapX, tapY), in pixels, within a thumb's reach; null when none, and on their island. */
  under(tapX: number, tapY: number): Intruder | null {
    if (!this.tags) return null;
    let nearest: Intruder | null = null,
      best = THUMB_REACH;
    for (const intruder of this.intruders.values()) {
      if (intruder.leaving > 0) continue;
      // Two points of its body, low and high: a thief stands taller.
      for (const lift of intruder.spot.kind === "thief" ? [0.35, 0.9] : [0.2, 0.55]) {
        const point = this.tags.screenOf(intruder.model, lift * this.layout.intruderScale);
        const distance = Math.hypot(point.x - tapX, point.y - tapY);
        if (distance < best) {
          best = distance;
          nearest = intruder;
        }
      }
    }
    return nearest;
  }

  /** Takes the dots off the screen; the intruders' models are freed with their island (Side.dispose). */
  removeTags() {
    for (const intruder of this.intruders.values()) intruder.pips?.remove();
  }
}
