import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { Decorations, Skins } from "@kingofthemine/core";
import {
  createKit,
  type Character,
  type CharacterKind,
  type Hoard,
  type Kit,
  type Pedestal,
  type Torch,
} from "./models.ts";
import { skinsKey, themeOf } from "./themes.ts";

// The arena of the match screen in real-time 3D: your island close up, your
// hired heroes in an arc in front of the crystal, the opponent's island far
// off with their heroes, the bridge with the attacks in flight.
//
// The arena only draws what it is given (ArenaState, computed from the match
// as the server sent it): no rule of the game lives here. Taps go back
// through ArenaCallbacks. It draws in its own animation loop, so React does
// not render at every frame.

export type HeroState = "ready" | "wait" | "on";

export interface HeroSpot {
  /** The Hero enum value, given back to onHero. */
  hero: number;
  kind: CharacterKind;
  state: HeroState;
  /** How full its ring is, from 0 to 1. */
  share: number;
  label: string;
  detail: string;
}

export interface SideState {
  /** The race's miner. */
  miner: CharacterKind;
  /** How big the hoard is, from 0 to 1. */
  hoard: number;
  buildings: { prospector: number; shaft: number; forge: number; box: number; guard: number };
  heroes: HeroSpot[];
  overtime: boolean;
  shielded: boolean;
  automaton: boolean;
  /** The intruders in this mine: rats, thieves, traps and rocks. */
  intruders: IntruderSpot[];
  /** Whether its Guard posts are tapping intruders now. */
  guarding?: boolean;
  leads: boolean;
  /** The skins this side wears; absent for the base look. */
  skins?: Skins;
  /** The decorations this side wears: a hat on its mascot, props at the rim of its island, the style of my gains; absent when none. */
  decorations?: Decorations;
  /** The gesture its mascot plays now (an emote of the shop), or null. */
  gesture?: string | null;
}

/** One intruder in a mine: a rat that eats, a thief that runs to the bridge, a trap that cuts the mining, a rock on a building. */
export interface IntruderSpot {
  /** The attack's id and the intruder's place in it: what a tap names. */
  attack: number;
  index: number;
  kind: "rat" | "thief" | "trap" | "rock";
  /** A trap: its setting (0 Jaw trap, 1 glue, 2 brambles). */
  setting?: number;
  /** A short text before its dots: a trap's cut. */
  label?: string;
  /** Taps it still takes, and took when it landed: the dots over it. */
  taps: number;
  maxTaps: number;
  /** A thief: how far it is on its way to the bridge, from 0 to 1, and how much of the way it runs per second. */
  progress: number;
  speed: number;
  /** A rock: the building it fell on. */
  building?: "prospector" | "shaft" | "forge";
  /** The attacker's look for its attacks. */
  theme?: string;
}

export interface FlyingAttack {
  id: number;
  kind: "rats" | "raid" | "caveIn" | "trap";
  /** A trap: its setting. */
  setting?: number;
  /** Sent by me (it climbs to the opponent), or coming at me. */
  mine: boolean;
  /** From 0 at launch to 1 at arrival. */
  progress: number;
  label: string;
  /** The theme of the sender's attacks. */
  theme?: string;
}

export interface ArenaState {
  me: SideState;
  them: SideState | null;
  attacks: FlyingAttack[];
  /** The troll in the tunnel, while it stands: its health and the tag above it. */
  troll: { hp: number; maxHp: number; label: string } | null;
  /** Whether tapping the crystal mines now. */
  open: boolean;
}

export interface ArenaCallbacks {
  /** A tap on the crystal; returns the text to float (the gain), or null when it did not count. */
  onMine(): string | null;
  /** A tap on one of my heroes; returns the text to float (the power, or why not). */
  onHero(hero: number): string;
  /** A tap on the troll; returns the text to float. */
  onTroll(): string;
  /** A tap on an intruder in my mine: the text to float ("" for none), and whether the tap counted. */
  onChase(attack: number, index: number): { text: string; counted: boolean };
}

// The staging, in world units.
const MY = { at: new THREE.Vector3(0, 0, 1.4), r: 3.4 };
const THEIR = { at: new THREE.Vector3(3.6, 0.9, -8.6), r: 2.6 };
const BRIDGE: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(1.0, 0.32, -1.8), new THREE.Vector3(2.9, 1.22, -6.3)];
const CAMERA = new THREE.Vector3(0.2, 12.8, 17.4);
const LOOK_AT = new THREE.Vector3(0.55, 0.2, -3.4);
/** Half the horizontal field of view, as a tangent: keeps the island's width whatever the stage's shape. */
const HALF_WIDTH = 0.19;
/** The least of the scene shown above and below its middle (tan of half the vertical view): about the phone frame on a laptop. */
const MIN_HALF_HEIGHT = 0.25;

