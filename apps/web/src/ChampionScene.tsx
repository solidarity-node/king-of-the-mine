import { useId } from "react";
import { Race, artDataUrl, raceArt } from "@clickerwars/core";

// The scene of the home page (option 1 of public/mockups/home-art.html):
// your miner, the mascot of your race, stands on a hoard of gems and coins
// with a raised pickaxe, a flag planted in the pile, and golden rays turning
// behind. UI decoration only, in a 320 × 290 SVG. The mascots are the game's
// art; the bodies under them are drawn here. The Sprite Swarm flies above
// the pile. Changing race makes the new miner hop in.

const INK = "#160f24";
const W = 320;
const H = 290;

interface Body {
  tunic: string;
  skin: string;
  legs: string;
}

/** The body under each mascot; the Sprite Swarm has none, it flies. */
const bodies: Partial<Record<Race, Body>> = {
  [Race.Gnome]: { tunic: "#3f7fc4", skin: "#f2c6a0", legs: "#6d4426" },
  [Race.Goblin]: { tunic: "#4a3a5c", skin: "#7cc47a", legs: "#2f2540" },
  [Race.Dwarf]: { tunic: "#8a9bb0", skin: "#f2c6a0", legs: "#6d4426" },
};

/** A small deterministic random, so the pile is the same at each render. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Item = { kind: "gem"; x: number; y: number; size: number; fill: string; rot: number } | { kind: "coin"; x: number; y: number; r: number };

/** The gems and coins of a mound with its base at y = base and its top `height` above; back rows first, so the front ones cover them. */
function pileItems(cx: number, base: number, halfW: number, height: number, seed: number): Item[] {
  const rnd = seeded(seed);
  const colors = ["#8f5bd6", "#c3a3f2", "#5b2fa0", "#b48cff", "#8f5bd6", "#e05a4f", "#3bb37f"];
  const rows = Math.max(3, Math.round(height / 17));
  const items: Item[] = [];
  for (let r = rows - 1; r >= 0; r--) {
    const y = base - (r + 0.45) * (height / rows) * 0.98;
    const hw = halfW * Math.sqrt(Math.max(0.02, 1 - (base - y) / height)) * 0.92;
    const n = Math.max(1, Math.round((2 * hw) / 19));
    for (let j = 0; j < n; j++) {
      const x = cx - hw + (j + 0.5) * ((2 * hw) / n) + (rnd() - 0.5) * 7;
      const yy = y + (rnd() - 0.5) * 6;
      const size = 17 + rnd() * 9;
      if (rnd() < 0.3) items.push({ kind: "coin", x, y: yy, r: size * 0.36 });
      else items.push({ kind: "gem", x, y: yy, size, fill: colors[Math.floor(rnd() * colors.length)]!, rot: (rnd() - 0.5) * 50 });
    }
  }
  return items;
}

const PILE = { cx: 160, base: H, halfW: 150, height: 104 };
const pile = pileItems(PILE.cx, PILE.base, PILE.halfW, PILE.height, 7);

const rays = Array.from({ length: 12 }, (_, k) => {
  const at = (deg: number) => `${160 + 190 * Math.cos((deg * Math.PI) / 180)} ${130 + 190 * Math.sin((deg * Math.PI) / 180)}`;
  return `M160 130 L${at(k * 30 - 6)} L${at(k * 30 + 6)} Z`;
});

