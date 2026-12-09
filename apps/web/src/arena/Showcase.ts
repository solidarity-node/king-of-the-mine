import * as THREE from "three";
import type { Decorations, Skins } from "@kingofthemine/core";
import { animateBuildings } from "./buildings.ts";
import { GemBursts } from "./bursts.ts";
import { disposeObject } from "./dispose.ts";
import { playGesture, squashes } from "./gestures.ts";
import { createKit, type Character, type CharacterKind } from "./models.ts";
import { placeOn } from "./staging.ts";
import { baseSkins, themeOf } from "./themes.ts";

// The fitting room of the shop: one small island in
// 3D, dressed in the skins a player wears, with the item they try on mixed
// in. It turns slowly; a tap makes the crystal burst, and a gesture plays on
// the mascot. Loaded with three.js only when the shop opens.

/** Where the mascot stands on the fitting room's island. */
const MINER_REST = { x: -0.6, z: 0.6, rotationY: 0.3 };

export class Showcase {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  private readonly kit = createKit(11);
  private readonly clock = new THREE.Clock();
  private readonly resize: ResizeObserver;
  private readonly reduced =
    typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  private readonly bursts: GemBursts;
  private island: THREE.Group | null = null;
  private crystal: THREE.Group | null = null;
  private miner: Character | null = null;
  private hero: Character | null = null;
  private skins: Skins = baseSkins;
  private gesture: string | null = null;
  private frameId = 0;
  private nextBurst = 1.2;

  constructor(private readonly container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    // The colours as painted, as in the arena (look.ts): strong lights, no tone mapping.
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.domElement.className = "showcase-canvas";
    container.prepend(this.renderer.domElement);
    this.scene.background = new THREE.Color("#1a1029");
    this.scene.add(new THREE.HemisphereLight("#9a86e0", "#140b22", 2));
    const sun = new THREE.DirectionalLight("#ffe2b8", 2.7);
    sun.position.set(-5, 10, 6);
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight("#8f5bd6", 1);
    rim.position.set(5, 4, -8);
    this.scene.add(rim);
    this.camera.position.set(0, 6.4, 9.2);
    this.camera.lookAt(0, 0.7, 0);
    this.bursts = new GemBursts(
      this.scene,
      this.kit,
      { count: 10, life: 1, spin: 6, spread: 0.8, spreadRange: 1.2, rise: 3, riseRange: 2 },
      Math.random,
    );
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(container);
    this.fit();
    this.renderer.domElement.addEventListener("pointerdown", this.tap);
    this.frame();
  }

  /** Dresses the island: what the player wears, with what they try on, skins and decorations of the shop. */
  show(skins: Skins, miner: CharacterKind, gesture: string | null, decorations?: Decorations) {
    this.skins = skins;
    this.gesture = gesture;
    const angle = this.island?.rotation.y ?? -0.5;
    // The island dressed before goes, freed; what the kit shares stays for the next one.
    if (this.island) {
      this.island.removeFromParent();
      disposeObject(this.island, this.kit.shared);
    }
    const kit = this.kit;
    const island = kit.island(2.5, "#54467c", "#ffd86b", themeOf(skins.island));
    const put = <T extends THREE.Object3D>(object: T, x: number, z: number, scale = 1, rotationY = 0) =>
      placeOn(island, object, [x, z, rotationY], scale);
    const building = themeOf(skins.buildings);
    this.crystal = put(kit.crystalCluster(true, themeOf(skins.crystal)), 0.2, -0.5, 1);
    put(kit.prospector(building), -1.6, 0.4, 1.3, 0.4);
    put(kit.mineShaft(building), 1.5, -0.9, 1.1, -0.4);
    put(kit.strongbox(building), 1.6, 0.8, 1.2, -0.6);
    put(kit.crystalForge(building), -1.2, -1.3, 0.9, 0.3);
    this.miner = put(
      kit.character(miner, themeOf(skins.mascot), themeOf(skins.pickaxe), decorations?.hat),
      MINER_REST.x,
      MINER_REST.z,
      1.25,
      MINER_REST.rotationY,
    );
    // The props at free spots of the rim: the low one at the front left, the tall one at the back right.
    for (const [variant, x, z, rotationY] of [
      [decorations?.front, -1.1, 1.9, -0.3],
      [decorations?.back, 0.95, -1.95, 0.4],
    ] as const) {
      const prop = variant ? kit.prop(variant) : null;
      if (prop) put(prop, x, z, 1.1, rotationY);
    }
    const pedestal = put(kit.pedestal(), 0.75, 1.25, 1.05, -0.2);
    const hero = kit.character("foreman", themeOf(skins.heroes));
    hero.position.y = 0.15;
    pedestal.add(hero);
    this.hero = hero;
    put(kit.ferret(themeOf(skins.attacks)), 0.2, 1.9, 1.3, 0.8);
    put(kit.rat(themeOf(skins.attacks)), -1.9, -0.4, 1.1, 2.2);
    put(kit.raidSack(themeOf(skins.attacks)), -2.0, 0.9, 1.2);
    island.rotation.y = angle;
    this.island = island;
    this.scene.add(island);
    this.nextBurst = 0.3;
  }

