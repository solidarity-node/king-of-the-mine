import * as THREE from "three";
import type { Skins } from "@kingofthemine/core";
import type { SideState } from "./arenaState.ts";
import { animateBuildings } from "./buildings.ts";
import { disposeObject } from "./dispose.ts";
import { playGesture, squashes } from "./gestures.ts";
import { HeroStands } from "./heroStands.ts";
import { MineIntruders } from "./intruders.ts";
import type { Character, CharacterKind, Hoard, Kit, Torch } from "./models.ts";
import { type IslandStage, type Layout, placeOn, type Spot } from "./staging.ts";
import type { TagLayer } from "./tags.ts";
import { skinsKey, themeOf } from "./themes.ts";

// One island of the arena with everything that can stand on it: the
// crystal, the hoard, the buildings, the torches, the shield, the miner and
// the props of the shop, the hired heroes and the intruders. Built in the
// skins its player wears; a change of skins builds it again.

type BuildingKind = keyof SideState["buildings"];

/** The buildings with moving parts. */
const MOVING = ["prospector", "shaft", "forge"] as const;

/** A guard post's lantern: pale blue at rest; while it guards, light blue, white at the height of a jab (`flash`, 0 to 1). */
function lanternColor(guarding: boolean, flash: number): string {
  if (!guarding) return "#9fe0ff";
  return flash > 0.3 ? "#ffffff" : "#bfeaff";
}

/** What a Guard post moves as it taps. */
interface GuardPostParts {
  spear: THREE.Group;
  lanternMaterial: THREE.MeshBasicMaterial;
  light: THREE.PointLight;
}

export class Side {
  readonly island: ReturnType<Kit["island"]>;
  readonly layout: Layout;
  /** How much bigger than its layout the island stands. */
  readonly scale: number;
  readonly crystal: THREE.Group;
  readonly hoard: Hoard;
  readonly torches: Torch[] = [];
  readonly buildings: Record<BuildingKind, THREE.Group[]>;
  readonly shield: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly sparkles: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  readonly heroes: HeroStands;
  readonly intruders: MineIntruders;
  miner: Character | null = null;
  private minerKind: CharacterKind | null = null;
  /** The hat its mascot wears, and the props at its rim, with the variants they were built with. */
  private hat = "";
  private props: THREE.Object3D[] = [];
  private propKey = "";
  /** The skins it was built with; a change builds the side again. */
  readonly key: string;

