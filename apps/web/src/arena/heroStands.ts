import * as THREE from "three";
import type { HeroSpot, HeroState } from "./arenaState.ts";
import { disposeObject } from "./dispose.ts";
import type { Character, Kit, Pedestal } from "./models.ts";
import { type Layout, placeOn } from "./staging.ts";
import type { TagLayer } from "./tags.ts";
import type { Theme } from "./themes.ts";

// The hired heroes of an island, each on its pedestal in an arc in front of
// the crystal, with a ring that fills as its active comes back, and on my
// island the tag of its power over it.

/** A hero on its pedestal, and its tag (my island only). */
export interface HeroStand {
  spot: HeroSpot;
  pedestal: Pedestal;
  hero: Character;
  tag: HTMLElement | null;
  /** A tap's jump, from 1 down to 0. */
  jump: number;
}

/** The colour of a hero's ring: gold while its active runs, green when ready, grey while it waits. */
const RING_COLORS: Record<HeroState, string> = { on: "#ffd86b", ready: "#5be0a0", wait: "#8a78a8" };

/** The ring's steps around the pedestal. */
const RING_STEPS = 48;

/** Draws a hero's ring as full as its share, in the colour of its state; only when one of them changed. */
function drawRing(pedestal: Pedestal, spot: HeroSpot) {
  const steps = Math.max(1, Math.round(Math.max(0, Math.min(1, spot.share)) * RING_STEPS));
  const parts = pedestal.userData;
  if (parts.steps === steps && parts.state === spot.state) return;
  parts.ring.geometry.dispose();
  parts.ring.geometry = new THREE.RingGeometry(
    0.5,
    0.62,
    RING_STEPS,
    1,
    Math.PI / 2,
    (steps / RING_STEPS) * Math.PI * 2,
  );
  parts.ringMaterial.color.set(RING_COLORS[spot.state]);
  parts.steps = steps;
  parts.state = spot.state;
}

export class HeroStands {
  stands: HeroStand[] = [];
  /** The kinds of heroes the stands were built for; a change builds them again. */
  private key = "";

  /** `theme`: the skin of the heroes; `tags`, on my island only, shows their powers. */
  constructor(
    private readonly kit: Kit,
    private readonly island: THREE.Group,
    private readonly layout: Layout,
    private readonly theme: Theme,
    private readonly tags: TagLayer | null,
  ) {}

  /** Builds the stands again when the hired heroes change; otherwise only takes their new states. */
  sync(heroes: HeroSpot[]) {
    const key = heroes.map((hero) => hero.kind).join(",");
    if (key !== this.key) {
      this.clear();
      this.stands = heroes.slice(0, this.layout.heroes.length).map((spot, i) => {
        const pedestal = placeOn(this.island, this.kit.pedestal(), this.layout.heroes[i]!, this.layout.heroScale);
        const hero = this.kit.character(spot.kind, this.theme);
        hero.position.y = 0.15;
        pedestal.add(hero);
        return { spot, pedestal, hero, tag: this.tags?.tag() ?? null, jump: 0 };
      });
      this.key = key;
    }
    this.stands.forEach((stand, i) => {
      stand.spot = heroes[i] ?? stand.spot;
    });
  }

  /** Frees the stands, with their tags. */
  private clear() {
    for (const stand of this.stands) {
      stand.pedestal.removeFromParent();
      disposeObject(stand.pedestal, this.kit.shared);
      stand.tag?.remove();
    }
    this.stands = [];
  }

  /** The rings fill, a tapped hero jumps and spins, the others look around; the tags follow them. */
  animate(time: number, delta: number, reduced: boolean) {
    this.stands.forEach((stand, i) => {
      const hero = stand.hero;
      drawRing(stand.pedestal, stand.spot);
      stand.jump = Math.max(0, stand.jump - delta * 2.5);
      hero.position.y = 0.15 + Math.sin((1 - stand.jump) * Math.PI) * stand.jump * 0.6;
      if (stand.jump > 0) hero.rotation.y = (1 - stand.jump) * Math.PI * 2;
      else hero.rotation.y = reduced ? 0 : Math.sin(time * 0.8 + i) * 0.15;
      if (!reduced && hero.userData.torso) hero.userData.torso.position.y = 0.47 + Math.sin(time * 2.4 + i) * 0.012;
      if (!reduced) hero.userData.idle?.(time + i, delta, 1);
      stand.pedestal.userData.ring.scale.setScalar(
        stand.spot.state === "ready" && !reduced ? 1 + Math.sin(time * 4 + i) * 0.04 : 1,
      );
      if (stand.tag && this.tags) {
        stand.tag.className = `arena-tag hero ${stand.spot.state}`;
        stand.tag.innerHTML = `<b>${stand.spot.label}</b>${stand.spot.detail}`;
        this.tags.pin(stand.pedestal, 1.75 * this.layout.heroScale, stand.tag);
      }
    });
  }

  /** The stand a ray goes through (a tap), or null. */
  under(raycaster: THREE.Raycaster): HeroStand | null {
    return this.stands.find((stand) => raycaster.intersectObject(stand.pedestal, true).length > 0) ?? null;
  }

  /** Takes the tags off the screen; the stands are freed with their island (Side.dispose). */
  removeTags() {
    for (const stand of this.stands) stand.tag?.remove();
  }
}