type Spot = [number, number, number?];
interface Layout {
  crystal: Spot;
  crystalScale: number;
  hoard: Spot;
  hoardSize: [number, number, number];
  miner: Spot;
  minerScale: number;
  heroes: Spot[];
  heroScale: number;
  prospector: Spot[];
  shaft: Spot[];
  forge: Spot[];
  box: Spot[];
  /** The Guard posts, at the island's rim. */
  guard: Spot[];
  torches: Spot[];
  /** Where the bridge meets the island: intruders come in and thieves go out there. */
  exit: Spot;
  /** The two bends of a thief's way from the hoard to the bridge. */
  thiefPath: [Spot, Spot];
  intruderScale: number;
  /**
   * Where the props of the shop stand: the low one of the front slot
   * and the tall one of the back slot, at the rim, clear of the intruders'
   * ways, the bridge, the buildings, the Guard posts and the heroes' rings,
   * where they hide nothing that can be tapped.
   */
  front: Spot;
  back: Spot;
  propScale: number;
}
const MY_LAYOUT: Layout = {
  crystal: [0.35, -1.0],
  crystalScale: 1.1,
  hoard: [-1.9, -1.0],
  hoardSize: [1.0, 1.1, 240],
  miner: [1.2, -0.3, -0.35],
  minerScale: 1.45,
  heroes: [
    [-1.55, 1.55, 0.25],
    [0.05, 2.25, 0],
    [1.6, 1.5, -0.25],
  ],
  heroScale: 1.45,
  prospector: [
    [-2.6, 0.6, 0.4],
    [-1.0, -2.4, -0.3],
    [-3.0, -0.4, 0.2],
    [-2.0, -2.3, 0.6],
    [0.0, -2.9, -0.2],
  ],
  shaft: [
    [2.0, -1.6, -0.4],
    [2.95, -0.45, -0.8],
  ],
  forge: [[1.3, -2.6, -0.3]],
  box: [[2.75, 0.55, -0.5]],
  guard: [
    [1.2, 2.75, -0.3],
    [-1.1, 2.8, 0.3],
    [-2.65, 1.45, 0.5],
  ],
  torches: [
    [-2.8, -1.7],
    [2.9, 1.6],
  ],
  exit: [1.0, -3.2],
  thiefPath: [
    [-0.6, 2.1],
    [2.4, 1.3],
  ],
  intruderScale: 1.35,
  // The front prop on the right, between the strongbox and the torch; the back one behind the far prospectors.
  front: [2.85, 1.2, 0.45],
  back: [-0.85, -3.1, 0.1],
  propScale: 1,
};
const THEIR_LAYOUT: Layout = {
  crystal: [0.7, -0.6],
  crystalScale: 0.8,
  hoard: [-0.9, -0.8],
  hoardSize: [0.8, 0.9, 180],
  miner: [0.1, -0.2, -0.4],
  minerScale: 1.3,
  heroes: [
    [-0.9, 1.4, 0.2],
    [0.4, 1.65, 0],
    [1.5, 1.0, -0.2],
  ],
  heroScale: 1.15,
  prospector: [
    [-1.8, 0.4, 0.5],
    [-1.9, -0.7, 0.2],
  ],
  shaft: [[1.8, -0.5, 0.3]],
  forge: [[1.0, -1.8, 0]],
  box: [[-0.6, -1.9, 0]],
  guard: [
    [-1.85, 1.35, 0.4],
    [2.1, 0.3, -0.4],
    [-0.2, 0.8, 0],
  ],
  torches: [[1.9, -1.6]],
  exit: [-0.7, 2.3],
  thiefPath: [
    [-1.7, 0.5],
    [-1.4, 1.8],
  ],
  intruderScale: 1.05,
  // Their front rim is lined with the heroes' rings and the bridge: both props stand at the back.
  front: [-0.2, -2.45, 0],
  back: [-1.4, -2.0, 0.3],
  propScale: 0.85,
};

interface HeroModel {
  spot: HeroSpot;
  base: Pedestal;
  who: Character;
  tag?: HTMLElement;
  jump: number;
}

/** An intruder's model on an island, and the dots over it (my island only). */
interface IntruderModel {
  spot: IntruderSpot;
  obj: THREE.Group;
  pip: HTMLElement | null;
  /** A rat's next spot; a thief's start, by the hoard. */
  to: [number, number];
  /** A thief's progress, run on between two reads of the match. */
  progress: number;
  /** A tap's bounce, from 1 down to 0. */
  bump: number;
  /** Leaving: from 1 down to 0, then gone; 0 while it stays. */
  leaving: number;
}

/** An intruder's size, against a rat's. */
function intruderSize(kind: IntruderSpot["kind"]): number {
  if (kind === "thief") return 0.62;
  if (kind === "rock") return 2.1;
  if (kind === "trap") return 1.15;
  return 1;
}

/** Where the rocks of a cave-in fall around the building they stop, one after the other. */
const ROCKS_AROUND: Array<[number, number]> = [
  [-0.55, 0.5],
  [0.4, 0.55],
  [-0.6, -0.35],
  [0.3, -0.5],
];

/** A coordinate of a mote of dust, by its axis (0 x, 1 y, 2 z): across the cave, from the floor up, from near to far. */
function dustCoordinate(axis: number, rand: () => number): number {
  if (axis === 0) return (rand() - 0.5) * 20;
  if (axis === 1) return rand() * 10 - 2;
  return rand() * -20 + 6;
}

/** The colour of a hero's ring: gold while its active runs, green when ready, grey while it waits. */
const RING_COLORS: Record<HeroState, string> = { on: "#ffd86b", ready: "#5be0a0", wait: "#8a78a8" };

/** A guard post's lantern: pale blue at rest; while it guards, light blue, white at the height of a jab (`flash`, 0 to 1). */
function lanternColor(guarding: boolean | undefined, flash: number): string {
  if (!guarding) return "#9fe0ff";
  return flash > 0.3 ? "#ffffff" : "#bfeaff";
}

/** How high above an intruder its taps (pips) float. */
function pipHeight(kind: IntruderSpot["kind"], intruderScale: number): number {
  if (kind === "thief") return 1.15 * intruderScale;
  if (kind === "rock") return 0.75;
  if (kind === "trap") return 0.55;
  return 0.5;
}

/** The taps an intruder still takes, over it: a dot each, or a bar past 6; a trap's cut above them. */
function showTaps(pip: HTMLElement, { taps, maxTaps, kind, label }: IntruderSpot) {
  const dots = maxTaps <= 6;
  pip.className = `arena-pips ${kind}${dots ? "" : " bar"}`;
  pip.style.display = "";
  const cut = label ? `<b class="cut">${label}</b>` : "";
  if (dots) {
    pip.innerHTML =
      cut + Array.from({ length: maxTaps }, (_, i) => `<i class="${i < taps ? "" : "off"}"></i>`).join("");
    return;
  }
  const width = Math.round((100 * taps) / Math.max(1, maxTaps));
  pip.innerHTML = `${cut}<span class="track"><i style="width:${width}%"></i></span><b>${taps}</b>`;
}

