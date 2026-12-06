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
export function createOutfits(tk: Toolkit, { halfSphere }: Pick<Characters, "halfSphere">) {
  const { at, bake, glowing, hoop, leaf, mat, mesh, rand, roughen, specks, steel, tube } = tk;
  const obsidian = () =>
    mat("#241820", { roughness: 0.32, metalness: 0.35, emissive: "#ff4a00", emissiveIntensity: 0.05 });
  const molten = () => mat("#ff8a2a", { emissive: "#ff5a00", emissiveIntensity: 1.3, roughness: 0.4, metalness: 0.3 });
  const ice = () =>
    mat("#bfefff", {
      emissive: "#2aa7d6",
      emissiveIntensity: 0.45,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.9,
    });
  const fur = (c = "#f2f8ff") => mat(c, { roughness: 1 });
  const tinted = (
    m: THREE.MeshStandardMaterial,
    toward: string,
    k: number,
    o: THREE.MeshStandardMaterialParameters = {},
  ) => mat(m.color.clone().lerp(new THREE.Color(toward), k), o);
  type Dye = (m: THREE.MeshStandardMaterial) => THREE.Material;
  /** What each part of a hero becomes: the hat darkens or frosts, the tools turn to hot iron, ice or mossy stone. */
  const DYES: Record<Exclude<Decor, "none">, Partial<Record<Role, Dye>>> = {
    lava: {
      hat: (m) =>
        tinted(m, "#241820", 0.74, { roughness: 0.38, metalness: 0.35, emissive: "#ff4a00", emissiveIntensity: 0.05 }),
      legs: () => mat("#2b1f26"),
      boot: obsidian,
      belt: () => mat("#3b2a2f", { roughness: 0.5, metalness: 0.4 }),
      buckle: molten,
      metal: () => mat("#e0702a", { emissive: "#ff5a00", emissiveIntensity: 0.55, roughness: 0.35, metalness: 0.5 }),
      wood: obsidian,
      paper: () => mat("#5a1d12", { emissive: "#ff5a00", emissiveIntensity: 0.35 }),
      cloth: () => mat("#4a2a24"),
      beard: () => mat("#a8968c", { roughness: 0.9 }),
      crest: () => glowing("#ff8a2a", "#ff4a00", 1.1),
    },
    snow: {
      hat: (m) => tinted(m, "#eef8ff", 0.3, { roughness: 0.7 }),
      legs: () => mat("#4f7fa8"),
      boot: () => fur("#e8f2fb"),
      belt: () => mat("#a9d3ee"),
      buckle: steel,
      metal: ice,
      wood: () => mat("#d6eefc"),
      paper: () => mat("#cfeaff"),
      cloth: () => mat("#bcd8ee"),
      beard: () => mat("#eaf6ff", { roughness: 0.9 }),
    },
    moss: {
      legs: () => mat("#4a3a24"),
      boot: () => mat("#5c3d22", { roughness: 0.95 }),
      belt: () => mat("#3b7a3a"),
      buckle: () => mat("#ff9ad5"),
      metal: () => mat("#7d8f68", { roughness: 0.95 }),
      wood: () => mat("#6b4a2a"),
      paper: () => mat("#5fcf7f"),
      cloth: () => mat("#7a6a3a"),
    },
  };
  /** Lumps of fur in a ring: the trim of a hat, a hem, a boot's cuff. */
  function furRing(m: THREE.Material, r: number, y: number, n: number, size: number, from = 0, to = Math.PI * 2) {
    const g = new THREE.Group();
    for (let i = 0; i < n; i++) {
      const a = from + ((to - from) * (i + 0.5)) / n;
      const lump = at(
        mesh(roughen(new THREE.DodecahedronGeometry(size, 0), size * 0.2), m),
        Math.sin(a) * r,
        y + (rand() - 0.5) * 0.01,
        Math.cos(a) * r,
      );
      lump.scale.y = 0.8;
      g.add(lump);
    }
    return g;
  }
  /** A cape hanging from the neck, its hem in another material; it sways a little. */
  function cape(cloth: THREE.Material, hem: THREE.Material | null) {
    const from = Math.PI - 1.1,
      len = 2.2;
    const pivot = at(new THREE.Group(), 0, 0.73, -0.02);
    pivot.add(at(mesh(new THREE.CylinderGeometry(0.21, 0.33, 0.56, 16, 4, true, from, len), cloth), 0, -0.28, 0));
    if (hem)
      pivot.add(at(mesh(new THREE.CylinderGeometry(0.333, 0.338, 0.05, 16, 1, true, from, len), hem), 0, -0.545, 0));
    return pivot;
  }
  /** Lava Forge: an obsidian hat with horns and a seam of lava, armoured shoulders, a cape with a glowing hem, rising embers. */
  function lavaOutfit(c: Character, still: THREE.Group, capes: THREE.Object3D[], fit: Fit) {
    const [sy, sr] = fit.side,
      [by, br] = fit.brim;
    const horn = mat("#2b1f26", { roughness: 0.4, metalness: 0.2 }),
      hot = molten(),
      dark = obsidian();
    for (const s of [-1, 1]) {
      const h = tube(
        [
          [0, 0, 0],
          [s * 0.09, 0.03, 0],
          [s * 0.15, 0.1, 0],
          [s * 0.16, 0.21, -0.02],
        ],
        [0.05, 0.04, 0.026, 0.004],
        horn,
      );
      const band = mesh(new THREE.TorusGeometry(0.05, 0.014, 6, 14), hot);
      band.rotation.y = Math.PI / 2;
      h.add(band);
      h.position.set(s * sr * 0.92 + fit.lean, sy, 0);
      still.add(h);
    }
    still.add(hoop(br + 0.004, 0.014, hot, by + 0.025), hoop(0.205, 0.05, dark, 0.71), hoop(0.214, 0.012, hot, 0.735));
    for (const s of [-1, 1]) {
      const pad = at(new THREE.Group(), s * 0.25, 0.74, 0);
      pad.rotation.z = -s * 0.45;
      const plate = halfSphere(0.12, dark);
      plate.scale.set(1, 0.75, 1.05);
      const spike = at(mesh(new THREE.ConeGeometry(0.03, 0.14, 6), dark), s * 0.02, 0.13, 0);
      spike.rotation.z = -s * 0.25;
      const crack = at(mesh(new THREE.BoxGeometry(0.014, 0.014, 0.17), hot), 0, 0.085, 0);
      crack.rotation.y = 0.5;
      pad.add(plate, spike, crack, at(mesh(new THREE.SphereGeometry(0.014, 8, 6), hot), s * 0.035, 0.2, 0));
      still.add(pad);
    }
    if (fit.back)
      capes.push(cape(mat("#6e1a10", { side: THREE.DoubleSide, roughness: 0.8 }), glowing("#ff8a2a", "#ff4a00", 1.6)));
    for (const x of [-0.1, 0.1]) still.add(at(mesh(new THREE.BoxGeometry(0.1, 0.012, 0.012), hot), x, 0.06, 0.14));
    const embers = specks(14, new THREE.OctahedronGeometry(0.022, 0), glowing("#ffd08a", "#ff7a00", 3), (q, time) => {
      const f = (q.p + time * q.sp) % 1;
      q.o.position.set(Math.cos(q.a + f * 2) * q.r, 0.15 + f * 1.5, Math.sin(q.a + f * 2) * q.r);
      q.o.scale.setScalar(Math.sin(f * Math.PI) * 1.3);
      q.o.rotation.set(time * 3, time * 2, 0);
    });
    c.add(embers.swarm);
    return embers.tick;
  }
  /** Frost Cave: snow, fur and icicles on the hat, a striped scarf, a fur cloak and boots, falling snow and a puff of breath. */
  function frostOutfit(c: Character, still: THREE.Group, capes: THREE.Object3D[], fit: Fit) {
    const [by, br] = fit.brim;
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
    still.add(furRing(soft, br + 0.012, by + 0.012, 18, 0.042));
    // Icicles around the brim, none over goggles or a visor.
    for (const a of fit.front
      ? [Math.PI, Math.PI - 1.5, Math.PI + 1.5, 1.9, -1.9]
      : [Math.PI, 0.9, -0.9, 2.1, -2.1, 0]) {
      const len = 0.07 + rand() * 0.06,
        x = Math.sin(a) * br * 0.95,
        z = Math.cos(a) * br * 0.95;
      still.add(
        tube(
          [
            [x, by - 0.005, z],
            [x, by - len, z],
          ],
          [0.02, 0.002],
          icy,
        ),
      );
    }
    // A striped scarf, its end hanging in front.
    const wool = mat("#5fa8e0", { roughness: 0.95 }),
      stripe = mat("#f4fbff", { roughness: 0.95 });
    still.add(hoop(0.195, 0.058, wool, 0.72));
    const end = at(new THREE.Group(), 0.13, 0.66, 0.19);
    end.rotation.set(0.15, 0, 0.18);
    for (let i = 0; i < 4; i++)
      end.add(at(mesh(new THREE.BoxGeometry(0.1, 0.075, 0.03), i % 2 ? stripe : wool), 0, -i * 0.075, 0));
    for (const x of [-0.03, 0, 0.03])
      end.add(at(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 4), stripe), x, -0.31, 0));
    still.add(end);
    for (const s of [-1, 1]) {
      const pad = at(new THREE.Group(), s * 0.24, 0.77, 0);
      for (let i = 0; i < 3; i++)
        pad.add(
          at(
            mesh(roughen(new THREE.DodecahedronGeometry(0.06, 0), 0.012), soft),
            s * (i - 1) * 0.03,
            0,
            (i - 1) * 0.06,
          ),
        );
      still.add(pad);
    }
    if (fit.back) {
      const cloak = cape(mat("#dceaf6", { side: THREE.DoubleSide, roughness: 1 }), null);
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
      mat("#ffffff", { emissive: "#bfefff", emissiveIntensity: 0.6 }),
      (q, time) => {
        const f = (q.p + time * q.sp * 0.6) % 1;
        q.o.position.set(
          Math.cos(q.a) * (q.r + 0.15) + Math.sin(time * 1.5 + q.a * 4) * 0.06,
          1.7 - f * 1.6,
          Math.sin(q.a) * (q.r + 0.15),
        );
        q.o.scale.set(1, 0.35, 1).multiplyScalar(Math.min(1, Math.sin(f * Math.PI) * 2));
        q.o.rotation.y = time + q.a;
      },
    );
    c.add(flakes.swarm);
    const breath = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0, depthWrite: false });
    const puff = at(mesh(new THREE.SphereGeometry(1, 12, 10), breath, { cast: false }), 0, 0.84, 0.26);
    puff.visible = false;
    c.add(puff);
    return (t: number) => {
      flakes.tick(t);
      const p = (t % 3) / 3;
      puff.visible = p < 0.4;
      if (!puff.visible) return;
      const k = p / 0.4;
      puff.scale.setScalar(0.03 + k * 0.09);
      breath.opacity = 0.6 * (1 - k);
      puff.position.set(0, 0.84 + k * 0.04, 0.26 + k * 0.16);
    };
  }
  /** A small flower of five petals around a gold heart, facing +z. */
  const flower = (color: string) => {
    const f = new THREE.Group(),
      petal = mat(color);
    for (let i = 0; i < 5; i++)
      f.add(
        at(
          mesh(new THREE.SphereGeometry(0.026, 8, 6), petal),
          Math.cos((i / 5) * Math.PI * 2) * 0.032,
          Math.sin((i / 5) * Math.PI * 2) * 0.032,
          0,
        ),
      );
    f.add(
      at(
        mesh(new THREE.SphereGeometry(0.02, 8, 6), mat("#ffd86b", { emissive: "#a06a00", emissiveIntensity: 0.4 })),
        0,
        0,
        0.012,
      ),
    );
    return f;
  };
  /** Moss: a crown of leaves with flowers and a mushroom, leaf shoulders and a cloak of leaves, fireflies. */
  function mossOutfit(c: Character, still: THREE.Group, capes: THREE.Object3D[], fit: Fit) {
    const [by, br] = fit.brim,
      greens = ["#3bb37f", "#2f8a4a", "#5fcf7f", "#4f9a4a"];
    /** Puts obj at `angle` around the body, `out` from its axis. */
    const around = (obj: THREE.Object3D, angle: number, y: number, out: number) => {
      const holder = new THREE.Group();
      holder.rotation.y = angle;
      holder.add(at(obj, 0, y, out));
      still.add(holder);
      return obj;
    };
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      if (fit.front && Math.abs(Math.sin(a / 2)) < 0.3) continue;
      around(leaf(greens[i % 4]!, 0.15, 0.08), a, by + 0.015, br - 0.01).rotation.x = 1.15;
    }
    for (const [a, color] of [
      [fit.front ? 1.2 : -0.55, "#ff9ad5"],
      [fit.front ? -1.25 : 0.45, "#fff3b0"],
      [Math.PI - 0.4, "#ff9ad5"],
    ] as const)
      around(flower(color), a, by + 0.04, br + 0.02);
    const shroom = at(new THREE.Group(), Math.sin(2.1) * br, by + 0.02, Math.cos(2.1) * br);
    shroom.add(
      at(mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.07, 8), mat("#f4efe6")), 0, 0.035, 0),
      at(halfSphere(0.05, mat("#e0603a")), 0, 0.065, 0),
    );
    for (const [x, z] of [
      [0.02, 0.02],
      [-0.022, 0.01],
      [0, -0.025],
    ] as const)
      shroom.add(at(mesh(new THREE.SphereGeometry(0.009, 6, 4), mat("#ffffff")), x, 0.1, z));
    still.add(shroom);
    const tuft = at(
      mesh(roughen(new THREE.DodecahedronGeometry(0.08, 0), 0.02), mat("#3bb37f", { roughness: 0.95 })),
      fit.lean,
      (fit.dome ? fit.dome[0] + fit.dome[1] : fit.crown![0]) - 0.02,
      0,
    );
    tuft.scale.y = 0.5;
    still.add(tuft);
    // A collar of vine, leaf shoulders, a cloak of leaves.
    still.add(hoop(0.2, 0.026, mat("#3b7a3a"), 0.715));
    for (let i = 0; i < 6; i++)
      around(leaf(greens[i % 4]!, 0.12, 0.07), (i / 6) * Math.PI * 2 + 0.3, 0.71, 0.2).rotation.x = 2.3;
    for (const s of [-1, 1]) {
      for (const [k, color] of [
        [1, "#2f8a4a"],
        [0.75, "#5fcf7f"],
      ] as const) {
        const pad = at(
          mesh(new THREE.SphereGeometry(1, 12, 8), mat(color, { roughness: 0.7 })),
          s * 0.27,
          0.77 + (1 - k) * 0.05,
          0,
        );
        pad.scale.set(0.17 * k, 0.03, 0.12 * k);
        pad.rotation.z = -s * 0.35;
        still.add(pad);
      }
    }
    if (fit.back) {
      const cloak = at(new THREE.Group(), 0, 0.73, -0.02);
      let i = 0;
      for (const [y, r] of [
        [-0.06, 0.23],
        [-0.22, 0.27],
        [-0.38, 0.31],
      ] as const) {
        for (const a of [Math.PI - 0.95, Math.PI - 0.32, Math.PI + 0.32, Math.PI + 0.95]) {
          const holder = new THREE.Group();
          holder.rotation.y = a + (y < -0.2 ? 0.16 : 0);
          const l = at(leaf(greens[i++ % 4]!, 0.24, 0.15), 0, y, r);
          l.rotation.set(-0.2, 0, Math.PI);
          holder.add(l);
          cloak.add(holder);
        }
      }
      capes.push(cloak);
    }
    for (const x of [-0.1, 0.1]) {
      const m = at(mesh(roughen(new THREE.DodecahedronGeometry(0.04, 0), 0.01), mat("#3bb37f")), x, 0.09, 0.12);
      m.scale.y = 0.5;
      still.add(m);
    }
    const flies = specks(6, new THREE.SphereGeometry(0.022, 8, 6), glowing("#e8ff6b", "#c8ff3b", 3), (q, time) => {
      const a = q.a + time * 0.5;
      q.o.position.set(
        Math.cos(a) * (q.r + 0.25),
        0.4 + q.p + Math.sin(time * 1.3 + q.a * 5) * 0.1,
        Math.sin(a) * (q.r + 0.25),
      );
      q.o.scale.setScalar(0.5 + 0.5 * Math.max(0, Math.sin(time * 3 + q.a * 7)));
    });
    c.add(flies.swarm);
    return flies.tick;
  }
  /** The builder of each outfit, by the look of the theme's heroes. */
  const builders: Record<Exclude<Decor, "none">, typeof lavaOutfit> = {
    lava: lavaOutfit,
    snow: frostOutfit,
    moss: mossOutfit,
  };

  /** Dresses a hero in the outfit of theme t: it keeps its hat's shape, its tool and its ring. */
  function outfit(c: Character, kind: HeroKind, t: Theme) {
    if (t.hero === "none") return;
    const dyes = DYES[t.hero];
    const parts: THREE.Mesh[] = [];
    c.traverse((o) => {
      if (o instanceof THREE.Mesh && dyes[o.userData.role as Role]) parts.push(o);
    });
    for (const m of parts) m.material = dyes[m.userData.role as Role]!(m.material as THREE.MeshStandardMaterial);
    const still = new THREE.Group(),
      capes: THREE.Object3D[] = [];
    const move = builders[t.hero](c, still, capes, FITS[kind]);
    c.add(bake(still));
    for (const k of capes) c.add(bake(k));
    c.userData.idle = (time) => {
      move(time);
      for (const k of capes) k.rotation.x = 0.1 + Math.sin(time * 2.2) * 0.05;
    };
    c.userData.idle(0, 0, 1);
  }

  return { outfit, flower, fur, furRing };
}

export type Outfits = ReturnType<typeof createOutfits>;
