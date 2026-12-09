import * as THREE from "three";
import { mergeVertices, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// The cel look of the 3D scenes (the arena, the shop's fitting room), like an
// animated series: round shapes, light in three crisp tones, a thin light
// along the edges, and a dark violet ink line around each model, the ink of
// the game's drawings. What glows or lets light through (the crystals, the
// gems, the flames, the jelly, the ice) keeps a shiny surface and its facets.
//
// The toolkit paints and shapes every model through here (toolkit.ts). A
// builder describes a surface by its colour and its glow; it adds a roughness
// only under 0.2, for what shines like glass, and a metalness only over 0.5,
// for gold and steel: other values change nothing on a painted surface.

/** The tones of the light on a painted surface: in shadow, half lit, lit. */
const TONES = [0.36, 0.72, 1];
/** The ink of the outlines, the one of the drawings. */
const INK = "#231a2e";
/** The ink line's width in pixels, for a model as far as my island. */
const INK_WIDTH = 2.6;
/** The light along the edges of a painted surface, and how strong. */
const RIM_COLOR = "#e2ceff";
const RIM_STRENGTH = 0.2;
/** A part smaller than this (its radius) gets no ink: an eye or a button would turn into a blot. */
const INKLESS_RADIUS = 0.035;
/** Two faces turned further apart than this (in radians) keep a sharp edge between them. */
const CREASE = 0.75;
/** How much lighter gold and steel are painted, since a painted surface has no shine. */
const METAL_LIFT = 0.08;
/** Flat shapes: no ink, nothing to round. */
const FLAT_SHAPES = new Set(["ShapeGeometry", "PlaneGeometry", "CircleGeometry", "RingGeometry"]);
/** Cut gems keep their facets. */
const GEM_SHAPES = new Set(["OctahedronGeometry", "IcosahedronGeometry"]);

/** A colour of the scene as a GLSL vector, in the renderer's working colour space. */
function glsl(color: string) {
  const { r, g, b } = new THREE.Color(color);
  return `vec3(${r.toFixed(4)}, ${g.toFixed(4)}, ${b.toFixed(4)})`;
}

/** A painted surface: the light in TONES, and a light along its edges where it turns away from the camera. */
export class CelMaterial extends THREE.MeshToonMaterial {
  override onBeforeCompile(shader: Parameters<THREE.Material["onBeforeCompile"]>[0]) {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
      float rimFacing = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
      totalEmissiveRadiance += ${glsl(RIM_COLOR)} * ${RIM_STRENGTH.toFixed(2)}
        * smoothstep(0.62, 0.68, rimFacing) * (0.35 + diffuseColor.rgb);`,
    );
  }

  override customProgramCacheKey() {
    return "cel";
  }
}

/** The ink line around a part: its back faces, pushed out on screen. Taps go through it. */
export class InkHull extends THREE.Mesh {
  override raycast() {}
}

/** One texel per tone of light, read without blending, so the tones stay crisp. */
function toneRamp() {
  const ramp = new THREE.DataTexture(
    new Uint8Array(TONES.map((tone) => Math.round(tone * 255))),
    TONES.length,
    1,
    THREE.RedFormat,
  );
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.generateMipmaps = false;
  ramp.needsUpdate = true;
  return ramp;
}

/** The ink: the back of a shape, each point pushed out along its normal by a few pixels on screen, fading in the fog. */
function inkMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        inkColor: { value: new THREE.Color(INK) },
        inkWidth: { value: INK_WIDTH },
        resolution: { value: new THREE.Vector2(390, 520) },
      },
    ]),
    vertexShader: `
      uniform float inkWidth;
      uniform vec2 resolution;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vec4 clip = projectionMatrix * mvPosition;
        vec2 outward = (projectionMatrix * vec4(normalize(normalMatrix * normal), 0.0)).xy;
        float length2 = dot(outward, outward);
        if (length2 > 1e-10) outward *= inversesqrt(length2);
        // Thinner on what is far, a little thicker on what is near.
        float pixels = inkWidth * clamp(21.0 / clip.w, 0.45, 1.3);
        clip.xy += outward * pixels * 2.0 / resolution * clip.w;
        gl_Position = clip;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform vec3 inkColor;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        gl_FragColor = vec4(inkColor, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    side: THREE.BackSide,
    fog: true,
  });
}

/** A round shape built again: with `dense`, with more sides; null for a shape that is not round or keeps its few sides on purpose (a hexagonal crystal, a square tub). */
function rebuild(geometry: THREE.BufferGeometry, dense: boolean): THREE.BufferGeometry | null {
  const more = (count: number, double: number) => (dense ? Math.max(count * 2, double) : count);
  if (geometry instanceof THREE.SphereGeometry) {
    const p = geometry.parameters;
    if (p.widthSegments < 6) return null;
    return new THREE.SphereGeometry(
      p.radius,
      more(p.widthSegments, 28),
      more(p.heightSegments, 18),
      p.phiStart,
      p.phiLength,
      p.thetaStart,
      p.thetaLength,
    );
  }
  if (geometry instanceof THREE.ConeGeometry) {
    const p = geometry.parameters;
    if (p.radialSegments < 7) return null;
    return new THREE.ConeGeometry(
      p.radius,
      p.height,
      more(p.radialSegments, 28),
      p.heightSegments,
      p.openEnded,
      p.thetaStart,
      p.thetaLength,
    );
  }
  if (geometry instanceof THREE.CylinderGeometry) {
    const p = geometry.parameters;
    if (p.radialSegments < 7) return null;
    return new THREE.CylinderGeometry(
      p.radiusTop,
      p.radiusBottom,
      p.height,
      more(p.radialSegments, 28),
      p.heightSegments,
      p.openEnded,
      p.thetaStart,
      p.thetaLength,
    );
  }
  if (geometry instanceof THREE.CapsuleGeometry) {
    const p = geometry.parameters;
    return new THREE.CapsuleGeometry(
      p.radius,
      p.length,
      dense ? Math.max(p.capSegments, 8) : p.capSegments,
      more(p.radialSegments, 24),
    );
  }
  if (geometry instanceof THREE.TorusGeometry) {
    const p = geometry.parameters;
    return new THREE.TorusGeometry(
      p.radius,
      p.tube,
      dense ? Math.max(p.radialSegments, 12) : p.radialSegments,
      dense ? Math.max(p.tubularSegments, 48) : p.tubularSegments,
      p.arc,
    );
  }
  return null;
}

/** Whether two shapes have the same points: a shape still as its parameters build it, not roughened, moved or squashed. */
function samePoints(a: THREE.BufferGeometry, b: THREE.BufferGeometry) {
  const first = a.attributes.position,
    second = b.attributes.position;
  if (!first || !second || first.count !== second.count) return false;
  for (let i = 0; i < first.array.length; i++) if (Math.abs(first.array[i]! - second.array[i]!) > 1e-5) return false;
  return true;
}

/** The look of one kit: its tone ramp and its ink, shared by all its models. */
export function createLook(
  shared: ReadonlySet<object>,
  share: <T extends THREE.BufferGeometry | THREE.Material | THREE.Texture>(resource: T) => T,
) {
  const ramp = share(toneRamp());
  const ink = share(inkMaterial());
  /** The shape drawn for a shape a builder made, and the ink hull of a shape; a shared shape's are shared too. */
  const shapes = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
  const hulls = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

  /** Glows, shines like glass, or lets light through: keeps a shiny surface. */
  const shiny = (options: THREE.MeshStandardMaterialParameters) =>
    !!options.transparent || (options.roughness ?? 1) < 0.2 || (options.emissiveIntensity ?? 0) >= 1.5;

  /**
   * A surface of a model, described by its colour and its glow: painted in
   * tones, gold and steel a little lighter, or shiny for what glows, shines
   * like glass or lets light through, faceted unless told otherwise (a
   * smooth eye) or see-through.
   */
  function paint(color: THREE.ColorRepresentation, options: THREE.MeshStandardMaterialParameters = {}) {
    if (shiny(options))
      return new THREE.MeshStandardMaterial({
        color,
        roughness: 0.85,
        metalness: 0,
        flatShading: !options.transparent,
        ...options,
      });
    const { roughness: _roughness, metalness = 0, flatShading: _flatShading, ...rest } = options;
    const painted = new CelMaterial({ ...(rest as THREE.MeshToonMaterialParameters), gradientMap: ramp });
    painted.color.set(color);
    if (metalness > 0.5) painted.color.offsetHSL(0, 0, METAL_LIFT);
    return painted;
  }

  /** Whether a surface is drawn smooth: painted, or shiny but not faceted (an eye, ice). */
  const smooth = (material: THREE.Material) =>
    material instanceof CelMaterial ||
    (material instanceof THREE.MeshStandardMaterial &&
      !(material instanceof THREE.MeshPhysicalMaterial) &&
      !material.flatShading);

  /**
   * The shape to draw for a builder's shape under a surface: a round shape
   * gets more sides; another (a roughened rock, a moved cone) keeps its points
   * and gets smooth normals, except across sharp edges. Faceted surfaces,
   * gems, boxes, flat and already merged shapes stay as they are.
   */
  function shape(geometry: THREE.BufferGeometry, material: THREE.Material) {
    const kept =
      !smooth(material) ||
      FLAT_SHAPES.has(geometry.type) ||
      GEM_SHAPES.has(geometry.type) ||
      geometry.type === "BoxGeometry" ||
      geometry.type === "BufferGeometry";
    if (kept) return geometry;
    let made = shapes.get(geometry);
    if (made) return made;
    const round = rebuild(geometry, true);
    const same = rebuild(geometry, false);
    if (round && same && samePoints(geometry, same)) made = round;
    else {
      round?.dispose();
      made = toCreasedNormals(geometry, CREASE);
    }
    same?.dispose();
    if (shared.has(geometry)) share(made);
    shapes.set(geometry, made);
    return made;
  }

  /** The ink hull of a shape: its points merged, so the normals are smooth and the line has no gaps at the edges. */
  function hullOf(geometry: THREE.BufferGeometry) {
    let hull = hulls.get(geometry);
    if (!hull) {
      const points = new THREE.BufferGeometry().setAttribute("position", geometry.attributes.position!.clone());
      if (geometry.index) points.setIndex(geometry.index.clone());
      hull = mergeVertices(points, 1e-3);
      points.dispose();
      hull.computeVertexNormals();
      if (shared.has(geometry)) share(hull);
      hulls.set(geometry, hull);
    }
    return hull;
  }

  /**
   * Draws the ink line around a part, as a child of it: not around what is
   * see-through, flat, plain (a ring, a flame) or too small, nor around the
   * jelly, whose surface sways.
   */
  function outline(mesh: THREE.Mesh) {
    const material = mesh.material;
    if (Array.isArray(material) || material.transparent || material instanceof THREE.MeshPhysicalMaterial) return;
    if (!(material instanceof CelMaterial || material instanceof THREE.MeshStandardMaterial)) return;
    const geometry = mesh.geometry;
    if (FLAT_SHAPES.has(geometry.type)) return;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    if (geometry.boundingSphere!.radius < INKLESS_RADIUS) return;
    const hull = new InkHull(hullOf(geometry), ink);
    hull.castShadow = hull.receiveShadow = false;
    mesh.add(hull);
  }

  return {
    paint,
    shape,
    outline,
    /** The size of the canvas in CSS pixels, so the ink keeps its width in pixels. */
    resize(width: number, height: number) {
      (ink.uniforms.resolution!.value as THREE.Vector2).set(width, height);
    },
    /** Small phones: the ink goes, since it draws each model a second time. */
    dropInk() {
      ink.visible = false;
    },
  };
}