/** One island with everything that can stand on it. */
class Side {
  readonly island: ReturnType<Kit["island"]>;
  readonly crystal: THREE.Group;
  readonly hoard: Hoard;
  readonly torches: Torch[] = [];
  readonly buildings: Record<keyof SideState["buildings"], THREE.Group[]>;
  readonly shield: THREE.Mesh;
  readonly sparkles: THREE.Points;
  readonly intruders = new Map<string, IntruderModel>();
  miner: Character | null = null;
  minerKind: CharacterKind | null = null;
  /** The hat its mascot wears, and the props at its rim, with the looks they were built with. */
  hat = "";
  props: THREE.Object3D[] = [];
  propKey = "";
  heroes: HeroModel[] = [];
  heroKey = "";
  /** The skins it was built with; a change builds the side again. */
  readonly key: string;

  constructor(
    private readonly kit: Kit,
    readonly layout: Layout,
    readonly radius: number,
    top: string,
    trim: string,
    readonly skins?: Skins,
  ) {
    this.key = skinsKey(skins);
    const building = themeOf(skins?.buildings);
    this.island = kit.island(radius, top, trim, themeOf(skins?.island));
    this.crystal = this.place(kit.crystalCluster(true, themeOf(skins?.crystal)), layout.crystal, layout.crystalScale);
    this.hoard = this.place(kit.hoard(...layout.hoardSize), layout.hoard) as Hoard;
    for (const p of layout.torches) this.torches.push(this.place(kit.torch(), p) as Torch);
    this.buildings = {
      prospector: layout.prospector.map((p) => this.place(kit.prospector(building), p)),
      shaft: layout.shaft.map((p) => this.place(kit.mineShaft(building), p)),
      forge: layout.forge.map((p) => this.place(kit.crystalForge(building), p)),
      box: layout.box.map((p) => this.place(kit.strongbox(building), p)),
      guard: layout.guard.map((p) => this.place(kit.guardPost(building), p, 0.8)),
    };
    this.shield = kit.mesh(
      new THREE.SphereGeometry(radius * 1.02, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({
        color: "#8fd3ff",
        emissive: "#4aa3df",
        emissiveIntensity: 0.7,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      { cast: false },
    );
    this.shield.position.y = 0.3;
    this.island.add(this.shield);
    this.sparkles = new THREE.Points(
      new THREE.BufferGeometry().setAttribute(
        "position",
        new THREE.Float32BufferAttribute(
          Array.from({ length: 90 * 3 }, (_, i) =>
            i % 3 === 1 ? kit.rand() * 2.5 + 0.3 : (kit.rand() - 0.5) * radius * 1.8,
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
  }

  /** Takes the side out of the scene, with the tags of its heroes and the dots of its intruders. */
  remove() {
    this.island.removeFromParent();
    for (const h of this.heroes) h.tag?.remove();
    for (const m of this.intruders.values()) m.pip?.remove();
  }

  /** A spot of the island to run to: away from the crystal, the miner and the props. */
  wanderSpot(): [number, number] {
    const r = this.radius * 0.8,
      [cx, cz] = this.layout.crystal,
      [mx, mz] = this.layout.miner;
    for (;;) {
      const x = (this.kit.rand() * 2 - 1) * r,
        z = (this.kit.rand() * 2 - 1) * r;
      const clear =
        Math.hypot(x - cx, z - cz) > 1.0 &&
        Math.hypot(x - mx, z - mz) > 0.6 &&
        this.props.every((p) => Math.hypot(x - p.position.x, z - p.position.z) > 0.9);
      if (x * x + z * z < r * r && clear) return [x, z];
    }
  }

  /** Brings the intruders in line with the match: new ones come in at the bridge, gone ones leave. */
  syncIntruders(spots: IntruderSpot[], overlay: HTMLElement | null) {
    const seen = new Set<string>();
    for (const spot of spots) {
      const key = `${spot.attack}/${spot.index}`;
      seen.add(key);
      let m = this.intruders.get(key);
      if (!m) {
        m = this.newIntruder(spot, overlay);
        this.intruders.set(key, m);
      }
      if (m.leaving > 0) m.leaving = 0; // a tap the server did not count: it is back
      if (spot.taps < m.spot.taps) m.bump = 1;
      if (Math.abs(spot.progress - m.progress) > 0.08) m.progress = spot.progress;
      m.spot = spot;
    }
    for (const [key, m] of this.intruders) if (!seen.has(key) && m.leaving === 0) m.leaving = 1;
  }

  /** An intruder that just landed; in my mine (with an `overlay`), the tag of the taps it takes too. */
  private newIntruder(spot: IntruderSpot, overlay: HTMLElement | null): IntruderModel {
    const th = themeOf(spot.theme);
    let obj: THREE.Group;
    if (spot.kind === "rat") obj = this.kit.rat(th);
    else if (spot.kind === "rock") obj = this.kit.boulder();
    else if (spot.kind === "trap") obj = this.kit.trap(spot.setting ?? 0);
    else obj = this.kit.thief(th);
    const scale = this.layout.intruderScale * intruderSize(spot.kind);
    obj.scale.multiplyScalar(scale);
    obj.userData.scale = scale;
    const to = this.landIntruder(obj, spot);
    this.island.add(obj);
    let pip: HTMLElement | null = null;
    if (overlay) {
      pip = document.createElement("span");
      overlay.appendChild(pip);
    }
    return { spot, obj, pip, to, progress: spot.progress, bump: 0, leaving: 0 };
  }

  /**
   * Where an intruder comes in, and where it heads first: rats at the bridge,
   * running to a spot of the island; thieves by the hoard, their start; a
   * trap on open ground; rocks around the building they stop.
   */
  private landIntruder(obj: THREE.Group, spot: IntruderSpot): [number, number] {
    const [ex, ez] = this.layout.exit;
    let to: [number, number] = this.wanderSpot();
    if (spot.kind === "rat") obj.position.set(ex + (this.kit.rand() - 0.5) * 0.8, 0.3, ez + 0.3);
    else if (spot.kind === "thief") {
      const [hx, hz] = this.layout.hoard;
      to = [hx + (this.kit.rand() - 0.5) * 1.2, hz + (this.kit.rand() - 0.5) * 1.2];
      obj.position.set(to[0], 0.3, to[1]);
    } else if (spot.kind === "trap") {
      // A trap stays where it fell, on open ground.
      obj.position.set(to[0], 0.3, to[1]);
      obj.rotation.y = this.kit.rand() * 6;
    } else {
      const [bx, bz] = this.layout[spot.building ?? "prospector"][0] ?? [0, 0];
      const [ox, oz] = ROCKS_AROUND[spot.index % ROCKS_AROUND.length]!;
      obj.position.set(bx + ox, 0.3, bz + oz);
      obj.rotation.y = this.kit.rand() * 6;
    }
    return to;
  }

  /** The intruders run, bounce and leave; the dots over mine follow them. */
  animateIntruders(
    dt: number,
    time: number,
    project: (obj: THREE.Object3D, dy: number, el: HTMLElement) => void,
    reduced: boolean,
  ) {
    for (const [key, m] of this.intruders) {
      const o = m.obj,
        base = o.userData.scale as number;
      if (m.leaving > 0) {
        m.leaving -= dt * 2.5;
        o.scale.setScalar(Math.max(0.001, base * m.leaving));
        if (m.spot.kind === "rat") o.position.y += dt * 0.6;
        if (m.pip) m.pip.style.display = "none";
        if (m.leaving <= 0) {
          o.removeFromParent();
          m.pip?.remove();
          this.intruders.delete(key);
        }
        continue;
      }
      m.bump = Math.max(0, m.bump - dt * 5);
      o.scale.setScalar(base * (1 + m.bump * 0.35));
      if (m.spot.kind === "rat") this.runRat(m, dt, reduced);
      else if (m.spot.kind === "thief") this.runThief(m, dt, time, reduced);
      if (m.pip) {
        showTaps(m.pip, m.spot);
        project(o, pipHeight(m.spot.kind, this.layout.intruderScale), m.pip);
      }
    }
  }

  /** A rat runs to its spot, then picks another. */
  private runRat(m: IntruderModel, dt: number, reduced: boolean) {
    const o = m.obj;
    const dx = m.to[0] - o.position.x,
      dz = m.to[1] - o.position.z,
      d = Math.hypot(dx, dz);
    if (d < 0.1) m.to = this.wanderSpot();
    else if (!reduced) {
      o.position.x += (dx / d) * 1.1 * dt;
      o.position.z += (dz / d) * 1.1 * dt;
      o.rotation.y = Math.atan2(dx, dz);
    }
  }

  /** A thief runs from the hoard to the bridge, along a curve, in its own lane. */
  private runThief(m: IntruderModel, dt: number, time: number, reduced: boolean) {
    const o = m.obj;
    m.progress = Math.min(1, m.progress + m.spot.speed * dt);
    const p = m.progress,
      q = 1 - p,
      a = q * q * q,
      b = 3 * q * q * p,
      c = 3 * q * p * p,
      e = p * p * p;
    const [[c1x, c1z], [c2x, c2z]] = this.layout.thiefPath,
      [ex, ez] = this.layout.exit;
    const lane = Math.sin(Math.PI * Math.min(1, p * 1.3)) * ((m.spot.index % 5) - 2) * 0.35;
    const nx = a * m.to[0] + b * c1x + c * c2x + e * ex + lane,
      nz = a * m.to[1] + b * c1z + c * c2z + e * ez;
    if (Math.hypot(nx - o.position.x, nz - o.position.z) > 1e-4)
      o.rotation.y = Math.atan2(nx - o.position.x, nz - o.position.z);
    o.position.set(nx, 0.3 + (reduced ? 0 : Math.abs(Math.sin(time * 14 + m.spot.index)) * 0.05), nz);
  }

  place<T extends THREE.Object3D>(obj: T, [x, z, ry = 0]: Spot, s = 1): T {
    obj.position.set(x, 0.3, z);
    obj.rotation.y = ry;
    obj.scale.multiplyScalar(s);
    this.island.add(obj);
    return obj;
  }

  /** Builds the miner, the props and the heroes again when the race, the decorations or the hired heroes change. */
  sync(state: SideState, overlay: HTMLElement | null) {
    const hat = state.decorations?.hat ?? "";
    if (state.miner !== this.minerKind || hat !== this.hat) {
      if (this.miner) this.island.remove(this.miner);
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
      for (const p of this.props) this.island.remove(p);
      this.props = [];
      for (const [look, spot] of [
        [front, this.layout.front],
        [back, this.layout.back],
      ] as const) {
        const p = look ? this.kit.prop(look) : null;
        if (p) this.props.push(this.place(p, spot, this.layout.propScale));
      }
      this.propKey = `${front},${back}`;
    }
    const key = state.heroes.map((h) => h.kind).join(",");
    if (key !== this.heroKey) {
      for (const h of this.heroes) {
        this.island.remove(h.base);
        h.tag?.remove();
      }
      this.heroes = state.heroes.slice(0, this.layout.heroes.length).map((spot, i) => {
        const base = this.place(this.kit.pedestal(), this.layout.heroes[i]!, this.layout.heroScale);
        const who = this.kit.character(spot.kind, themeOf(this.skins?.heroes));
        who.position.y = 0.15;
        base.add(who);
        let tag: HTMLElement | undefined;
        if (overlay) {
          tag = document.createElement("span");
          overlay.appendChild(tag);
        }
        return { spot, base, who, tag, jump: 0 };
      });
      this.heroKey = key;
    }
    this.heroes.forEach((h, i) => {
      h.spot = state.heroes[i] ?? h.spot;
    });
    for (const [kind, list] of Object.entries(this.buildings) as Array<[keyof SideState["buildings"], THREE.Group[]]>) {
      list.forEach((b, i) => {
        b.visible = i < state.buildings[kind];
      });
    }
  }
}

export class Arena {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly kit = createKit(7);
  private me: Side;
  private them: Side;
  private readonly crown: THREE.Group;
  private readonly curve: THREE.CatmullRomCurve3;
  private readonly dust: THREE.Points;
  private readonly attacks = new Map<number, { obj: THREE.Group; tag: HTMLElement }>();
  private readonly trollModel: THREE.Group;
  private readonly trollTag: HTMLElement;
  private trollHit = 0;
  private readonly bursts: Array<THREE.Mesh & { userData: { v: THREE.Vector3; life: number } }> = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly clock = new THREE.Clock();
  private readonly resize: ResizeObserver;
  private readonly reduced =
    typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  private state: ArenaState | null = null;
  private frameId = 0;
  private width = 1;
  private height = 1;
  private bloom = true;
  private slowFrames = 0;
  private frames = 0;

  constructor(
    private readonly container: HTMLElement,
    private readonly overlay: HTMLElement,
    private readonly callbacks: ArenaCallbacks,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.domElement.className = "arena-canvas";
    container.prepend(this.renderer.domElement);

    const scene = this.scene;
    scene.background = new THREE.Color("#1a1029");
    scene.fog = new THREE.Fog("#1a1029", 17, 38);
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    scene.add(new THREE.HemisphereLight("#9a86e0", "#140b22", 0.75));
    const sun = new THREE.DirectionalLight("#ffe2b8", 1.9);
    sun.position.set(-6, 12, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 45 });
    sun.shadow.bias = -0.0008;
    scene.add(sun);
    const rim = new THREE.DirectionalLight("#8f5bd6", 0.9);
    rim.position.set(6, 4, -10);
    scene.add(rim);

    this.me = new Side(this.kit, MY_LAYOUT, MY.r, "#54467c", "#ffd86b");
    this.me.island.position.copy(MY.at);
    this.them = new Side(this.kit, THEIR_LAYOUT, THEIR.r, "#5e3a58", "#ff7a6b");
    this.them.island.position.copy(THEIR.at);
    scene.add(this.me.island, this.them.island);
    this.crown = this.kit.crown();
    scene.add(this.crown);
    this.trollModel = this.kit.troll();
    this.trollModel.visible = false;
    scene.add(this.trollModel);
    this.trollTag = document.createElement("span");
    this.trollTag.className = "arena-tag troll";

    // The rope bridge.
    const [from, to] = BRIDGE;
    this.curve = new THREE.CatmullRomCurve3([
      from,
      new THREE.Vector3().lerpVectors(from, to, 0.5).add(new THREE.Vector3(0, -0.55, 0)),
      to,
    ]);
    const plankMat = this.kit.mat("#a86b3c");
    const n = Math.round(from.distanceTo(to) / 0.3);
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        p = this.curve.getPointAt(t);
      const plank = this.kit.mesh(new THREE.BoxGeometry(0.62, 0.05, 0.17), plankMat, { receive: true });
      plank.position.copy(p);
      plank.lookAt(p.clone().add(this.curve.getTangentAt(t)));
      scene.add(plank);
    }
    const side = new THREE.Vector3()
      .subVectors(to, from)
      .cross(new THREE.Vector3(0, 1, 0))
      .normalize()
      .multiplyScalar(0.33);
    for (const s of [1, -1]) {
      const pts = this.curve.getPoints(30).map((p) =>
        p
          .clone()
          .addScaledVector(side, s)
          .add(new THREE.Vector3(0, 0.28, 0)),
      );
      scene.add(
        this.kit.mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.02, 5), this.kit.mat("#d9b38a"), {
          cast: false,
        }),
      );
    }

    // Dust in the air, far stalactites.
    const rand = this.kit.rand;
    this.dust = new THREE.Points(
      new THREE.BufferGeometry().setAttribute(
        "position",
        new THREE.Float32BufferAttribute(
          Array.from({ length: 220 * 3 }, (_, i) => dustCoordinate(i % 3, rand)),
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
      const h = 2 + rand() * 4;
      const s = this.kit.mesh(new THREE.ConeGeometry(0.4 + rand() * 0.6, h, 6), this.kit.mat("#120b1e"), {
        cast: false,
      });
      s.rotation.x = Math.PI;
      s.position.set((rand() - 0.5) * 28, 10 - h / 2 + rand(), -16 - rand() * 6);
      scene.add(s);
    }

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.8, 0.5, 0.78));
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
    if (skinsKey(state.me.skins) !== this.me.key)
      this.me = this.rebuild(this.me, MY_LAYOUT, MY, "#54467c", "#ffd86b", state.me.skins);
    if (state.them && skinsKey(state.them.skins) !== this.them.key)
      this.them = this.rebuild(this.them, THEIR_LAYOUT, THEIR, "#5e3a58", "#ff7a6b", state.them.skins);
    this.me.sync(state.me, this.overlay);
    this.me.syncIntruders(state.me.intruders, this.overlay);
    if (state.them) {
      this.them.sync(state.them, null);
      this.them.syncIntruders(state.them.intruders, null);
    }
    this.them.island.visible = !!state.them;
  }

  private rebuild(
    old: Side,
    layout: Layout,
    where: { at: THREE.Vector3; r: number },
    top: string,
    trim: string,
    skins: Skins | undefined,
  ): Side {
    old.remove();
    const side = new Side(this.kit, layout, where.r, top, trim, skins);
    side.island.position.copy(where.at);
    this.scene.add(side.island);
    return side;
  }

  /** How bright the crystals glow: mine pulses while the mine is open. */
  private glow(v: number) {
    this.kit.crystalMat.emissiveIntensity = v;
    for (const side of [this.me, this.them])
      (side.crystal.userData.mat as THREE.MeshStandardMaterial).emissiveIntensity = v;
  }

  dispose() {
    cancelAnimationFrame(this.frameId);
    this.resize.disconnect();
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointer);
    for (const h of this.me.heroes) h.tag?.remove();
    for (const a of this.attacks.values()) a.tag.remove();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const material = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(material)) for (const x of material) x.dispose();
      else material?.dispose();
    });
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private fit() {
    const w = Math.max(1, this.container.clientWidth),
      h = Math.max(1, this.container.clientHeight);
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    // The width of the scene is fixed; on a wide arena (a tablet, a laptop in landscape) the height would
    // shrink and cut the islands, so it keeps at least MIN_HALF_HEIGHT and the scene widens instead.
    this.camera.fov = (2 * Math.atan(Math.max(HALF_WIDTH / this.camera.aspect, MIN_HALF_HEIGHT)) * 180) / Math.PI;
    this.camera.updateProjectionMatrix();
  }

