import * as THREE from "three";
import type { Decorations, Skins } from "@kingofthemine/core";
import { createKit, type Character, type CharacterKind } from "./models.ts";
import { baseSkins, themeOf } from "./themes.ts";

// The fitting room of the shop: one small island in
// 3D, dressed in the skins a player wears, with the item they try on mixed
// in. It turns slowly; a tap makes the crystal burst, and a gesture plays on
// the mascot. Loaded with three.js only when the shop opens.

interface Burst extends THREE.Mesh {
  userData: { v: THREE.Vector3; life: number };
}

export class Showcase {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  private readonly kit = createKit(11);
  private readonly clock = new THREE.Clock();
  private readonly resize: ResizeObserver;
  private readonly reduced =
    typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  private island: THREE.Group | null = null;
  private crystal: THREE.Group | null = null;
  private miner: Character | null = null;
  private hero: Character | null = null;
  private skins: Skins = baseSkins;
  private gesture: string | null = null;
  private readonly bursts: Burst[] = [];
  private frameId = 0;
  private nextBurst = 1.2;

  constructor(private readonly container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.domElement.className = "showcase-canvas";
    container.prepend(this.renderer.domElement);
    this.scene.background = new THREE.Color("#1a1029");
    this.scene.add(new THREE.HemisphereLight("#9a86e0", "#140b22", 0.9));
    const sun = new THREE.DirectionalLight("#ffe2b8", 2);
    sun.position.set(-5, 10, 6);
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight("#8f5bd6", 0.9);
    rim.position.set(5, 4, -8);
    this.scene.add(rim);
    this.camera.position.set(0, 6.4, 9.2);
    this.camera.lookAt(0, 0.7, 0);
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
    if (this.island) this.scene.remove(this.island);
    const kit = this.kit;
    const island = kit.island(2.5, "#54467c", "#ffd86b", themeOf(skins.island));
    const put = <T extends THREE.Object3D>(obj: T, x: number, z: number, s = 1, ry = 0) => {
      obj.position.set(x, 0.3, z);
      obj.rotation.y = ry;
      obj.scale.multiplyScalar(s);
      island.add(obj);
      return obj;
    };
    const building = themeOf(skins.buildings);
    this.crystal = put(kit.crystalCluster(true, themeOf(skins.crystal)), 0.2, -0.5, 1);
    put(kit.prospector(building), -1.6, 0.4, 1.3, 0.4);
    put(kit.mineShaft(building), 1.5, -0.9, 1.1, -0.4);
    put(kit.strongbox(building), 1.6, 0.8, 1.2, -0.6);
    put(kit.crystalForge(building), -1.2, -1.3, 0.9, 0.3);
    this.miner = put(
      kit.character(miner, themeOf(skins.mascot), themeOf(skins.pickaxe), decorations?.hat),
      -0.6,
      0.6,
      1.25,
      0.3,
    );
    // The props at free spots of the rim: the low one at the front left, the tall one at the back right.
    for (const [look, x, z, ry] of [
      [decorations?.front, -1.1, 1.9, -0.3],
      [decorations?.back, 0.95, -1.95, 0.4],
    ] as const) {
      const p = look ? kit.prop(look) : null;
      if (p) put(p, x, z, 1.1, ry);
    }
    const base = put(kit.pedestal(), 0.75, 1.25, 1.05, -0.2);
    const hero = kit.character("foreman", themeOf(skins.heroes));
    hero.position.y = 0.15;
    base.add(hero);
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
    const b = this.kit.burst(themeOf(this.skins.burst));
    for (let i = 0; i < 10; i++) {
      const g = this.kit.mesh(b.geo, b.mat, { cast: false }) as Burst;
      g.position.copy(origin);
      const a = Math.random() * Math.PI * 2;
      g.userData = {
        v: new THREE.Vector3(
          Math.cos(a) * (0.8 + Math.random() * 1.2),
          3 + Math.random() * 2,
          Math.sin(a) * (0.8 + Math.random() * 1.2),
        ),
        life: 1,
      };
      this.scene.add(g);
      this.bursts.push(g);
    }
  }

  private fit() {
    const w = Math.max(1, this.container.clientWidth),
      h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private readonly frame = () => {
    this.frameId = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, this.clock.getDelta());
    const time = this.clock.elapsedTime;
    if (this.island && !this.reduced) this.island.rotation.y += dt * 0.22;
    if (this.crystal)
      (this.crystal.userData.mat as THREE.MeshStandardMaterial).emissiveIntensity =
        1.2 + (this.reduced ? 0 : Math.sin(time * 2) * 0.2);
    // A burst now and then, so the tap effect shows without a tap.
    this.nextBurst -= dt;
    if (this.nextBurst <= 0 && !this.reduced) {
      this.burst();
      this.nextBurst = 2.6;
    }
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const g = this.bursts[i]!;
      g.userData.v.y -= 9.8 * dt;
      g.position.addScaledVector(g.userData.v, dt);
      g.rotation.x += dt * 6;
      g.userData.life -= dt;
      if (g.userData.life <= 0) {
        this.scene.remove(g);
        this.bursts.splice(i, 1);
      }
    }
    this.playGesture(time);
    if (!this.reduced) this.hero?.userData.idle?.(time, dt, 1);
    this.renderer.render(this.scene, this.camera);
  };

  private playGesture(time: number) {
    const miner = this.miner;
    if (!miner || this.reduced) return;
    const u = miner.userData as Character["userData"] & { armLz?: number };
    if (u.armL) u.armLz ??= u.armL.rotation.z;
    miner.position.set(-0.6, u.flying ? 0.3 + Math.sin(time * 2) * 0.12 : 0.3, 0.6);
    miner.rotation.y = 0.3;
    if (u.armL && u.armLz !== undefined) u.armL.rotation.z = u.armLz;
    const gesture = this.gesture;
    // A slime squashes and stretches as it moves.
    u.squish?.scale.set(1, 1, 1);
    const squash = gesture === "dance" || gesture === "laugh" || gesture === "stomp";
    if (u.squish && squash) {
      const k = Math.abs(Math.sin(time * (gesture === "laugh" ? 16 : 9)));
      u.squish.scale.set(1 + k * 0.1, 1 - k * 0.16, 1 + k * 0.1);
    }
    // The slime's jelly sways, livelier while it dances.
    u.idle?.(time, 0, squash ? 2.4 : 1);
    if (gesture === "dance") {
      miner.rotation.y = 0.3 + Math.sin(time * 9) * 0.7;
      miner.position.y += Math.abs(Math.sin(time * 9)) * 0.18;
    } else if (gesture === "laugh") miner.position.y += Math.abs(Math.sin(time * 16)) * 0.1;
    else if (gesture === "stomp") miner.position.y += Math.abs(Math.sin(time * 6)) * 0.35;
    else if (gesture === "shiver") miner.position.x += Math.sin(time * 45) * 0.04;
    else if (gesture === "wave" && u.armL) u.armL.rotation.z = -2.5 + Math.sin(time * 10) * 0.35;
    else if (gesture === "fist") {
      if (u.armR) u.armR.rotation.x = -3.0;
      miner.position.y += Math.abs(Math.sin(time * 5)) * 0.12;
    } else if (u.armR) u.armR.rotation.x = -0.4 - Math.abs(Math.sin(time * 1.8)) * 1.2;
  }

  dispose() {
    cancelAnimationFrame(this.frameId);
    this.resize.disconnect();
    this.renderer.domElement.removeEventListener("pointerdown", this.tap);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

/** Whether this device can draw in 3D (WebGL). */
export function canShow3D(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}