  private readonly tap = () => this.burst();

  private burst() {
    if (!this.crystal) return;
    const origin = new THREE.Vector3();
    this.crystal.getWorldPosition(origin);
    origin.y += 1.5;
    this.bursts.spawn(origin, themeOf(this.skins.burst));
  }

  private fit() {
    const width = Math.max(1, this.container.clientWidth),
      height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height, false);
    this.kit.look.resize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private readonly frame = () => {
    this.frameId = requestAnimationFrame(this.frame);
    const delta = Math.min(0.05, this.clock.getDelta());
    const time = this.clock.elapsedTime;
    if (this.island && !this.reduced) {
      this.island.rotation.y += delta * 0.22;
      animateBuildings(this.island.children, time, delta);
    }
    if (this.crystal)
      (this.crystal.userData.material as THREE.MeshStandardMaterial).emissiveIntensity =
        1.2 + (this.reduced ? 0 : Math.sin(time * 2) * 0.2);
    // A burst now and then, so the tap effect shows without a tap.
    this.nextBurst -= delta;
    if (this.nextBurst <= 0 && !this.reduced) {
      this.burst();
      this.nextBurst = 2.6;
    }
    this.bursts.tick(delta);
    this.playGesture(time);
    if (!this.reduced) this.hero?.userData.idle?.(time, delta, 1);
    this.renderer.render(this.scene, this.camera);
  };

  /** The mascot plays the gesture tried on; with none, it swings its pickaxe now and then. */
  private playGesture(time: number) {
    const miner = this.miner;
    if (!miner || this.reduced) return;
    // A flying mascot hovers.
    if (miner.userData.flying) miner.position.y = 0.3 + Math.sin(time * 2) * 0.12;
    const moved = playGesture(miner, MINER_REST, this.gesture, time);
    // The slime's jelly sways, livelier while it dances.
    miner.userData.idle?.(time, 0, squashes(this.gesture) ? 2.4 : 1);
    if (!moved && miner.userData.armR) miner.userData.armR.rotation.x = -0.4 - Math.abs(Math.sin(time * 1.8)) * 1.2;
  }

  /** Stops the fitting room and frees everything it holds: models, materials, shadow maps, the renderer. */
  dispose() {
    cancelAnimationFrame(this.frameId);
    this.resize.disconnect();
    this.renderer.domElement.removeEventListener("pointerdown", this.tap);
    this.bursts.clear();
    disposeObject(this.scene, this.kit.shared);
    this.kit.disposeShared();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

/** Whether this device can draw in 3D (WebGL). */
export function canShow3D(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}