  private readonly onPointer = (ev: PointerEvent) => {
    const r = this.renderer.domElement.getBoundingClientRect();
    const px = ev.clientX - r.left,
      py = ev.clientY - r.top;
    this.raycaster.setFromCamera(new THREE.Vector2((px / r.width) * 2 - 1, -(py / r.height) * 2 + 1), this.camera);
    if (this.trollModel.visible && this.raycaster.intersectObject(this.trollModel, true).length > 0) {
      this.trollHit = 1;
      this.float(px, py, this.callbacks.onTroll(), "power");
      return;
    }
    // An intruder in my mine: the nearest within a thumb's reach of the tap, over the crystal and the heroes.
    let prey: IntruderModel | null = null,
      best = 40;
    for (const m of this.me.intruders.values()) {
      if (m.leaving > 0) continue;
      for (const dy of m.spot.kind === "thief" ? [0.35, 0.9] : [0.2, 0.55]) {
        m.obj.getWorldPosition(this.v);
        this.v.y += dy * this.me.layout.intruderScale;
        this.v.project(this.camera);
        const d = Math.hypot(((this.v.x + 1) / 2) * this.width - px, ((1 - this.v.y) / 2) * this.height - py);
        if (d < best) {
          best = d;
          prey = m;
        }
      }
    }
    if (prey) {
      const { text, counted } = this.callbacks.onChase(prey.spot.attack, prey.spot.index);
      if (counted) prey.bump = 1;
      if (text) this.float(px, py, text, counted ? "power" : "loss");
      return;
    }
    for (const h of this.me.heroes) {
      if (this.raycaster.intersectObject(h.base, true).length === 0) continue;
      const text = this.callbacks.onHero(h.spot.hero);
      if (h.spot.state === "ready") h.jump = 1;
      this.float(px, py, text, "power");
      return;
    }
    if (this.raycaster.intersectObject(this.me.crystal, true).length === 0) return;
    const text = this.callbacks.onMine();
    if (text === null) return;
    this.me.crystal.userData.hit = 1;
    const origin = new THREE.Vector3();
    this.me.crystal.getWorldPosition(origin);
    origin.y += 1.4;
    const b = this.kit.burst(themeOf(this.state?.me.skins?.burst));
    for (let i = 0; i < 8; i++) {
      const g = this.kit.mesh(b.geo, b.mat, { cast: false }) as THREE.Mesh & {
        userData: { v: THREE.Vector3; life: number };
      };
      g.position.copy(origin);
      const a = this.kit.rand() * Math.PI * 2;
      g.userData = {
        v: new THREE.Vector3(
          Math.cos(a) * (1 + this.kit.rand() * 1.5),
          3 + this.kit.rand() * 2.5,
          Math.sin(a) * (1 + this.kit.rand() * 1.5),
        ),
        life: 0.9,
      };
      this.scene.add(g);
      this.bursts.push(g);
    }
    // The style of my gains, a decoration of the shop: class num-<look>.
    const numbers = this.state?.me.decorations?.numbers;
    this.float(px, py, text, numbers ? `num-${numbers}` : "");
  };

