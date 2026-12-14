import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { Skins } from "@kingofthemine/core";
import type { ArenaCallbacks, ArenaState } from "./arenaState.ts";
import { buildBridge, FlyingAttacks } from "./bridge.ts";
import { GemBursts } from "./bursts.ts";
import { Cave } from "./cave.ts";
import { disposeObject } from "./dispose.ts";
import { createKit } from "./models.ts";
import { Side } from "./side.ts";
import { SpeechBubble } from "./speech.ts";
import {
  ABOVE_SHEET,
  CAMERA,
  HALF_WIDTH,
  type IslandStage,
  LOOK_AT,
  MIN_HALF_HEIGHT,
  MY_ISLAND,
  THEIR_ISLAND,
  TOP_ROOM,
} from "./staging.ts";
import { TagLayer } from "./tags.ts";
import { skinsKey, themeOf } from "./themes.ts";
import { BridgeTroll } from "./troll.ts";

// The arena of the match screen in real-time 3D, seen over your shoulder:
// your island close up, your hired heroes in an arc beside the crystal, the
// opponent's island across the bridge, facing you, with their heroes, and
// the attacks in flight on the bridge.
//
// The arena only draws what it is given (ArenaState, computed from the match
// as the server sent it): no rule of the game lives here. Taps go back
// through ArenaCallbacks. It draws in its own animation loop, so React does
// not render at every frame.
//
// This class wires the parts together: the staging (staging.ts), the two
// islands (side.ts, with heroStands.ts and intruders.ts), the bridge and the
// attacks on it (bridge.ts), the troll (troll.ts), the cave (cave.ts), the
// gems of the taps (bursts.ts), the HTML tags over the scene (tags.ts) and
// the bubbles of what the players say (speech.ts).

export type {
  ArenaCallbacks,
  ArenaState,
  FlyingAttack,
  HeroSpot,
  HeroState,
  IntruderSpot,
  SideState,
} from "./arenaState.ts";

/** How strongly what glows spreads its light (the crystals, the flames). */
const BLOOM = 0.45;
/** Samples per pixel of the image the glow is drawn from: smooth edges, as the canvas has. */
const EDGE_SAMPLES = 4;

/** How many of the first frames are watched, and how many of them may run slow (under 28 a second) before the glow goes. */
const WATCHED_FRAMES = 120;
const SLOW_FRAMES_ALLOWED = 60;

export class Arena {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly kit = createKit(7);
  private readonly tags: TagLayer;
  private me: Side;
  private them: Side;
  private readonly crown: THREE.Group;
  private readonly troll: BridgeTroll;
  private readonly attacks: FlyingAttacks;
  private readonly cave: Cave;
  private readonly bursts: GemBursts;
  /** What each side says, over its mascot. */
  private readonly mySpeech: SpeechBubble;
  private readonly theirSpeech: SpeechBubble;
  private readonly raycaster = new THREE.Raycaster();
  private readonly clock = new THREE.Clock();
  private readonly resize: ResizeObserver;
  private readonly reduced =
    typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  private readonly point = new THREE.Vector3();
  private state: ArenaState | null = null;
  /** The arena's size in CSS pixels, and the stage under the scores. */
  private width = 1;
  private height = 1;
  private stage = 1;
  /** How many pixels a sheet covers at the bottom of the arena, and how far the scene has slid up for it. */
  private cover = 0;
  private lift = 0;
  private frameId = 0;
  private bloom = true;
  private slowFrames = 0;
  private frames = 0;

