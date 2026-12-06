import * as THREE from "three";
import type { Character, Characters, Role } from "./characters.ts";
import type { HeroKind } from "./mascots.ts";
import type { Decor, Theme } from "./themes.ts";
import type { Toolkit } from "./toolkit.ts";

/**
 * Where an outfit goes on each hero: its hat as a dome [centre y, radius] or
 * a crown [top y, radius], its brim and its sides [y, radius], how far the
 * hat leans, whether something in front (goggles, a mask, a visor) must stay
 * clear, whether its back is free for a cape, and whether it has a beard.
 */
interface Fit {
  dome?: [number, number];
  crown?: [number, number];
  brim: [number, number];
  side: [number, number];
  lean: number;
  front: boolean;
  back: boolean;
  beard: boolean;
}
const FITS: Record<HeroKind, Fit> = {
  foreman: { dome: [1.0, 0.25], brim: [1.0, 0.3], side: [1.1, 0.23], lean: 0, front: false, back: true, beard: true },
  engineer: {
    dome: [0.92, 0.225],
    brim: [0.97, 0.235],
    side: [1.02, 0.21],
    lean: 0,
    front: true,
    back: true,
    beard: false,
  },
  ratTamer: {
    crown: [1.43, 0.17],
    brim: [1.06, 0.3],
    side: [1.28, 0.18],
    lean: 0.03,
    front: false,
    back: true,
    beard: false,
  },
  pilferer: {
    dome: [0.92, 0.235],
    brim: [0.95, 0.235],
    side: [1.0, 0.22],
    lean: 0,
    front: true,
    back: false,
    beard: true,
  },
  sentinel: {
    dome: [0.98, 0.25],
    brim: [0.98, 0.25],
    side: [1.07, 0.235],
    lean: 0,
    front: true,
    back: true,
    beard: true,
  },
  ferretBreeder: {
    crown: [1.26, 0.17],
    brim: [1.03, 0.28],
    side: [1.15, 0.18],
    lean: 0,
    front: false,
    back: true,
    beard: true,
  },
};