  private float(x: number, y: number, text: string, cls: string) {
    const f = document.createElement("span");
    f.className = `arena-float ${cls}`;
    f.textContent = text;
    f.style.left = `${x}px`;
    f.style.top = `${y - 30}px`;
    this.overlay.appendChild(f);
    setTimeout(() => f.remove(), 900);
  }

  private readonly v = new THREE.Vector3();
  private project(obj: THREE.Object3D, dy: number, el: HTMLElement) {
    obj.getWorldPosition(this.v);
    this.v.y += dy;
    this.v.project(this.camera);
    el.style.left = `${((this.v.x + 1) / 2) * this.width}px`;
    el.style.top = `${((1 - this.v.y) / 2) * this.height}px`;
    el.style.display = this.v.z > 1 ? "none" : "";
  }

  private ring(base: Pedestal, spot: HeroSpot) {
    const steps = Math.max(1, Math.round(Math.max(0, Math.min(1, spot.share)) * 48));
    const u = base.userData;
    if (u.steps === steps && u.state === spot.state) return;
    u.ring.geometry.dispose();
    u.ring.geometry = new THREE.RingGeometry(0.5, 0.62, 48, 1, Math.PI / 2, (steps / 48) * Math.PI * 2);
    u.ringMat.color.set(RING_COLORS[spot.state]);
    u.steps = steps;
    u.state = spot.state;
  }

