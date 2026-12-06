import * as THREE from "three";
import type { FlyingAttack } from "./arenaState.ts";
import { disposeObject } from "./dispose.ts";
import type { Kit } from "./models.ts";
import { BRIDGE } from "./staging.ts";
import type { TagLayer } from "./tags.ts";
import { themeOf } from "./themes.ts";

// The rope bridge between the two islands, and the attacks that walk it:
// mine climb to the opponent, theirs come down to me, each with its tag.

/** Builds the rope bridge, its planks and its two ropes; returns the curve the planks follow, that the attacks walk. */
export function buildBridge(kit: Kit, scene: THREE.Scene): THREE.CatmullRomCurve3 {
  const [from, to] = BRIDGE;
  // It sags in the middle.
  const curve = new THREE.CatmullRomCurve3([
    from,
    new THREE.Vector3().lerpVectors(from, to, 0.5).add(new THREE.Vector3(0, -0.55, 0)),
    to,
  ]);
  const plankMaterial = kit.material("#a86b3c");
  const planks = Math.round(from.distanceTo(to) / 0.3);
  for (let i = 0; i <= planks; i++) {
    const along = i / planks,
      point = curve.getPointAt(along);
    const plank = kit.mesh(new THREE.BoxGeometry(0.62, 0.05, 0.17), plankMaterial, { receive: true });
    plank.position.copy(point);
    plank.lookAt(point.clone().add(curve.getTangentAt(along)));
    scene.add(plank);
  }
  // The ropes run on either side, a little above the planks.
  const across = new THREE.Vector3()
    .subVectors(to, from)
    .cross(new THREE.Vector3(0, 1, 0))
    .normalize()
    .multiplyScalar(0.33);
  for (const side of [1, -1]) {
    const points = curve.getPoints(30).map((point) =>
      point
        .clone()
        .addScaledVector(across, side)
        .add(new THREE.Vector3(0, 0.28, 0)),
    );
    scene.add(
      kit.mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 40, 0.02, 5), kit.material("#d9b38a"), {
        cast: false,
      }),
    );
  }
  return curve;
}

/** An attack on the bridge, and its tag. */
interface AttackModel {
  model: THREE.Group;
  tag: HTMLElement;
}

/** The attacks in flight on the bridge. */
export class FlyingAttacks {
  private readonly attacks = new Map<number, AttackModel>();

  constructor(
    private readonly kit: Kit,
    private readonly scene: THREE.Scene,
    private readonly curve: THREE.CatmullRomCurve3,
    private readonly tags: TagLayer,
  ) {}

  /** Attacks in flight walk the bridge, their tags following them; the ones that arrived leave the scene and are freed. */
  animate(attacks: FlyingAttack[], time: number) {
    const seen = new Set<number>();
    for (const attack of attacks) {
      seen.add(attack.id);
      const { model, tag } = this.attacks.get(attack.id) ?? this.launch(attack);
      const along = Math.max(0, Math.min(1, attack.ours ? attack.progress : 1 - attack.progress));
      const point = this.curve.getPointAt(along),
        tangent = this.curve.getTangentAt(along);
      model.position.copy(point).add(new THREE.Vector3(0, 0.04 + Math.abs(Math.sin(time * 12)) * 0.03, 0));
      model.lookAt(point.clone().add(attack.ours ? tangent : tangent.negate()));
      tag.textContent = attack.label;
      this.tags.pin(model, 0.75, tag);
    }
    for (const [id, attack] of this.attacks) {
      if (seen.has(id)) continue;
      this.remove(attack);
      this.attacks.delete(id);
    }
  }

  /** An attack that just left, on the bridge, with its tag. */
  private launch(attack: FlyingAttack): AttackModel {
    const theme = themeOf(attack.theme);
    let model: THREE.Group;
    if (attack.kind === "rats") model = this.kit.rat(theme);
    else if (attack.kind === "caveIn") model = this.kit.boulder();
    else if (attack.kind === "trap") model = this.kit.trap(attack.setting ?? 0);
    else model = this.kit.raidSack(theme);
    if (attack.kind === "trap") model.scale.setScalar(0.7);
    const tag = this.tags.tag(`arena-tag ${attack.ours ? "out" : "in"}`);
    this.scene.add(model);
    const launched = { model, tag };
    this.attacks.set(attack.id, launched);
    return launched;
  }

  /** Takes an attack out of the scene, frees what it owns, and takes its tag off. */
  private remove({ model, tag }: AttackModel) {
    model.removeFromParent();
    disposeObject(model, this.kit.shared);
    tag.remove();
  }

  /** Takes every attack in flight out of the scene, freed. */
  dispose() {
    for (const attack of this.attacks.values()) this.remove(attack);
    this.attacks.clear();
  }
}