  constructor(
    private readonly container: HTMLElement,
    overlay: HTMLElement,
    private readonly callbacks: ArenaCallbacks,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // The colours as painted, as in the drawings of the game.
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.domElement.className = "arena-canvas";
    container.prepend(this.renderer.domElement);
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    this.tags = new TagLayer(overlay, this.camera);

    // In this order, so the kit's seeded random numbers fall the same way each time.
    const scene = this.scene;
    this.me = new Side(this.kit, MY_ISLAND, this.tags);
    this.them = new Side(this.kit, THEIR_ISLAND, null);
    scene.add(this.me.island, this.them.island);
    this.crown = this.kit.crown();
    scene.add(this.crown);
    const bridge = buildBridge(this.kit, scene);
    this.troll = new BridgeTroll(this.kit, scene, bridge.getPointAt(0.5), this.tags);
    this.attacks = new FlyingAttacks(this.kit, scene, bridge, this.tags);
    this.cave = new Cave(this.kit, scene);
    this.mySpeech = new SpeechBubble(this.tags, true, "above");
    this.theirSpeech = new SpeechBubble(this.tags, false, "beside");
    this.bursts = new GemBursts(
      scene,
      this.kit,
      { count: 8, life: 0.9, spin: 8, spread: 1, spreadRange: 1.5, rise: 3, riseRange: 2.5 },
      this.kit.random,
    );

    // The scene is drawn into an image before its glow: with its own samples, or its edges would show steps.
    this.composer = new EffectComposer(
      this.renderer,
      new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: EDGE_SAMPLES }),
    );
    this.composer.addPass(new RenderPass(scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), BLOOM, 0.5, 0.78));
    this.composer.addPass(new OutputPass());

    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(container);
    this.fit();
    this.renderer.domElement.addEventListener("pointerdown", this.onPointer);
    this.frame();
  }

  update(state: ArenaState) {
    this.state = state;
    // A side is built again when its player's skins change.
    if (skinsKey(state.me.skins) !== this.me.key) this.me = this.rebuild(this.me, MY_ISLAND, this.tags, state.me.skins);
    if (state.them && skinsKey(state.them.skins) !== this.them.key)
      this.them = this.rebuild(this.them, THEIR_ISLAND, null, state.them.skins);
    this.me.sync(state.me);
    if (state.them) this.them.sync(state.them);
    this.them.island.visible = !!state.them;
  }

  /** Frees a side and builds it again in new skins. */
  private rebuild(old: Side, stage: IslandStage, tags: TagLayer | null, skins: Skins | undefined): Side {
    old.dispose();
    const side = new Side(this.kit, stage, tags, skins);
    this.scene.add(side.island);
    return side;
  }

  /** Stops the arena and frees everything it holds: models, materials, shadow maps, render targets, tags. */
  dispose() {
    cancelAnimationFrame(this.frameId);
    this.resize.disconnect();
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointer);
    this.me.dispose();
    this.them.dispose();
    this.troll.dispose();
    this.attacks.dispose();
    this.bursts.clear();
    this.mySpeech.dispose();
    this.theirSpeech.dispose();
    this.tags.dispose();
    // What is left: the bridge, the crown, the cave and its lights.
    disposeObject(this.scene, this.kit.shared);
    this.kit.disposeShared();
    for (const pass of this.composer.passes) pass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  /** A sheet covers `pixels` at the bottom of the arena (0 once it closes): the scene slides up so that my crystal stays above it. */
  setCover(pixels: number) {
    this.cover = Math.max(0, pixels);
  }

  private fit() {
    const width = Math.max(1, this.container.clientWidth),
      height = Math.max(1, this.container.clientHeight);
    this.tags.resize(width, height);
    this.kit.look.resize(width, height);
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
    // The islands are framed in the stage under the scores (TOP_ROOM); the view goes on above it, behind them.
    this.width = width;
    this.height = height;
    this.stage = Math.max(1, height - TOP_ROOM);
    this.camera.aspect = width / this.stage;
    // The width of the scene is fixed; on a wide arena (a tablet, a laptop in landscape) the height would
    // shrink and cut the islands, so it keeps at least MIN_HALF_HEIGHT and the scene widens instead.
    this.camera.fov = (2 * Math.atan(Math.max(HALF_WIDTH / this.camera.aspect, MIN_HALF_HEIGHT)) * 180) / Math.PI;
    this.frameView();
  }

  /** The stage under the scores, slid up by `lift` pixels. */
  private frameView() {
    this.camera.setViewOffset(this.width, this.stage, 0, this.lift - TOP_ROOM, this.width, this.height);
    this.camera.updateProjectionMatrix();
  }

  /** While a sheet covers the bottom of the arena, the scene slides up until the foot of my crystal stands just above it; it slides back once the sheet closes. */
  private slide(delta: number) {
    let target = 0;
    if (this.cover > 0) {
      // Where the foot of the crystal would stand with the scene in place: where it stands now, plus the slide so far.
      const foot = this.me.crystal.getWorldPosition(this.point).project(this.camera);
      const footY = ((1 - foot.y) / 2) * this.height + this.lift;
      target = Math.min(this.height / 2, Math.max(0, footY + ABOVE_SHEET - (this.height - this.cover)));
    }
    if (target === this.lift) return;
    const step = this.lift + (target - this.lift) * (1 - Math.exp(-delta * 12));
    this.lift = this.reduced || Math.abs(target - step) < 0.5 ? target : step;
    this.frameView();
  }

  /** A tap goes to the first thing it reaches: the troll, an intruder in my mine, one of my heroes, then my crystal. */
  private readonly onPointer = (event: PointerEvent) => {
    const bounds = this.renderer.domElement.getBoundingClientRect();
    const tapX = event.clientX - bounds.left,
      tapY = event.clientY - bounds.top;
    this.raycaster.setFromCamera(
      new THREE.Vector2((tapX / bounds.width) * 2 - 1, -(tapY / bounds.height) * 2 + 1),
      this.camera,
    );
    if (this.troll.isUnder(this.raycaster)) {
      this.troll.strike();
      this.tags.float(tapX, tapY, this.callbacks.onTroll(), "power");
      return;
    }
    // An intruder in my mine: the nearest within a thumb's reach of the tap, over the crystal and the heroes.
    const intruder = this.me.intruders.under(tapX, tapY);
    if (intruder) {
      const { text, counted } = this.callbacks.onChase(intruder.spot.attack, intruder.spot.index);
      if (counted) intruder.bump = 1;
      if (text) this.tags.float(tapX, tapY, text, counted ? "power" : "loss");
      return;
    }
    const stand = this.me.heroes.under(this.raycaster);
    if (stand) {
      const text = this.callbacks.onHero(stand.spot.hero);
      if (stand.spot.state === "ready") stand.jump = 1;
      this.tags.float(tapX, tapY, text, "power");
      return;
    }
    if (this.raycaster.intersectObject(this.me.crystal, true).length === 0) return;
    const text = this.callbacks.onMine();
    if (text === null) return;
    this.me.crystal.userData.hit = 1;
    const origin = new THREE.Vector3();
    this.me.crystal.getWorldPosition(origin);
    origin.y += 1.4;
    this.bursts.spawn(origin, themeOf(this.state?.me.skins?.burst));
    // The style of my gains, a decoration of the shop: class num-<variant>.
    const numbers = this.state?.me.decorations?.numbers;
    this.tags.float(tapX, tapY, text, numbers ? `num-${numbers}` : "");
  };

  /** How bright the crystals glow: mine pulses while the mine is open. */
  private glow(intensity: number) {
    this.kit.crystalMaterial.emissiveIntensity = intensity;
    for (const side of [this.me, this.them])
      (side.crystal.userData.material as THREE.MeshStandardMaterial).emissiveIntensity = intensity;
  }

  /** One frame: each part of the scene moves on by `delta` seconds, in this order, then the scene is drawn. */
  private readonly frame = () => {
    this.frameId = requestAnimationFrame(this.frame);
    const delta = Math.min(0.05, this.clock.getDelta());
    const time = this.clock.elapsedTime;
    const state = this.state;
    if (!state) return;
    this.watchSpeed(delta);
    this.slide(delta);
    this.me.animate(state.me, time, delta, this.reduced);
    if (state.them) this.them.animate(state.them, time, delta, this.reduced);
    this.animateCrown(state, time);
    this.mySpeech.animate(state.me.saying, this.me.miner, this.me.layout.minerScale * this.me.scale);
    this.theirSpeech.animate(
      state.them?.saying,
      state.them ? this.them.miner : null,
      this.them.layout.minerScale * this.them.scale,
    );
    this.animateCave(state.open, time, delta);
    this.animateTaps(delta);
    this.troll.animate(state.troll, time, delta, this.reduced);
    this.attacks.animate(state.attacks, time);
    if (this.bloom) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  };

  /** Small phones: drop the glow, the shadows, the ink lines and the see-through jelly when frames run slow. */
  private watchSpeed(delta: number) {
    if (!this.bloom || document.visibilityState !== "visible") return;
    this.frames++;
    if (delta > 1 / 28) this.slowFrames++;
    if (this.frames === WATCHED_FRAMES && this.slowFrames > SLOW_FRAMES_ALLOWED) {
      this.bloom = false;
      this.renderer.shadowMap.enabled = false;
      this.kit.plainJelly();
      this.kit.look.dropInk();
      this.renderer.setPixelRatio(1);
      this.fit();
    }
  }

  /** The side that leads, whose mascot wears the crown; none on a tie. */
  private leader(state: ArenaState): Side | null {
    if (state.me.leads) return this.me;
    return state.them?.leads ? this.them : null;
  }

  /** The crown floats and turns above the leader's mascot. */
  private animateCrown(state: ArenaState, time: number) {
    const leader = this.leader(state);
    this.crown.visible = !!leader?.miner;
    if (!leader?.miner) return;
    leader.miner.getWorldPosition(this.point);
    const minerScale = leader.layout.minerScale * leader.scale;
    // Above the mascot's head.
    this.crown.position.set(this.point.x, this.point.y + minerScale * 1.9 + Math.sin(time * 2.2) * 0.06, this.point.z);
    this.crown.rotation.y = time * 1.4;
    this.crown.scale.setScalar(minerScale * 0.85);
  }

  /** The torches flicker, the crystals glow (mine pulses while it mines), the dust rises and the camera sways. */
  private animateCave(open: boolean, time: number, delta: number) {
    if (this.reduced) {
      this.camera.position.copy(CAMERA);
      this.glow(open ? 1.3 : 0.5);
      this.camera.lookAt(LOOK_AT);
      return;
    }
    this.me.flicker(time);
    this.them.flicker(time);
    this.glow(open ? 1.25 + Math.sin(time * 2) * 0.2 : 0.5);
    this.cave.rise(delta);
    this.camera.position.set(CAMERA.x + Math.sin(time * 0.25) * 0.3, CAMERA.y + Math.sin(time * 0.31) * 0.1, CAMERA.z);
    this.camera.lookAt(LOOK_AT);
  }

  /** My crystal squashes back after a tap; the gems of the taps fly up and fall. */
  private animateTaps(delta: number) {
    const crystal = this.me.crystal;
    const hit = (crystal.userData.hit as number | undefined) ?? 0;
    const restScale = this.me.layout.crystalScale;
    crystal.scale.set(restScale * (1 + hit * 0.06), restScale * (1 - hit * 0.1), restScale * (1 + hit * 0.06));
    crystal.userData.hit = Math.max(0, hit - delta * 8);
    this.bursts.tick(delta);
  }
}

/** Whether this device can draw the arena. */
export function canDraw3D(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}