  private animateSide(side: Side, s: SideState, time: number, dt: number) {
    side.hoard.userData.fill(s.hoard);
    side.hoard.visible = true;
    side.shield.visible = s.shielded;
    if (s.shielded) (side.shield.material as THREE.MeshStandardMaterial).opacity = 0.13 + Math.sin(time * 3) * 0.04;
    side.sparkles.visible = s.overtime || s.automaton;
    (side.sparkles.material as THREE.PointsMaterial).color.set(s.overtime ? "#ffd86b" : "#8fe3ff");
    side.island.userData.ringMat.emissiveIntensity = s.overtime ? 1.4 + Math.sin(time * 6) * 0.4 : 0.22;
    if (side.sparkles.visible) {
      const p = side.sparkles.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        let y = p.getY(i) + dt * 1.2;
        if (y > 3) y = 0.3;
        p.setY(i, y);
      }
      p.needsUpdate = true;
    }
    side.animateIntruders(dt, time, (obj, dy, el) => this.project(obj, dy, el), this.reduced);
    // Guard posts tap once a second while intruders are in their mine: the spear jabs, the lantern flashes.
    const jab = s.guarding && !this.reduced ? time % 1 : 1;
    for (const g of side.buildings.guard) {
      if (!g.visible) continue;
      const u = g.userData as { spear: THREE.Group; lanternMat: THREE.MeshBasicMaterial; light: THREE.PointLight };
      const k = jab < 0.25 ? Math.sin((jab / 0.25) * Math.PI) : 0;
      u.spear.rotation.x = 0.7 + k * 0.9;
      u.lanternMat.color.set(lanternColor(s.guarding, k));
      u.light.intensity = s.guarding ? 1.8 + k * 2 : 1.2;
    }
    side.heroes.forEach((h, i) => {
      this.ring(h.base, h.spot);
      h.jump = Math.max(0, h.jump - dt * 2.5);
      h.who.position.y = 0.15 + Math.sin((1 - h.jump) * Math.PI) * h.jump * 0.6;
      // A hero spins once when tapped, and otherwise looks around.
      if (h.jump > 0) h.who.rotation.y = (1 - h.jump) * Math.PI * 2;
      else h.who.rotation.y = this.reduced ? 0 : Math.sin(time * 0.8 + i) * 0.15;
      if (!this.reduced && h.who.userData.torso)
        h.who.userData.torso.position.y = 0.47 + Math.sin(time * 2.4 + i) * 0.012;
      if (!this.reduced) h.who.userData.idle?.(time + i, dt, 1);
      h.base.userData.ring.scale.setScalar(
        h.spot.state === "ready" && !this.reduced ? 1 + Math.sin(time * 4 + i) * 0.04 : 1,
      );
      if (h.tag) {
        h.tag.className = `arena-tag hero ${h.spot.state}`;
        h.tag.innerHTML = `<b>${h.spot.label}</b>${h.spot.detail}`;
        this.project(h.base, 1.75 * side.layout.heroScale, h.tag);
      }
    });
    const miner = side.miner;
    if (miner && !this.reduced) {
      if (miner.userData.flying) miner.position.y = 0.3 + Math.sin(time * 2) * 0.12;
      else if (miner.userData.armR) {
        const swing = (time * 1.1 + (side === this.them ? 1.3 : 0)) % 1.6;
        miner.userData.armR.rotation.x =
          swing < 0.35 ? -2.6 + (swing / 0.35) * 2.2 : -0.4 - ((swing - 0.35) / 1.25) * 2.2;
      }
    }
    if (miner) this.gesture(miner, side.layout, s.gesture ?? null, time);
    // The slime's jelly sways, livelier while it dances.
    if (miner && !this.reduced)
      miner.userData.idle?.(
        time,
        dt,
        s.gesture === "dance" || s.gesture === "laugh" || s.gesture === "stomp" ? 2.4 : 1,
      );
  }

  /** The mascot plays a gesture of the shop: it dances, laughs, waves, raises a fist, stomps or shivers. */
  private gesture(miner: Character, layout: Layout, gesture: string | null, time: number) {
    const [x, z, ry = 0] = layout.miner;
    const u = miner.userData as Character["userData"] & { armLz?: number };
    if (u.armL) u.armLz ??= u.armL.rotation.z;
    if (!u.flying) miner.position.y = 0.3;
    miner.position.x = x;
    miner.position.z = z;
    miner.rotation.y = ry;
    if (u.armL && u.armLz !== undefined) u.armL.rotation.z = u.armLz;
    u.squish?.scale.set(1, 1, 1);
    if (!gesture || this.reduced) return;
    // A slime squashes and stretches as it moves.
    if (u.squish && (gesture === "dance" || gesture === "laugh" || gesture === "stomp")) {
      const k = Math.abs(Math.sin(time * (gesture === "laugh" ? 16 : 9)));
      u.squish.scale.set(1 + k * 0.1, 1 - k * 0.16, 1 + k * 0.1);
    }
    if (gesture === "dance") {
      miner.rotation.y = ry + Math.sin(time * 9) * 0.7;
      miner.position.y += Math.abs(Math.sin(time * 9)) * 0.18;
    } else if (gesture === "laugh") miner.position.y += Math.abs(Math.sin(time * 16)) * 0.1;
    else if (gesture === "stomp") miner.position.y += Math.abs(Math.sin(time * 6)) * 0.35;
    else if (gesture === "shiver") miner.position.x = x + Math.sin(time * 45) * 0.04;
    else if (gesture === "wave" && u.armL) u.armL.rotation.z = -2.5 + Math.sin(time * 10) * 0.35;
    else if (gesture === "fist") {
      if (u.armR) u.armR.rotation.x = -3.0;
      miner.position.y += Math.abs(Math.sin(time * 5)) * 0.12;
    }
  }

  /** One frame: each part of the scene moves on by dt, in this order, then the scene is drawn. */
  private readonly frame = () => {
    this.frameId = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, this.clock.getDelta());
    const time = this.clock.elapsedTime;
    const st = this.state;
    if (!st) return;
    this.watchSpeed(dt);
    this.animateSide(this.me, st.me, time, dt);
    if (st.them) this.animateSide(this.them, st.them, time, dt);
    this.animateCrown(st, time);
    this.animateCave(st.open, time, dt);
    this.animateTaps(dt);
    this.animateTroll(st.troll, time, dt);
    this.animateAttacks(st.attacks, time);
    if (this.bloom) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  };

  /** Small phones: drop the glow, the shadows and the see-through jelly when frames run slow. */
  private watchSpeed(dt: number) {
    if (!this.bloom || document.visibilityState !== "visible") return;
    this.frames++;
    if (dt > 1 / 28) this.slowFrames++;
    if (this.frames === 120 && this.slowFrames > 60) {
      this.bloom = false;
      this.renderer.shadowMap.enabled = false;
      this.kit.plainJelly();
      this.renderer.setPixelRatio(1);
      this.fit();
    }
  }

  /** The side that leads, whose mascot wears the crown; none on a tie. */
  private leader(st: ArenaState): Side | null {
    if (st.me.leads) return this.me;
    return st.them?.leads ? this.them : null;
  }

  /** The crown floats and turns above the leader's mascot. */
  private animateCrown(st: ArenaState, time: number) {
    const leader = this.leader(st);
    this.crown.visible = !!leader?.miner;
    if (!leader?.miner) return;
    leader.miner.getWorldPosition(this.v);
    const s = leader.layout.minerScale;
    // Above the mascot's head.
    this.crown.position.set(this.v.x, this.v.y + s * 1.9 + Math.sin(time * 2.2) * 0.06, this.v.z);
    this.crown.rotation.y = time * 1.4;
    this.crown.scale.setScalar(s * 0.85);
  }

  /** The torches flicker, the crystals glow (mine pulses while it mines), the dust rises and the camera sways. */
  private animateCave(open: boolean, time: number, dt: number) {
    if (this.reduced) {
      this.camera.position.copy(CAMERA);
      this.glow(open ? 1.3 : 0.5);
      this.camera.lookAt(LOOK_AT);
      return;
    }
    for (const tc of [...this.me.torches, ...this.them.torches]) {
      const k =
        0.85 + Math.sin(time * 17 + tc.userData.seed) * 0.08 + Math.sin(time * 7.3 + tc.userData.seed * 2) * 0.07;
      tc.userData.light.intensity = 3.2 * k;
      tc.userData.flame.scale.set(1, k * 1.1, 1);
    }
    this.glow(open ? 1.25 + Math.sin(time * 2) * 0.2 : 0.5);
    const pos = this.dust.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) + dt * 0.15;
      if (y > 8) y = -2;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
    this.camera.position.set(CAMERA.x + Math.sin(time * 0.25) * 0.3, CAMERA.y + Math.sin(time * 0.31) * 0.1, CAMERA.z);
    this.camera.lookAt(LOOK_AT);
  }

  /** My crystal squashes back after a tap; the gems of the taps fly up and fall. */
  private animateTaps(dt: number) {
    const crystal = this.me.crystal;
    const hit = (crystal.userData.hit as number | undefined) ?? 0;
    const s0 = MY_LAYOUT.crystalScale;
    crystal.scale.set(s0 * (1 + hit * 0.06), s0 * (1 - hit * 0.1), s0 * (1 + hit * 0.06));
    crystal.userData.hit = Math.max(0, hit - dt * 8);
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const g = this.bursts[i]!;
      g.userData.v.y -= 9.8 * dt;
      g.position.addScaledVector(g.userData.v, dt);
      g.rotation.x += dt * 8;
      g.userData.life -= dt;
      if (g.userData.life <= 0) {
        this.scene.remove(g);
        this.bursts.splice(i, 1);
      }
    }
  }

  /** The troll stands in the middle of the bridge while it is out; a hit makes it reel. */
  private animateTroll(troll: ArenaState["troll"], time: number, dt: number) {
    this.trollModel.visible = !!troll;
    if (!troll) {
      if (this.trollTag.isConnected) this.trollTag.remove();
      return;
    }
    if (!this.trollTag.isConnected) this.overlay.appendChild(this.trollTag);
    const p = this.curve.getPointAt(0.5);
    this.trollModel.position.set(p.x, p.y + 0.05, p.z);
    this.trollModel.scale.setScalar(1.15);
    this.trollHit = Math.max(0, this.trollHit - dt * 4);
    this.trollModel.rotation.z = this.reduced ? 0 : Math.sin(time * 1.6) * 0.04 + this.trollHit * 0.25;
    this.trollTag.textContent = troll.label;
    this.project(this.trollModel, 2.1, this.trollTag);
  }

  /** Attacks in flight walk the bridge, their tags following them; the ones that arrived leave the scene. */
  private animateAttacks(attacks: FlyingAttack[], time: number) {
    const seen = new Set<number>();
    for (const a of attacks) {
      seen.add(a.id);
      const model = this.attacks.get(a.id) ?? this.newAttack(a);
      const t = Math.max(0, Math.min(1, a.mine ? a.progress : 1 - a.progress));
      const p = this.curve.getPointAt(t),
        tan = this.curve.getTangentAt(t);
      model.obj.position.copy(p).add(new THREE.Vector3(0, 0.04 + Math.abs(Math.sin(time * 12)) * 0.03, 0));
      model.obj.lookAt(p.clone().add(a.mine ? tan : tan.negate()));
      model.tag.textContent = a.label;
      this.project(model.obj, 0.75, model.tag);
    }
    for (const [id, model] of this.attacks) {
      if (seen.has(id)) continue;
      this.scene.remove(model.obj);
      model.tag.remove();
      this.attacks.delete(id);
    }
  }

  /** An attack that just left, on the bridge, with its tag. */
  private newAttack(a: FlyingAttack): { obj: THREE.Group; tag: HTMLElement } {
    const th = themeOf(a.theme);
    let obj: THREE.Group;
    if (a.kind === "rats") obj = this.kit.rat(th);
    else if (a.kind === "caveIn") obj = this.kit.boulder();
    else if (a.kind === "trap") obj = this.kit.trap(a.setting ?? 0);
    else obj = this.kit.raidSack(th);
    if (a.kind === "trap") obj.scale.setScalar(0.7);
    const tag = document.createElement("span");
    tag.className = `arena-tag ${a.mine ? "out" : "in"}`;
    this.overlay.appendChild(tag);
    this.scene.add(obj);
    const model = { obj, tag };
    this.attacks.set(a.id, model);
    return model;
  }
}

/** Whether this device can draw the arena. */
export function canDraw3D(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}