  /** `tags`, on my island only, shows the tags of its heroes and the dots of its intruders. */
  constructor(
    private readonly kit: Kit,
    stage: IslandStage,
    tags: TagLayer | null,
    private readonly skins?: Skins,
  ) {
    this.key = skinsKey(skins);
    const layout = stage.layout;
    this.layout = layout;
    const building = themeOf(skins?.buildings);
    this.island = kit.island(stage.radius, stage.top, stage.trim, themeOf(skins?.island));
    this.island.position.copy(stage.at);
    this.island.scale.setScalar(stage.scale);
    this.scale = stage.scale;
    this.crystal = this.place(kit.crystalCluster(true, themeOf(skins?.crystal)), layout.crystal, layout.crystalScale);
    this.hoard = this.place(kit.hoard(...layout.hoardSize), layout.hoard);
    for (const spot of layout.torches) this.torches.push(this.place(kit.torch(), spot));
    this.buildings = {
      prospector: layout.prospector.map((spot) => this.place(kit.prospector(building), spot)),
      shaft: layout.shaft.map((spot) => this.place(kit.mineShaft(building), spot)),
      forge: layout.forge.map((spot) => this.place(kit.crystalForge(building), spot)),
      box: layout.box.map((spot) => this.place(kit.strongbox(building), spot)),
      guard: layout.guard.map((spot) => this.place(kit.guardPost(building), spot, 0.8)),
    };
    // A dome over the island, that casts no shadow.
    this.shield = new THREE.Mesh(
      new THREE.SphereGeometry(stage.radius * 1.02, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({
        color: "#8fd3ff",
        emissive: "#4aa3df",
        emissiveIntensity: 0.7,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.shield.position.y = 0.3;
    this.island.add(this.shield);
    this.sparkles = new THREE.Points(
      new THREE.BufferGeometry().setAttribute(
        "position",
        new THREE.Float32BufferAttribute(
          Array.from({ length: 90 * 3 }, (_, i) =>
            i % 3 === 1 ? kit.random() * 2.5 + 0.3 : (kit.random() - 0.5) * stage.radius * 1.8,
          ),
          3,
        ),
      ),
      new THREE.PointsMaterial({
        color: "#ffd86b",
        size: 0.12,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.island.add(this.sparkles);
    this.heroes = new HeroStands(kit, this.island, layout, themeOf(skins?.heroes), tags);
    this.intruders = new MineIntruders(kit, this.island, layout, () => this.wanderSpot(stage.radius), tags);
  }

  private place<T extends THREE.Object3D>(object: T, spot: Spot, scale = 1): T {
    return placeOn(this.island, object, spot, scale);
  }

  /** A spot of the island to run to: away from the crystal, the miner and the props. */
  private wanderSpot(radius: number): [number, number] {
    const reach = radius * 0.8,
      [crystalX, crystalZ] = this.layout.crystal,
      [minerX, minerZ] = this.layout.miner;
    for (;;) {
      const x = (this.kit.random() * 2 - 1) * reach,
        z = (this.kit.random() * 2 - 1) * reach;
      const clear =
        Math.hypot(x - crystalX, z - crystalZ) > 1.0 &&
        Math.hypot(x - minerX, z - minerZ) > 0.6 &&
        this.props.every((prop) => Math.hypot(x - prop.position.x, z - prop.position.z) > 0.9);
      if (x * x + z * z < reach * reach && clear) return [x, z];
    }
  }

  /** Brings the side in line with the match: the miner, the props and the heroes are built again when they change, the intruders come and go. */
  sync(state: SideState) {
    const hat = state.decorations?.hat ?? "";
    if (state.miner !== this.minerKind || hat !== this.hat) {
      if (this.miner) this.free(this.miner);
      this.miner = this.place(
        this.kit.character(state.miner, themeOf(this.skins?.mascot), themeOf(this.skins?.pickaxe), hat),
        this.layout.miner,
        this.layout.minerScale,
      );
      this.minerKind = state.miner;
      this.hat = hat;
    }
    const front = state.decorations?.front ?? "",
      back = state.decorations?.back ?? "";
    if (`${front},${back}` !== this.propKey) {
      for (const prop of this.props) this.free(prop);
      this.props = [];
      for (const [variant, spot] of [
        [front, this.layout.front],
        [back, this.layout.back],
      ] as const) {
        const prop = variant ? this.kit.prop(variant) : null;
        if (prop) this.props.push(this.place(prop, spot, this.layout.propScale));
      }
      this.propKey = `${front},${back}`;
    }
    this.heroes.sync(state.heroes);
    for (const [kind, list] of Object.entries(this.buildings) as Array<[BuildingKind, THREE.Group[]]>) {
      list.forEach((building, i) => {
        building.visible = i < state.buildings[kind];
      });
    }
    this.intruders.sync(state.intruders);
  }

  /** Takes a model off the island and frees what it owns. */
  private free(model: THREE.Object3D) {
    model.removeFromParent();
    disposeObject(model, this.kit.shared);
  }

  /** The side moves on by `delta` seconds: the hoard, the shield, the sparkles, the intruders, the buildings' moving parts, the Guard posts, the heroes and the miner. */
  animate(state: SideState, time: number, delta: number, reduced: boolean) {
    this.hoard.userData.fill(state.hoard);
    this.hoard.visible = true;
    this.shield.visible = state.shielded;
    if (state.shielded) this.shield.material.opacity = 0.13 + Math.sin(time * 3) * 0.04;
    this.sparkles.visible = state.overtime || state.automaton;
    this.sparkles.material.color.set(state.overtime ? "#ffd86b" : "#8fe3ff");
    this.island.userData.ringMaterial.emissiveIntensity = state.overtime ? 1.4 + Math.sin(time * 6) * 0.4 : 0.22;
    if (this.sparkles.visible) {
      const positions = this.sparkles.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < positions.count; i++) {
        let y = positions.getY(i) + delta * 1.2;
        if (y > 3) y = 0.3;
        positions.setY(i, y);
      }
      positions.needsUpdate = true;
    }
    this.intruders.animate(delta, time, reduced);
    if (!reduced) for (const kind of MOVING) animateBuildings(this.buildings[kind], time, delta);
    this.animateGuards(state.guardEvery ?? 0, time, reduced);
    this.heroes.animate(time, delta, reduced);
    this.animateMiner(state.gesture ?? null, time, delta, reduced);
  }

  /** Guard posts tap every `every` seconds while intruders are in their mine (0: they do not): the spear jabs, the lantern flashes. */
  private animateGuards(every: number, time: number, reduced: boolean) {
    const guarding = every > 0;
    const beat = guarding && !reduced ? (time % every) / every : 1;
    const flash = beat < 0.25 ? Math.sin((beat / 0.25) * Math.PI) : 0;
    for (const post of this.buildings.guard) {
      if (!post.visible) continue;
      const parts = post.userData as GuardPostParts;
      parts.spear.rotation.x = 0.7 + flash * 0.9;
      parts.lanternMaterial.color.set(lanternColor(guarding, flash));
      parts.light.intensity = guarding ? 1.8 + flash * 2 : 1.2;
    }
  }

  /** The miner swings its pickaxe (a flying one hovers), plays its gesture, and its jelly sways. */
  private animateMiner(gesture: string | null, time: number, delta: number, reduced: boolean) {
    const miner = this.miner;
    if (!miner) return;
    if (!reduced) {
      if (miner.userData.flying) miner.position.y = 0.3 + Math.sin(time * 2) * 0.12;
      else if (miner.userData.armR) {
        const swing = (time * 1.1 + this.layout.minerSwingDelay) % 1.6;
        miner.userData.armR.rotation.x =
          swing < 0.35 ? -2.6 + (swing / 0.35) * 2.2 : -0.4 - ((swing - 0.35) / 1.25) * 2.2;
      }
    }
    const [x, z, rotationY = 0] = this.layout.miner;
    playGesture(miner, { x, z, rotationY }, reduced ? null : gesture, time);
    // The slime's jelly sways, livelier while it dances.
    if (!reduced) miner.userData.idle?.(time, delta, squashes(gesture) ? 2.4 : 1);
  }

  /** The torches flicker. */
  flicker(time: number) {
    for (const torch of this.torches) {
      const flame =
        0.85 + Math.sin(time * 17 + torch.userData.seed) * 0.08 + Math.sin(time * 7.3 + torch.userData.seed * 2) * 0.07;
      torch.userData.light.intensity = 3.2 * flame;
      torch.userData.flame.scale.set(1, flame * 1.1, 1);
    }
  }

  /** Takes the side out of the scene, frees what it owns, and takes its tags off. */
  dispose() {
    this.heroes.removeTags();
    this.intruders.removeTags();
    this.island.removeFromParent();
    disposeObject(this.island, this.kit.shared);
  }
}