function Gem({ x, y, size, fill, rot = 0 }: { x: number; y: number; size: number; fill: string; rot?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${size / 112})`}>
      <polygon points="-32,-49 32,-49 56,-17 0,49 -56,-17" fill={fill} stroke={INK} strokeWidth="15" strokeLinejoin="round" />
      <polygon points="-16,-17 0,-49 16,-17" fill="#fff" opacity="0.45" />
      <polyline points="-56,-17 56,-17" fill="none" stroke={INK} strokeWidth="9" />
    </g>
  );
}

function Coin({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill="#f2c14e" stroke={INK} strokeWidth="2.5" />
      <circle cx={x} cy={y} r={r * 0.55} fill="none" stroke="#d29a2c" strokeWidth="2" />
    </g>
  );
}

function Sparkle({ x, y, r, opacity = 1 }: { x: number; y: number; r: number; opacity?: number }) {
  const a = r * 0.28;
  const b = r * 0.72;
  return <path d={`M${x} ${y - r} l${a} ${b} l${b} ${a} l${-b} ${a} l${-a} ${b} l${-a} ${-b} l${-b} ${-a} l${b} ${-a} z`} fill="#fff" opacity={opacity} />;
}

/** An arm or a leg: a thick ink line under a coloured one. */
function Limb({ d, color }: { d: string; color: string }) {
  return (
    <>
      <path d={d} fill="none" stroke={INK} strokeWidth="15" strokeLinecap="round" />
      <path d={d} fill="none" stroke={color} strokeWidth="8.5" strokeLinecap="round" />
    </>
  );
}

/** The miner of a race, feet at the origin, about 176 tall. */
function Miner({ race }: { race: Race }) {
  const head = artDataUrl(raceArt[race]);
  const body = bodies[race];
  if (!body) {
    return (
      <>
        <circle cx="0" cy="-84" r="62" fill="#fff3b0" opacity="0.18" />
        <image href={head} x="-64" y="-150" width="128" height="128" />
        <Sparkle x={-50} y={-40} r={7} opacity={0.9} />
        <Sparkle x={54} y={-30} r={5} opacity={0.8} />
      </>
    );
  }
  const { tunic, skin, legs } = body;
  return (
    <>
      <Limb d="M-11 -30 V-8" color={legs} />
      <Limb d="M11 -30 V-8" color={legs} />
      <ellipse cx="-13" cy="-4" rx="11" ry="6.5" fill="#4a2e17" stroke={INK} strokeWidth="3" />
      <ellipse cx="13" cy="-4" rx="11" ry="6.5" fill="#4a2e17" stroke={INK} strokeWidth="3" />
      <path d="M-25 -26 Q-31 -66 -16 -80 H16 Q31 -66 25 -26 Z" fill={tunic} stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <rect x="-27" y="-44" width="54" height="9" rx="3" fill="#7a4a28" stroke={INK} strokeWidth="3" />
      <rect x="-6" y="-46" width="12" height="13" rx="2" fill="#f2c14e" stroke={INK} strokeWidth="2.5" />
      <Limb d="M-20 -70 Q-34 -54 -30 -36" color={tunic} />
      <circle cx="-30" cy="-34" r="6.5" fill={skin} stroke={INK} strokeWidth="3" />
      <image href={head} x="-46" y="-164" width="92" height="92" />
      {/* The pickaxe, then the raised arm holding it. */}
      <path d="M44 -114 L54 -164" stroke={INK} strokeWidth="10" strokeLinecap="round" />
      <path d="M44 -114 L54 -164" stroke="#8a5a35" strokeWidth="5" strokeLinecap="round" />
      <path d="M28 -160 Q54 -182 82 -154" fill="none" stroke={INK} strokeWidth="13" strokeLinecap="round" />
      <path d="M28 -160 Q54 -182 82 -154" fill="none" stroke="#b8c4d2" strokeWidth="7" strokeLinecap="round" />
      <Limb d="M20 -70 Q42 -88 44 -112" color={tunic} />
      <circle cx="44" cy="-116" r="7" fill={skin} stroke={INK} strokeWidth="3" />
    </>
  );
}

export function ChampionScene({ race }: { race: Race }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <svg className="champion" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <defs>
        <radialGradient id={`${id}-glow`}>
          <stop offset="0" stopColor="#ffd86b" stopOpacity="0.6" />
          <stop offset="1" stopColor="#ffd86b" stopOpacity="0" />
        </radialGradient>
        {/* The rays fade out before the edges of the scene. */}
        <radialGradient id={`${id}-fade`} cx="0.5" cy="0.45" r="0.55">
          <stop offset="0.3" stopColor="#fff" />
          <stop offset="1" stopColor="#000" />
        </radialGradient>
        <mask id={`${id}-mask`}>
          <rect width={W} height={H} fill={`url(#${id}-fade)`} />
        </mask>
      </defs>

      <g mask={`url(#${id}-mask)`}>
        <g className="champion-rays" opacity="0.2">
          {rays.map((d, k) => (
            <path key={k} d={d} fill="#ffd86b" />
          ))}
        </g>
      </g>
      <circle cx="160" cy="140" r="120" fill={`url(#${id}-glow)`} />

      {/* The hoard. */}
      <path
        d={`M${PILE.cx - PILE.halfW} ${PILE.base} Q${PILE.cx} ${PILE.base - PILE.height * 2} ${PILE.cx + PILE.halfW} ${PILE.base} Z`}
        fill="#3b2259"
        stroke={INK}
        strokeWidth="4"
      />
      {pile.map((it, k) => (it.kind === "coin" ? <Coin key={k} x={it.x} y={it.y} r={it.r} /> : <Gem key={k} x={it.x} y={it.y} size={it.size} fill={it.fill} rot={it.rot} />))}

      {/* The flag planted in the pile. */}
      <path d="M244 196 V128" stroke={INK} strokeWidth="7" strokeLinecap="round" />
      <path d="M244 196 V128" stroke="#8a5a35" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M246 130 L290 144 L246 158 Z" fill="#e05a4f" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
      <Gem x={262} y={144} size={16} fill="#ffd86b" />

      <g transform="translate(160 194) scale(0.95)">
        <g key={race} className="champion-hop">
          <g className="champion-bob">
            <Miner race={race} />
          </g>
        </g>
      </g>

      <Sparkle x={62} y={92} r={10} />
      <Sparkle x={266} y={82} r={8} opacity={0.8} />
      <Sparkle x={92} y={172} r={6} opacity={0.7} />
    </svg>
  );
}