/** The outfits of the heroes: a dye for each part, then what the theme adds. */
export function createOutfits(toolkit: Toolkit, { halfSphere }: Pick<Characters, "halfSphere">) {
  const { at, bake, glowing, hoop, leaf, material, mesh, random, roughen, specks, steel, tube } = toolkit;
  const obsidian = () =>
    material("#241820", { roughness: 0.32, metalness: 0.35, emissive: "#ff4a00", emissiveIntensity: 0.05 });
  const molten = () =>
    material("#ff8a2a", { emissive: "#ff5a00", emissiveIntensity: 1.3, roughness: 0.4, metalness: 0.3 });
  const ice = () =>
    material("#bfefff", {
      emissive: "#2aa7d6",
      emissiveIntensity: 0.45,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.9,
    });
  const fur = (color = "#f2f8ff") => material(color, { roughness: 1 });
  const tinted = (
    original: THREE.MeshStandardMaterial,
    toward: string,
    share: number,
    options: THREE.MeshStandardMaterialParameters = {},
  ) => material(original.color.clone().lerp(new THREE.Color(toward), share), options);
  type Dye = (original: THREE.MeshStandardMaterial) => THREE.Material;
  /** What each part of a hero becomes: the hat darkens or frosts, the tools turn to hot iron, ice or mossy stone. */
  const DYES: Record<Exclude<Decor, "none">, Partial<Record<Role, Dye>>> = {
    lava: {
      hat: (original) =>
        tinted(original, "#241820", 0.74, {
          roughness: 0.38,
          metalness: 0.35,
          emissive: "#ff4a00",
          emissiveIntensity: 0.05,
        }),
      legs: () => material("#2b1f26"),
      boot: obsidian,
      belt: () => material("#3b2a2f", { roughness: 0.5, metalness: 0.4 }),
      buckle: molten,
      metal: () =>
        material("#e0702a", { emissive: "#ff5a00", emissiveIntensity: 0.55, roughness: 0.35, metalness: 0.5 }),
      wood: obsidian,
      paper: () => material("#5a1d12", { emissive: "#ff5a00", emissiveIntensity: 0.35 }),
      cloth: () => material("#4a2a24"),
      beard: () => material("#a8968c", { roughness: 0.9 }),
      crest: () => glowing("#ff8a2a", "#ff4a00", 1.1),
    },
    snow: {
      hat: (original) => tinted(original, "#eef8ff", 0.3, { roughness: 0.7 }),
      legs: () => material("#4f7fa8"),
      boot: () => fur("#e8f2fb"),
      belt: () => material("#a9d3ee"),
      buckle: steel,
      metal: ice,
      wood: () => material("#d6eefc"),
      paper: () => material("#cfeaff"),
      cloth: () => material("#bcd8ee"),
      beard: () => material("#eaf6ff", { roughness: 0.9 }),
    },
    moss: {
      legs: () => material("#4a3a24"),
      boot: () => material("#5c3d22", { roughness: 0.95 }),
      belt: () => material("#3b7a3a"),
      buckle: () => material("#ff9ad5"),
      metal: () => material("#7d8f68", { roughness: 0.95 }),
      wood: () => material("#6b4a2a"),
      paper: () => material("#5fcf7f"),
      cloth: () => material("#7a6a3a"),
    },
  };
  /** Lumps of fur in a ring: the trim of a hat, a hem, a boot's cuff. */
  function furRing(
    furMaterial: THREE.Material,
    radius: number,
    y: number,
    count: number,
    size: number,
    from = 0,
    to = Math.PI * 2,
  ) {
    const group = new THREE.Group();
    for (let i = 0; i < count; i++) {
      const angle = from + ((to - from) * (i + 0.5)) / count;
      const lump = at(
        mesh(roughen(new THREE.DodecahedronGeometry(size, 0), size * 0.2), furMaterial),
        Math.sin(angle) * radius,
        y + (random() - 0.5) * 0.01,
        Math.cos(angle) * radius,
      );
      lump.scale.y = 0.8;
      group.add(lump);
    }
    return group;
  }
  /** A cape hanging from the neck, its hem in another material; it sways a little. */
  function cape(cloth: THREE.Material, hem: THREE.Material | null) {
    const from = Math.PI - 1.1,
      span = 2.2;
    const pivot = at(new THREE.Group(), 0, 0.73, -0.02);
    pivot.add(at(mesh(new THREE.CylinderGeometry(0.21, 0.33, 0.56, 16, 4, true, from, span), cloth), 0, -0.28, 0));
    if (hem)
      pivot.add(at(mesh(new THREE.CylinderGeometry(0.333, 0.338, 0.05, 16, 1, true, from, span), hem), 0, -0.545, 0));
    return pivot;
  }
  /** Lava Forge: an obsidian hat with horns and a seam of lava, armoured shoulders, a cape with a glowing hem, rising embers. */
  function lavaOutfit(character: Character, still: THREE.Group, capes: THREE.Object3D[], fit: Fit) {
    const [sideY, sideRadius] = fit.side,
      [brimY, brimRadius] = fit.brim;
    const horn = material("#2b1f26", { roughness: 0.4, metalness: 0.2 }),
      hot = molten(),
      dark = obsidian();
    for (const side of [-1, 1]) {
      const hornTube = tube(
        [
          [0, 0, 0],
          [side * 0.09, 0.03, 0],
          [side * 0.15, 0.1, 0],
          [side * 0.16, 0.21, -0.02],
        ],
        [0.05, 0.04, 0.026, 0.004],
        horn,
      );
      const band = mesh(new THREE.TorusGeometry(0.05, 0.014, 6, 14), hot);
      band.rotation.y = Math.PI / 2;
      hornTube.add(band);
      hornTube.position.set(side * sideRadius * 0.92 + fit.lean, sideY, 0);
      still.add(hornTube);
    }
    still.add(
      hoop(brimRadius + 0.004, 0.014, hot, brimY + 0.025),
      hoop(0.205, 0.05, dark, 0.71),
      hoop(0.214, 0.012, hot, 0.735),
    );
    for (const side of [-1, 1]) {
      const pad = at(new THREE.Group(), side * 0.25, 0.74, 0);
      pad.rotation.z = -side * 0.45;
      const plate = halfSphere(0.12, dark);
      plate.scale.set(1, 0.75, 1.05);
      const spike = at(mesh(new THREE.ConeGeometry(0.03, 0.14, 6), dark), side * 0.02, 0.13, 0);
      spike.rotation.z = -side * 0.25;
      const crack = at(mesh(new THREE.BoxGeometry(0.014, 0.014, 0.17), hot), 0, 0.085, 0);
      crack.rotation.y = 0.5;
      pad.add(plate, spike, crack, at(mesh(new THREE.SphereGeometry(0.014, 8, 6), hot), side * 0.035, 0.2, 0));
      still.add(pad);
    }
    if (fit.back)
      capes.push(
        cape(material("#6e1a10", { side: THREE.DoubleSide, roughness: 0.8 }), glowing("#ff8a2a", "#ff4a00", 1.6)),
      );
    for (const x of [-0.1, 0.1]) still.add(at(mesh(new THREE.BoxGeometry(0.1, 0.012, 0.012), hot), x, 0.06, 0.14));
    const embers = specks(
      14,
      new THREE.OctahedronGeometry(0.022, 0),
      glowing("#ffd08a", "#ff7a00", 3),
      (speck, time) => {
        const fraction = (speck.phase + time * speck.speed) % 1;
        speck.object.position.set(
          Math.cos(speck.angle + fraction * 2) * speck.radius,
          0.15 + fraction * 1.5,
          Math.sin(speck.angle + fraction * 2) * speck.radius,
        );
        speck.object.scale.setScalar(Math.sin(fraction * Math.PI) * 1.3);
        speck.object.rotation.set(time * 3, time * 2, 0);
      },
    );
    character.add(embers.swarm);
    return embers.tick;
  }
  /** Frost Cave: snow, fur and icicles on the hat, a striped scarf, a fur cloak and boots, falling snow and a puff of breath. */
  function frostOutfit(character: Character, still: THREE.Group, capes: THREE.Object3D[], fit: Fit) {
    const [brimY, brimRadius] = fit.brim;
    const snow = fur("#ffffff"),
      soft = fur(),
      icy = ice();
    if (fit.dome)
      still.add(
        at(
          mesh(new THREE.SphereGeometry(fit.dome[1] + 0.016, 20, 8, 0, Math.PI * 2, 0, 0.78), snow),
          0,
          fit.dome[0],
          0,
        ),
      );
    else if (fit.crown) {
      const cap = at(
        mesh(new THREE.SphereGeometry(fit.crown[1] * 1.08, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2), snow),
        fit.lean,
        fit.crown[0] - 0.01,
        0,
      );
      cap.scale.y = 0.4;
      still.add(cap);
    }
    still.add(furRing(soft, brimRadius + 0.012, brimY + 0.012, 18, 0.042));
    // Icicles around the brim, none over goggles or a visor.
    for (const angle of fit.front
      ? [Math.PI, Math.PI - 1.5, Math.PI + 1.5, 1.9, -1.9]
      : [Math.PI, 0.9, -0.9, 2.1, -2.1, 0]) {
      const length = 0.07 + random() * 0.06,
        x = Math.sin(angle) * brimRadius * 0.95,
        z = Math.cos(angle) * brimRadius * 0.95;
      still.add(
        tube(
          [
            [x, brimY - 0.005, z],
            [x, brimY - length, z],
          ],
          [0.02, 0.002],
          icy,
        ),
      );
    }
    // A striped scarf, its end hanging in front.
    const wool = material("#5fa8e0", { roughness: 0.95 }),
      stripe = material("#f4fbff", { roughness: 0.95 });
    still.add(hoop(0.195, 0.058, wool, 0.72));
    const end = at(new THREE.Group(), 0.13, 0.66, 0.19);
    end.rotation.set(0.15, 0, 0.18);
    for (let i = 0; i < 4; i++)
      end.add(at(mesh(new THREE.BoxGeometry(0.1, 0.075, 0.03), i % 2 ? stripe : wool), 0, -i * 0.075, 0));
    for (const x of [-0.03, 0, 0.03])
      end.add(at(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 4), stripe), x, -0.31, 0));
    still.add(end);
    for (const side of [-1, 1]) {
      const pad = at(new THREE.Group(), side * 0.24, 0.77, 0);
      for (let i = 0; i < 3; i++)
        pad.add(
          at(
            mesh(roughen(new THREE.DodecahedronGeometry(0.06, 0), 0.012), soft),
            side * (i - 1) * 0.03,
            0,
            (i - 1) * 0.06,
          ),
        );
      still.add(pad);
    }
    if (fit.back) {
      const cloak = cape(material("#dceaf6", { side: THREE.DoubleSide, roughness: 1 }), null);
      cloak.add(furRing(soft, 0.335, -0.55, 11, 0.045, Math.PI - 1.1, Math.PI + 1.1));
      capes.push(cloak);
    }
    for (const x of [-0.1, 0.1]) still.add(furRing(soft, 0.085, 0.1, 8, 0.03).translateX(x));
    if (fit.beard)
      for (const x of [-0.05, 0, 0.05])
        still.add(
          tube(
            [
              [x, 0.5, 0.12],
              [x * 1.2, 0.43, 0.13],
            ],
            [0.015, 0.002],
            icy,
          ),
        );
    const flakes = specks(
      16,
      new THREE.OctahedronGeometry(0.02, 0),
      material("#ffffff", { emissive: "#bfefff", emissiveIntensity: 0.6 }),
      (speck, time) => {
        const fraction = (speck.phase + time * speck.speed * 0.6) % 1;
        speck.object.position.set(
          Math.cos(speck.angle) * (speck.radius + 0.15) + Math.sin(time * 1.5 + speck.angle * 4) * 0.06,
          1.7 - fraction * 1.6,
          Math.sin(speck.angle) * (speck.radius + 0.15),
        );
        speck.object.scale.set(1, 0.35, 1).multiplyScalar(Math.min(1, Math.sin(fraction * Math.PI) * 2));
        speck.object.rotation.y = time + speck.angle;
      },
    );
    character.add(flakes.swarm);
    const breath = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0, depthWrite: false });
    const puff = at(mesh(new THREE.SphereGeometry(1, 12, 10), breath, { cast: false }), 0, 0.84, 0.26);
    puff.visible = false;
    character.add(puff);
    return (time: number) => {
      flakes.tick(time);
      const cycle = (time % 3) / 3;
      puff.visible = cycle < 0.4;
      if (!puff.visible) return;
      const progress = cycle / 0.4;
      puff.scale.setScalar(0.03 + progress * 0.09);
      breath.opacity = 0.6 * (1 - progress);
      puff.position.set(0, 0.84 + progress * 0.04, 0.26 + progress * 0.16);
    };
  }
  /** A small flower of five petals around a gold heart, facing +z. */
  const flower = (color: string) => {
    const bloom = new THREE.Group(),
      petal = material(color);
    for (let i = 0; i < 5; i++)
      bloom.add(
        at(
          mesh(new THREE.SphereGeometry(0.026, 8, 6), petal),
          Math.cos((i / 5) * Math.PI * 2) * 0.032,
          Math.sin((i / 5) * Math.PI * 2) * 0.032,
          0,
        ),
      );
    bloom.add(
      at(
        mesh(
          new THREE.SphereGeometry(0.02, 8, 6),
          material("#ffd86b", { emissive: "#a06a00", emissiveIntensity: 0.4 }),
        ),
        0,
        0,
        0.012,
      ),
    );
    return bloom;
  };
  /** Moss: a crown of leaves with flowers and a mushroom, leaf shoulders and a cloak of leaves, fireflies. */
  function mossOutfit(character: Character, still: THREE.Group, capes: THREE.Object3D[], fit: Fit) {
    const [brimY, brimRadius] = fit.brim,
      greens = ["#3bb37f", "#2f8a4a", "#5fcf7f", "#4f9a4a"];
    /** Puts obj at `angle` around the body, `out` from its axis. */
    const around = (object: THREE.Object3D, angle: number, y: number, out: number) => {
      const holder = new THREE.Group();
      holder.rotation.y = angle;
      holder.add(at(object, 0, y, out));
      still.add(holder);
      return object;
    };
    for (let i = 0; i < 11; i++) {
      const angle = (i / 11) * Math.PI * 2;
      if (fit.front && Math.abs(Math.sin(angle / 2)) < 0.3) continue;
      around(leaf(greens[i % 4]!, 0.15, 0.08), angle, brimY + 0.015, brimRadius - 0.01).rotation.x = 1.15;
    }
    for (const [angle, color] of [
      [fit.front ? 1.2 : -0.55, "#ff9ad5"],
      [fit.front ? -1.25 : 0.45, "#fff3b0"],
      [Math.PI - 0.4, "#ff9ad5"],
    ] as const)
      around(flower(color), angle, brimY + 0.04, brimRadius + 0.02);
    const shroom = at(new THREE.Group(), Math.sin(2.1) * brimRadius, brimY + 0.02, Math.cos(2.1) * brimRadius);
    shroom.add(
      at(mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.07, 8), material("#f4efe6")), 0, 0.035, 0),
      at(halfSphere(0.05, material("#e0603a")), 0, 0.065, 0),
    );
    for (const [x, z] of [
      [0.02, 0.02],
      [-0.022, 0.01],
      [0, -0.025],
    ] as const)
      shroom.add(at(mesh(new THREE.SphereGeometry(0.009, 6, 4), material("#ffffff")), x, 0.1, z));
    still.add(shroom);
    const tuft = at(
      mesh(roughen(new THREE.DodecahedronGeometry(0.08, 0), 0.02), material("#3bb37f", { roughness: 0.95 })),
      fit.lean,
      (fit.dome ? fit.dome[0] + fit.dome[1] : fit.crown![0]) - 0.02,
      0,
    );
    tuft.scale.y = 0.5;
    still.add(tuft);
    // A collar of vine, leaf shoulders, a cloak of leaves.
    still.add(hoop(0.2, 0.026, material("#3b7a3a"), 0.715));
    for (let i = 0; i < 6; i++)
      around(leaf(greens[i % 4]!, 0.12, 0.07), (i / 6) * Math.PI * 2 + 0.3, 0.71, 0.2).rotation.x = 2.3;
    for (const side of [-1, 1]) {
      for (const [scale, color] of [
        [1, "#2f8a4a"],
        [0.75, "#5fcf7f"],
      ] as const) {
        const pad = at(
          mesh(new THREE.SphereGeometry(1, 12, 8), material(color, { roughness: 0.7 })),
          side * 0.27,
          0.77 + (1 - scale) * 0.05,
          0,
        );
        pad.scale.set(0.17 * scale, 0.03, 0.12 * scale);
        pad.rotation.z = -side * 0.35;
        still.add(pad);
      }
    }
    if (fit.back) {
      const cloak = at(new THREE.Group(), 0, 0.73, -0.02);
      let i = 0;
      for (const [y, radius] of [
        [-0.06, 0.23],
        [-0.22, 0.27],
        [-0.38, 0.31],
      ] as const) {
        for (const angle of [Math.PI - 0.95, Math.PI - 0.32, Math.PI + 0.32, Math.PI + 0.95]) {
          const holder = new THREE.Group();
          holder.rotation.y = angle + (y < -0.2 ? 0.16 : 0);
          const blade = at(leaf(greens[i++ % 4]!, 0.24, 0.15), 0, y, radius);
          blade.rotation.set(-0.2, 0, Math.PI);
          holder.add(blade);
          cloak.add(holder);
        }
      }
      capes.push(cloak);
    }
    for (const x of [-0.1, 0.1]) {
      const tuft = at(mesh(roughen(new THREE.DodecahedronGeometry(0.04, 0), 0.01), material("#3bb37f")), x, 0.09, 0.12);
      tuft.scale.y = 0.5;
      still.add(tuft);
    }
    const flies = specks(6, new THREE.SphereGeometry(0.022, 8, 6), glowing("#e8ff6b", "#c8ff3b", 3), (speck, time) => {
      const angle = speck.angle + time * 0.5;
      speck.object.position.set(
        Math.cos(angle) * (speck.radius + 0.25),
        0.4 + speck.phase + Math.sin(time * 1.3 + speck.angle * 5) * 0.1,
        Math.sin(angle) * (speck.radius + 0.25),
      );
      speck.object.scale.setScalar(0.5 + 0.5 * Math.max(0, Math.sin(time * 3 + speck.angle * 7)));
    });
    character.add(flies.swarm);
    return flies.tick;
  }
  /** The builder of each outfit, by the decor of the theme's heroes. */
  const builders: Record<Exclude<Decor, "none">, typeof lavaOutfit> = {
    lava: lavaOutfit,
    snow: frostOutfit,
    moss: mossOutfit,
  };

  /** Dresses a hero in the outfit of a theme: it keeps its hat's shape, its tool and its ring. */
  function outfit(character: Character, kind: HeroKind, theme: Theme) {
    if (theme.hero === "none") return;
    const dyes = DYES[theme.hero];
    const parts: THREE.Mesh[] = [];
    character.traverse((part) => {
      if (part instanceof THREE.Mesh && dyes[part.userData.role as Role]) parts.push(part);
    });
    for (const part of parts)
      part.material = dyes[part.userData.role as Role]!(part.material as THREE.MeshStandardMaterial);
    const still = new THREE.Group(),
      capes: THREE.Object3D[] = [];
    const move = builders[theme.hero](character, still, capes, FITS[kind]);
    character.add(bake(still));
    for (const cape of capes) character.add(bake(cape));
    character.userData.idle = (time) => {
      move(time);
      for (const cape of capes) cape.rotation.x = 0.1 + Math.sin(time * 2.2) * 0.05;
    };
    character.userData.idle(0, 0, 1);
  }

  return { outfit, flower, fur, furRing };
}

export type Outfits = ReturnType<typeof createOutfits>;
