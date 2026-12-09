import { premiumEmotes, type ShopItem } from "@kingofthemine/core";

// Flat drawings of the shop's items, for the strips and the pay sheet.
// The fitting room shows the real thing in 3D;
// these thumbnails follow the same palettes (arena/themes.ts). Decorative:
// built from constants only, never from what a player typed. The drawing
// helpers take a theme, a place (x, y) and a scale.

const INK = "#160f24";

interface Palette {
  bg: string;
  top: string;
  side: string;
  line: string;
  crystals: [string, string, string];
  glow: string;
  wood: string;
  trim: string;
  cloth: string;
  accent: string;
}

/** The palette of each theme, as in arena/themes.ts. */
const palettes: Record<string, Palette> = {
  base: {
    bg: "#2a1b40",
    top: "#7a5a9a",
    side: "#3e2a5a",
    line: "#9b7cc0",
    crystals: ["#c3a3f2", "#8f5bd6", "#efe4ff"],
    glow: "#a47bff",
    wood: "#a86b3c",
    trim: "#9fb3c8",
    cloth: "#8f5bd6",
    accent: "#ffd86b",
  },
  lava: {
    bg: "#3a1010",
    top: "#3d2b33",
    side: "#1d1218",
    line: "#ff7a1a",
    crystals: ["#ffb35c", "#ff5a1f", "#ffe2a8"],
    glow: "#ff6a00",
    wood: "#3b2a2f",
    trim: "#ff8a2a",
    cloth: "#b8321f",
    accent: "#ffb347",
  },
  frost: {
    bg: "#123459",
    top: "#e6f6ff",
    side: "#7fb6dc",
    line: "#bde9ff",
    crystals: ["#d6f8ff", "#4fc0ec", "#ffffff"],
    glow: "#7fe0ff",
    wood: "#6f8fb0",
    trim: "#e8fbff",
    cloth: "#3f7fc2",
    accent: "#bfefff",
  },
  moss: {
    bg: "#1f3a24",
    top: "#4f7a4a",
    side: "#2c3f2a",
    line: "#7be0a0",
    crystals: ["#9ff0bf", "#2fb36a", "#e0ffe9"],
    glow: "#3be08a",
    wood: "#6b4a2a",
    trim: "#9fc38a",
    cloth: "#3b7a4a",
    accent: "#7be0a0",
  },
  founder: {
    bg: "#2e1a4a",
    top: "#7a5a9a",
    side: "#3e2a5a",
    line: "#ffd86b",
    crystals: ["#ffe38f", "#c9952a", "#fff6d6"],
    glow: "#a05cff",
    wood: "#a86b3c",
    trim: "#ffd86b",
    cloth: "#8f5bd6",
    accent: "#ffd86b",
  },
};
const paletteOf = (theme: string | undefined) => palettes[theme ?? "base"] ?? palettes.base!;

function crystal(theme: string, x: number, y: number, scale: number) {
  const palette = paletteOf(theme);
  const [face, shade, highlight] = palette.crystals;
  let extra = "";
  if (theme === "founder")
    extra = `<path d="M${x - 26 * scale} ${y} l6 ${-14 * scale} l10 ${8 * scale} l10 ${-12 * scale} l10 ${12 * scale} l10 ${-8 * scale} l6 ${14 * scale} z" fill="#ffd86b" stroke="${INK}" stroke-width="2.5"/>`;
  if (theme === "lava")
    extra = `<path d="M${x - 4 * scale} ${y - 50 * scale} l6 ${14 * scale} l-6 ${10 * scale} l8 ${14 * scale}" stroke="#fff1c4" stroke-width="${2.5 * scale}" fill="none"/>`;
  if (theme === "frost")
    extra = `<path d="M${x - 22 * scale} ${y - 30 * scale} l-10 -8 M${x + 22 * scale} ${y - 26 * scale} l11 -7" stroke="${highlight}" stroke-width="${3 * scale}" stroke-linecap="round"/>`;
  if (theme === "moss")
    extra = `<path d="M${x - 18 * scale} ${y - 2} q-10 -8 -4 -16 q6 6 4 16z M${x + 16 * scale} ${y - 2} q12 -6 6 -16 q-8 6 -6 16z" fill="#3bb37f" stroke="${INK}" stroke-width="2"/>`;
  const body = `M${x} ${y - 70 * scale} L${x + 24 * scale} ${y - 42 * scale} L${x + 18 * scale} ${y} L${x - 18 * scale} ${y} L${x - 24 * scale} ${y - 42 * scale} Z`;
  return `<circle cx="${x}" cy="${y - 34 * scale}" r="${46 * scale}" fill="${palette.glow}" opacity="0.28"/>
    <path d="${body}" fill="${face}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M${x} ${y - 70 * scale} L${x + 24 * scale} ${y - 42 * scale} L${x + 18 * scale} ${y} L${x + 4 * scale} ${y} Z" fill="${shade}"/>
    <path d="M${x - 8 * scale} ${y - 54 * scale} L${x - 16 * scale} ${y - 40 * scale} L${x - 10 * scale} ${y - 12 * scale}" stroke="${highlight}" stroke-width="${4 * scale}" fill="none" stroke-linecap="round"/>
    <path d="${body}" fill="none" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>${extra}`;
}

function island(theme: string, x: number, y: number, width: number) {
  const palette = paletteOf(theme);
  let deco = "";
  if (theme === "lava")
    deco = `<path d="M${x - width * 0.7} ${y + 10} l14 8 l10 -5 l16 10 M${x + width * 0.2} ${y + 12} l12 6 l16 -3" stroke="${palette.line}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
  if (theme === "frost")
    deco = `<path d="M${x - width + 4} ${y} q${width / 6} 10 ${width / 3} 0 q${width / 6} 10 ${width / 3} 0 q${width / 6} 10 ${width / 3} 0 q${width / 6} 10 ${width / 3} 0 q${width / 6} 10 ${width / 3} 0 q${width / 6} 10 ${width / 3} 0" fill="#fff" stroke="${INK}" stroke-width="2"/>`;
  if (theme === "moss")
    deco = [-0.6, -0.1, 0.45]
      .map(
        (offset) =>
          `<circle cx="${x + offset * width}" cy="${y - 4}" r="${width * 0.1}" fill="#3bb37f" stroke="${INK}" stroke-width="1.5"/>`,
      )
      .join("");
  return `<path d="M${x - width} ${y} Q${x - width + 10} ${y + width * 0.4} ${x} ${y + width * 0.42} Q${x + width - 10} ${y + width * 0.4} ${x + width} ${y} Z" fill="${palette.side}" stroke="${INK}" stroke-width="3"/>
    <ellipse cx="${x}" cy="${y}" rx="${width}" ry="${width * 0.24}" fill="${palette.top}" stroke="${INK}" stroke-width="3"/>${deco}`;
}

function shaft(theme: string, x: number, y: number) {
  const palette = paletteOf(theme);
  // The rock and the roof as the skin paints them in the arena (buildings.rock and buildings.plank).
  const rock = ({ lava: "#4a3438", frost: "#b9d8ec", moss: "#7d8f68" } as Record<string, string>)[theme] ?? "#8a85a0";
  const roof = ({ lava: "#ff8a2a", frost: "#86a6c4", moss: "#7d5a34" } as Record<string, string>)[theme] ?? "#b04a35";
  let extra = "";
  if (theme === "lava")
    extra = `<path d="M${x - 24} ${y - 8} l6 -5 l4 4 M${x + 18} ${y - 14} l5 4" stroke="${palette.trim}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  if (theme === "frost")
    extra = `<path d="M${x - 13} ${y - 57} L${x} ${y - 69} L${x + 13} ${y - 57}" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  if (theme === "moss")
    extra = `<circle cx="${x - 20}" cy="${y - 20}" r="5" fill="#3bb37f" stroke="${INK}" stroke-width="2"/><circle cx="${x + 22}" cy="${y - 14}" r="4" fill="#5fcf7f" stroke="${INK}" stroke-width="2"/>`;
  return `<path d="M${x - 30} ${y} Q${x - 29} ${y - 30} ${x} ${y - 34} Q${x + 29} ${y - 30} ${x + 30} ${y} Z" fill="${rock}" stroke="${INK}" stroke-width="3"/>
    <path d="M${x - 15} ${y - 30} L${x - 6} ${y - 56} M${x + 15} ${y - 30} L${x + 6} ${y - 56}" stroke="${palette.wood}" stroke-width="6" stroke-linecap="round"/>
    <path d="M${x - 14} ${y - 56} L${x} ${y - 70} L${x + 14} ${y - 56} Z" fill="${roof}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="${x}" cy="${y - 50}" r="8" fill="${palette.trim}" stroke="${INK}" stroke-width="3"/><circle cx="${x}" cy="${y - 50}" r="2.5" fill="${INK}"/>
    <path d="M${x - 12} ${y} V${y - 16} Q${x} ${y - 28} ${x + 12} ${y - 16} V${y} Z" fill="${INK}"/>
    <rect x="${x - 18}" y="${y - 31}" width="36" height="6" rx="2" fill="${palette.wood}" stroke="${INK}" stroke-width="2.5"/>
    <rect x="${x - 18}" y="${y - 26}" width="5" height="26" rx="1.5" fill="${palette.wood}" stroke="${INK}" stroke-width="2.5"/><rect x="${x + 13}" y="${y - 26}" width="5" height="26" rx="1.5" fill="${palette.wood}" stroke="${INK}" stroke-width="2.5"/>
    <path d="M${x - 7} ${y - 11} L${x - 3} ${y - 19} L${x + 1} ${y - 11} Z M${x} ${y - 11} L${x + 4} ${y - 18} L${x + 8} ${y - 11} Z" fill="${palette.crystals[1]}" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M${x - 10} ${y - 11} H${x + 10} L${x + 7} ${y - 2} H${x - 7} Z" fill="#5c3b22" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>${extra}`;
}

function gnome(theme: string, x: number, y: number, scale: number, ring: boolean) {
  const palette = paletteOf(theme);
  const collar: Record<string, string> = {
    lava: `<path d="M${x - 16 * scale} ${y - 32 * scale} q${16 * scale} ${10 * scale} ${32 * scale} 0" stroke="#ff6a00" stroke-width="${5 * scale}" fill="none"/><path d="M${x - 18 * scale} ${y - 30 * scale} l-6 -10 l8 4z M${x + 18 * scale} ${y - 30 * scale} l6 -10 l-8 4z" fill="#2b1f26" stroke="${INK}" stroke-width="1.5"/>`,
    frost: `<path d="M${x - 17 * scale} ${y - 31 * scale} q${17 * scale} ${11 * scale} ${34 * scale} 0" stroke="#f4fbff" stroke-width="${7 * scale}" fill="none" stroke-linecap="round"/>`,
    moss: `<ellipse cx="${x - 16 * scale}" cy="${y - 30 * scale}" rx="${7 * scale}" ry="${3 * scale}" fill="#3bb37f" stroke="${INK}" stroke-width="1.5"/><ellipse cx="${x + 16 * scale}" cy="${y - 30 * scale}" rx="${7 * scale}" ry="${3 * scale}" fill="#3bb37f" stroke="${INK}" stroke-width="1.5"/>`,
  };
  return `${ring ? `<ellipse cx="${x}" cy="${y + 2}" rx="${26 * scale}" ry="${8 * scale}" fill="none" stroke="#5be0a0" stroke-width="4"/>` : ""}
    <path d="M${x - 18 * scale} ${y} q${-2 * scale} ${-34 * scale} ${18 * scale} ${-34 * scale} q${20 * scale} 0 ${18 * scale} ${34 * scale}z" fill="${theme === "founder" ? palettes.base!.cloth : palette.cloth}" stroke="${INK}" stroke-width="3"/>
    <circle cx="${x}" cy="${y - 44 * scale}" r="${13 * scale}" fill="#f2c9a0" stroke="${INK}" stroke-width="3"/>
    <path d="M${x - 11 * scale} ${y - 40 * scale} q${11 * scale} ${22 * scale} ${22 * scale} 0" fill="#fff" stroke="${INK}" stroke-width="2.5"/>
    <path d="M${x - 16 * scale} ${y - 46 * scale} L${x} ${y - 82 * scale} L${x + 16 * scale} ${y - 46 * scale} Z" fill="#e05a4f" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>${collar[theme] ?? ""}`;
}

/** A Crystal Grower, the mascot of the cave folk, in a theme: a boulder on stubby feet, crystals growing from its back. */
function grower(theme: string, x: number, y: number, scale: number) {
  const palette = paletteOf(theme);
  const rock: Record<string, string> = { lava: "#2b1f26", frost: "#cfe9f7", moss: "#7d8f68" };
  const body = rock[theme] ?? "#a89077";
  const [face, shade] = theme === "base" || theme === "founder" ? ["#ffbf4a", "#c96a00"] : palette.crystals;
  const spike = (dx: number, length: number, tilt: number) =>
    `<path d="M${x + dx * scale - 6 * scale} ${y - 36 * scale} L${x + dx * scale + tilt * scale} ${y - (36 + length) * scale} L${x + dx * scale + 6 * scale} ${y - 36 * scale} Z" fill="${face}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/><path d="M${x + dx * scale + tilt * scale} ${y - (36 + length) * scale} L${x + dx * scale + 6 * scale} ${y - 36 * scale} L${x + dx * scale + 1 * scale} ${y - 36 * scale} Z" fill="${shade}"/>`;
  let deco = "";
  if (theme === "lava")
    deco = `<path d="M${x - 12 * scale} ${y - 20 * scale} l6 5 l-3 6 l7 4 M${x + 10 * scale} ${y - 30 * scale} l-4 7 l6 4" stroke="#ff7a1a" stroke-width="${2.5 * scale}" fill="none" stroke-linecap="round"/>`;
  if (theme === "frost")
    deco = `<path d="M${x - 20 * scale} ${y - 32 * scale} q${20 * scale} ${-12 * scale} ${40 * scale} 0" stroke="#ffffff" stroke-width="${6 * scale}" fill="none" stroke-linecap="round"/>`;
  if (theme === "moss")
    deco = `<circle cx="${x - 14 * scale}" cy="${y - 30 * scale}" r="${6 * scale}" fill="#3bb37f" stroke="${INK}" stroke-width="1.5"/><circle cx="${x + 12 * scale}" cy="${y - 10 * scale}" r="${5 * scale}" fill="#5fcf7f" stroke="${INK}" stroke-width="1.5"/>`;
  return `${spike(-12, 20, -4)}${spike(10, 18, 4)}${spike(0, 28, 0)}
    <ellipse cx="${x - 10 * scale}" cy="${y - 2 * scale}" rx="${7 * scale}" ry="${4 * scale}" fill="${body}" stroke="${INK}" stroke-width="2.5"/>
    <ellipse cx="${x + 10 * scale}" cy="${y - 2 * scale}" rx="${7 * scale}" ry="${4 * scale}" fill="${body}" stroke="${INK}" stroke-width="2.5"/>
    <path d="M${x - 24 * scale} ${y - 16 * scale} Q${x - 26 * scale} ${y - 40 * scale} ${x - 4 * scale} ${y - 42 * scale} Q${x + 24 * scale} ${y - 42 * scale} ${x + 25 * scale} ${y - 18 * scale} Q${x + 22 * scale} ${y - 2 * scale} ${x} ${y - 4 * scale} Q${x - 22 * scale} ${y - 2 * scale} ${x - 24 * scale} ${y - 16 * scale} Z" fill="${body}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="${x - 7 * scale}" cy="${y - 22 * scale}" r="${2.6 * scale}" fill="${INK}"/><circle cx="${x + 7 * scale}" cy="${y - 22 * scale}" r="${2.6 * scale}" fill="${INK}"/>${deco}`;
}

/** The colour of a pickaxe's head, by theme. */
function pickaxeHead(theme: string): string {
  if (theme === "base" || theme === "founder") return "#b8c4d2";
  if (theme === "lava") return "#ff8a2a";
  return theme === "frost" ? "#9fe6ff" : "#7d8f68";
}

function pickaxeHandle(theme: string, wood: string): string {
  if (theme === "lava") return "#2b1f26";
  return theme === "frost" ? "#e8fbff" : wood;
}

function pickaxe(theme: string, x: number, y: number, scale: number) {
  const palette = paletteOf(theme);
  const head = pickaxeHead(theme);
  const handle = pickaxeHandle(theme, palette.wood);
  let extra = "";
  if (theme === "lava")
    extra = `<circle cx="${x - 20 * scale}" cy="${y - 34 * scale}" r="${4 * scale}" fill="#ffd08a" stroke="#ff5a1f" stroke-width="2"/><circle cx="${x + 18 * scale}" cy="${y - 44 * scale}" r="${3.5 * scale}" fill="#ffd08a" stroke="#ff5a1f" stroke-width="2"/>`;
  if (theme === "frost")
    extra = `<path d="M${x - 30 * scale} ${y - 26 * scale} l-6 10 l8 -2z M${x + 26 * scale} ${y - 50 * scale} l10 -4 l-6 8z" fill="#ffffff" stroke="${INK}" stroke-width="1.8"/>`;
  if (theme === "moss")
    extra = `<ellipse cx="${x - 2 * scale}" cy="${y - 8 * scale}" rx="${8 * scale}" ry="${3 * scale}" fill="#3bb37f" stroke="${INK}" stroke-width="1.5" transform="rotate(-30 ${x - 2 * scale} ${y - 8 * scale})"/>`;
  return `<circle cx="${x}" cy="${y - 30 * scale}" r="${40 * scale}" fill="${palette.glow}" opacity="0.22"/>
    <path d="M${x - 22 * scale} ${y + 12 * scale} L${x + 14 * scale} ${y - 40 * scale}" stroke="${INK}" stroke-width="${10 * scale}" stroke-linecap="round"/>
    <path d="M${x - 22 * scale} ${y + 12 * scale} L${x + 14 * scale} ${y - 40 * scale}" stroke="${handle}" stroke-width="${6 * scale}" stroke-linecap="round"/>
    <path d="M${x - 30 * scale} ${y - 24 * scale} Q${x - 6 * scale} ${y - 62 * scale} ${x + 34 * scale} ${y - 50 * scale} Q${x + 2 * scale} ${y - 48 * scale} ${x - 30 * scale} ${y - 24 * scale} Z" fill="${head}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>${extra}`;
}

function rat(theme: string, x: number, y: number, scale: number) {
  const acc: Record<string, string> = {
    lava: `<path d="M${x + 6 * scale} ${y - 12 * scale} q8 -8 16 0z" fill="#2b1f26" stroke="${INK}" stroke-width="2"/>`,
    frost: `<path d="M${x + 4 * scale} ${y - 3 * scale} q8 4 16 -2" stroke="#e05a4f" stroke-width="${4 * scale}" fill="none" stroke-linecap="round"/>`,
    moss: `<ellipse cx="${x - 2 * scale}" cy="${y - 10 * scale}" rx="${9 * scale}" ry="${3 * scale}" fill="#3bb37f" stroke="${INK}" stroke-width="1.5"/>`,
  };
  return `<path d="M${x - 16 * scale} ${y + 2 * scale} q-14 -2 -18 -12" stroke="#e8a07a" stroke-width="${3 * scale}" fill="none" stroke-linecap="round"/>
    <ellipse cx="${x}" cy="${y}" rx="${16 * scale}" ry="${9 * scale}" fill="#9a8f84" stroke="${INK}" stroke-width="2.5"/>
    <circle cx="${x + 14 * scale}" cy="${y - 4 * scale}" r="${7 * scale}" fill="#9a8f84" stroke="${INK}" stroke-width="2.5"/>
    <circle cx="${x + 10 * scale}" cy="${y - 10 * scale}" r="${4 * scale}" fill="#e8a07a" stroke="${INK}" stroke-width="2"/>
    <circle cx="${x + 17 * scale}" cy="${y - 5 * scale}" r="1.6" fill="${INK}"/>${acc[theme] ?? ""}`;
}

function sack(theme: string, x: number, y: number, scale: number) {
  const tie =
    { base: "#7a4a28", lava: "#ff6a00", frost: "#ffffff", moss: "#3bb37f", founder: "#7a4a28" }[theme] ?? "#7a4a28";
  return `<path d="M${x - 18 * scale} ${y + 16 * scale} q-6 -26 8 -32 l-4 -8 h28 l-4 8 q14 6 8 32 z" fill="#a8794a" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M${x - 10 * scale} ${y - 16 * scale} h20" stroke="${tie}" stroke-width="${5 * scale}" stroke-linecap="round"/>`;
}

function burst(theme: string, x: number, y: number) {
  const palette = paletteOf(theme);
  const at = [
    [-30, 6],
    [28, -2],
    [-18, -22],
    [22, -26],
    [0, -34],
  ];
  return at
    .map(([dx, dy], i) => {
      const px = x + dx!,
        py = y + dy!;
      if (theme === "lava")
        return `<circle cx="${px}" cy="${py}" r="${4 + (i % 2)}" fill="#ffb347" stroke="#ff5a1f" stroke-width="2"/>`;
      if (theme === "frost")
        return `<path d="M${px - 6} ${py} h12 M${px} ${py - 6} v12 M${px - 4} ${py - 4} l8 8 M${px + 4} ${py - 4} l-8 8" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>`;
      if (theme === "moss")
        return `<ellipse cx="${px}" cy="${py}" rx="7" ry="3" fill="#6be09a" stroke="${INK}" stroke-width="1.5" transform="rotate(${i * 40} ${px} ${py})"/>`;
      return `<path d="M${px} ${py - 6} l5 6 l-5 6 l-5 -6z" fill="${palette.crystals[0]}" stroke="${INK}" stroke-width="1.8"/>`;
    })
    .join("");
}

// ── The decorations of the nugget shop ──

/** The Gem Slime, the trader of the stall and the model for hats, its bottom at (0, 0); its head tops out at y = -46. */
const SLIME = `<path d="M-26 0 C-30 -18 -22 -44 0 -46 C22 -44 30 -18 26 0 Q13 5 0 2 Q-13 5 -26 0Z" fill="#6fdc5a" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M-15 -34 q6 -7 13 -7" stroke="#eaffd9" stroke-width="4" stroke-linecap="round" fill="none"/>
  <ellipse cx="-8" cy="-22" rx="3.2" ry="4.6" fill="${INK}"/><ellipse cx="8" cy="-22" rx="3.2" ry="4.6" fill="${INK}"/>
  <path d="M-6 -12 q6 5 12 0" stroke="${INK}" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  <path d="M9 -7 l4 -5 l4 5 l-4 4z" fill="#c3a3f2" stroke="${INK}" stroke-width="1.5"/><circle cx="-12" cy="-6" r="2.6" fill="#f2c14e" stroke="${INK}" stroke-width="1.2"/>`;
const flower = (x: number, y: number, color: string) =>
  `<circle cx="${x}" cy="${y}" r="5" fill="${color}" stroke="${INK}" stroke-width="2"/><circle cx="${x}" cy="${y}" r="1.8" fill="#fff3c4"/>`;
const HATS: Record<string, string> = {
  party: `<path d="M-12 -40 L0 -74 L12 -40 Z" fill="#e05a4f" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M-7 -50 L6 -57 M-10 -43 L9 -51 M-3 -60 L4 -64" stroke="#ffd86b" stroke-width="3"/><circle cx="0" cy="-75" r="5" fill="#ffd86b" stroke="${INK}" stroke-width="2.5"/>`,
  helmet: `<path d="M-23 -36 q0 -24 23 -24 q23 0 23 24 z" fill="#f2c14e" stroke="${INK}" stroke-width="3"/><path d="M-27 -36 h54" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><path d="M-27 -36 h54" stroke="#c9952a" stroke-width="2" stroke-linecap="round"/><circle cx="0" cy="-49" r="6.5" fill="#fff7c9" stroke="${INK}" stroke-width="2.5"/>`,
  crown: `<path d="M-22 -38 q22 -12 44 0" stroke="#3bb37f" stroke-width="5" fill="none" stroke-linecap="round"/>${flower(-17, -41, "#ff8fc8")}${flower(-6, -46, "#ffd86b")}${flower(6, -46, "#7fd3ff")}${flower(17, -41, "#ff8fc8")}<path d="M-1 -52 q-6 -8 2 -12 q4 6 -2 12z" fill="#5be0a0" stroke="${INK}" stroke-width="1.5"/>`,
  winter: `<path d="M-20 -38 Q-8 -80 22 -62 Q8 -58 18 -38 Z" fill="#d8332a" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><rect x="-25" y="-44" width="48" height="10" rx="5" fill="#fff" stroke="${INK}" stroke-width="2.5"/><circle cx="23" cy="-62" r="6" fill="#fff" stroke="${INK}" stroke-width="2.5"/>`,
};
/** Island props, their bottom centre at (0, 0). */
const PROPS: Record<string, string> = {
  mushrooms: `<g transform="translate(16 2) scale(0.55)"><path d="M-7 0 q-3 -16 1 -22 h12 q4 6 1 22 z" fill="#f4ecd8" stroke="${INK}" stroke-width="3"/><path d="M-24 -18 q24 -34 48 0 q-24 8 -48 0z" fill="#e05a4f" stroke="${INK}" stroke-width="3.5"/></g>
    <path d="M-7 0 q-3 -16 1 -22 h12 q4 6 1 22 z" fill="#f4ecd8" stroke="${INK}" stroke-width="2.5"/><path d="M-24 -18 q24 -34 48 0 q-24 8 -48 0z" fill="#e05a4f" stroke="${INK}" stroke-width="3"/>
    <circle cx="-10" cy="-26" r="4" fill="#fff"/><circle cx="5" cy="-31" r="3" fill="#fff"/><circle cx="13" cy="-22" r="2.5" fill="#fff"/>`,
  minecart: `<path d="M-40 2 h80" stroke="#8a7d6d" stroke-width="3"/><path d="M-26 -32 l-4 -6 l6 -5 l6 6z M-10 -36 l2 -8 l8 -2 l2 8z M8 -33 l4 -7 l8 1 l-2 7z" fill="#c3a3f2" stroke="${INK}" stroke-width="1.8"/><path d="M-30 -32 h60 l-6 26 h-48z" fill="#7a5a3c" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M-31 -32 h62" stroke="#9fb3c8" stroke-width="5" stroke-linecap="round"/><circle cx="-15" cy="-4" r="6.5" fill="#3a2a52" stroke="${INK}" stroke-width="2.5"/><circle cx="15" cy="-4" r="6.5" fill="#3a2a52" stroke="${INK}" stroke-width="2.5"/>`,
  snowman: `<path d="M-14 -36 l-14 -8 M14 -36 l14 -10" stroke="#7a5a3c" stroke-width="3" stroke-linecap="round"/><circle cx="0" cy="-15" r="16" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="0" cy="-40" r="12" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="-4" cy="-43" r="1.8" fill="${INK}"/><circle cx="4" cy="-43" r="1.8" fill="${INK}"/><path d="M0 -39 l10 3 l-10 2z" fill="#ff8a2a" stroke="${INK}" stroke-width="1.5"/><path d="M-11 -30 q11 6 22 0 l2 6 q-13 5 -26 0z" fill="#e05a4f" stroke="${INK}" stroke-width="2"/><circle cx="0" cy="-16" r="2" fill="${INK}"/><circle cx="0" cy="-8" r="2" fill="${INK}"/>`,
  lantern: `<path d="M0 0 V-60 h18" stroke="#7a5a3c" stroke-width="5" stroke-linecap="round" fill="none"/><circle cx="18" cy="-42" r="16" fill="#ffd86b" opacity="0.35"/><path d="M18 -60 v6" stroke="${INK}" stroke-width="2"/><path d="M11 -54 h14 l2 20 h-18z" fill="#ffe38f" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/><path d="M9 -54 h18 M8 -34 h20" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`,
  banner: `<path d="M0 0 V-74" stroke="#5c4129" stroke-width="4" stroke-linecap="round"/><circle cx="0" cy="-76" r="3.5" fill="#f2c14e" stroke="${INK}" stroke-width="2"/><path d="M2 -70 h32 l-7 11 l7 11 h-32z" fill="#8f5bd6" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/><path d="M16 -66 l5 7 l-5 7 l-5 -7z" fill="#6fdc5a" stroke="${INK}" stroke-width="1.6"/>`,
};
const slime = (x: number, y: number, scale: number, hat = "") =>
  `<g transform="translate(${x} ${y}) scale(${scale})">${SLIME}${HATS[hat] ?? ""}</g>`;

/** A phrase in a speech bubble, on one line or two. */
/** The size of a phrase in its bubble: smaller on two lines, or when it is long. */
function bubbleFontSize(lineCount: number, length: number): number {
  if (lineCount > 1) return 12;
  return length > 7 ? 13 : 15;
}

function bubble(text: string) {
  const words = text.split(" ");
  let lines = [text];
  if (text.length > 9 && words.length > 1) {
    let best = Infinity;
    for (let i = 1; i < words.length; i++) {
      const first = words.slice(0, i).join(" ");
      const second = words.slice(i).join(" ");
      const gap = Math.abs(first.length - second.length);
      if (gap < best) {
        best = gap;
        lines = [first, second];
      }
    }
  }
  const size = bubbleFontSize(lines.length, text.length);
  const ys = lines.length > 1 ? [36, 50] : [44];
  return `<path d="M10 16 h60 a8 8 0 0 1 8 8 v30 a8 8 0 0 1 -8 8 h-34 l-10 10 v-10 h-16 a8 8 0 0 1 -8 -8 v-30 a8 8 0 0 1 8 -8z" fill="#fff" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>${lines
    .map(
      (line, i) =>
        `<text x="40" y="${ys[i]}" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="700" font-size="${size}" fill="${INK}">${line}</text>`,
    )
    .join("")}`;
}

/** A decoration's drawing (no background). */
function decorArt(slot: string, variant: string): string {
  switch (slot) {
    case "hat":
      return slime(40, 78, 0.92, variant);
    case "front":
    case "back": {
      const at: Record<string, [number, number, number]> = {
        mushrooms: [36, 70, 1.35],
        lantern: [30, 72, 1],
        banner: [26, 75, 0.88],
        minecart: [40, 66, 0.85],
        snowman: [40, 72, 1.15],
      };
      const [x, y, scale] = at[variant] ?? [40, 70, 1];
      return `<g transform="translate(${x} ${y}) scale(${scale})">${PROPS[variant] ?? ""}</g>`;
    }
    case "tap": {
      const color = { pop: "#ff8fc8", coin: "#f2c14e", bell: "#7fd3ff", crunch: "#d9a874" }[variant] ?? "#f2c14e";
      return `<path d="M14 32 h10 l14 -12 v40 l-14 -12 h-10z" fill="${color}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/><path d="M45 30 q6 10 0 20 M53 23 q11 17 0 34" stroke="${color}" stroke-width="3.5" fill="none" stroke-linecap="round"/><circle cx="62" cy="62" r="6.5" fill="${color}" stroke="${INK}" stroke-width="2"/>`;
    }
    case "numbers":
      if (variant === "comic")
        return `<path d="M18 26 l6 6 M62 24 l-6 7 M16 56 l7 -4 M64 58 l-7 -4" stroke="#ffd86b" stroke-width="3" stroke-linecap="round"/><text x="40" y="50" text-anchor="middle" font-family="Lilita One, sans-serif" font-size="26" fill="#ff8fc8" stroke="${INK}" stroke-width="5" paint-order="stroke" transform="rotate(-9 40 44)">+1.0</text>`;
      if (variant === "pixel")
        return `<text x="40" y="50" text-anchor="middle" font-family="'Courier New', monospace" font-weight="900" font-size="23" fill="#7fd3ff" stroke="${INK}" stroke-width="4" paint-order="stroke">+1.0</text><path d="M14 24 h4 v4 h-4z M62 20 h4 v4 h-4z M58 60 h4 v4 h-4z" fill="#7fd3ff"/>`;
      return `<circle cx="40" cy="42" r="26" fill="#ffd86b" opacity="0.16"/><defs><linearGradient id="shop-gold-leaf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff7c9"/><stop offset="0.55" stop-color="#f2c14e"/><stop offset="1" stop-color="#b9822a"/></linearGradient></defs><text x="40" y="51" text-anchor="middle" font-family="Lilita One, sans-serif" font-size="27" fill="url(#shop-gold-leaf)" stroke="${INK}" stroke-width="4.5" paint-order="stroke">+1.0</text><path d="M63 22 q1.5 5 6 6 q-4.5 1 -6 6 q-1.5 -5 -6 -6 q4.5 -1 6 -6z" fill="#fff7c9" stroke="${INK}" stroke-width="1.2"/>`;
    case "card": {
      const face =
        variant === "stars"
          ? `<rect x="14" y="8" width="52" height="64" rx="7" fill="#11193d" stroke="${INK}" stroke-width="2.5"/>${[
              [22, 18],
              [56, 16],
              [34, 28],
              [60, 34],
              [20, 46],
              [48, 22],
            ]
              .map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="1.6" fill="${i % 2 ? "#ffd86b" : "#fff"}"/>`)
              .join("")}<circle cx="54" cy="24" r="6" fill="#fff3c4"/><circle cx="57" cy="22" r="5" fill="#11193d"/>`
          : `<rect x="14" y="8" width="52" height="64" rx="7" fill="#2b2230" stroke="${INK}" stroke-width="2.5"/><path d="M14 22 l12 6 l8 -4 l14 10 l18 -6 M14 44 l10 -4 l16 8 l10 -6 l16 6" stroke="#f2c14e" stroke-width="3" fill="none" stroke-linejoin="round"/>`;
      return `${face}<circle cx="40" cy="48" r="9" fill="#8f5bd6" stroke="${INK}" stroke-width="2.5"/><rect x="24" y="61" width="32" height="5" rx="2.5" fill="#f4ecff" opacity="0.85"/>`;
    }
    case "victory":
      return `<path d="M14 40 q-6 -10 2 -18 M66 40 q6 -10 -2 -18" stroke="#ffd86b" stroke-width="3" fill="none" stroke-linecap="round"/>${[
        [14, 14, "#e05a4f", 20],
        [64, 12, "#7fd3ff", -25],
        [22, 62, "#5be0a0", 40],
        [60, 60, "#ffd86b", -10],
        [40, 8, "#ff8fc8", 15],
      ]
        .map(
          ([x, y, color, angle]) =>
            `<rect x="${x}" y="${y}" width="7" height="4" fill="${color}" transform="rotate(${angle} ${x} ${y})"/>`,
        )
        .join("")}<g transform="rotate(-12 40 76)">${slime(40, 76, 0.85)}</g>`;
  }
  return "";
}

/** The Trader's stall, at the top of the shop: an awning, the counter, and the trader, a Gem Slime in a miner's helmet. */
export function stallArt(): string {
  const stripes = Array.from(
    { length: 9 },
    (_, i) =>
      `<path d="M${i * 40} 12 h40 v30 q-10 12 -20 0 q-10 12 -20 0z" fill="${i % 2 ? "#8f5bd6" : "#f2c14e"}" stroke="${INK}" stroke-width="2.5"/>`,
  ).join("");
  return `<svg viewBox="0 0 360 190" role="img" aria-label="The Trader behind the stall">
    <rect width="360" height="190" fill="#24163a"/><circle cx="300" cy="60" r="60" fill="#ffd86b" opacity="0.08"/>
    <path d="M8 40 V178 M352 40 V178" stroke="#7a5a3c" stroke-width="8"/>${stripes}
    <rect x="0" y="4" width="360" height="12" fill="#5c4129" stroke="${INK}" stroke-width="2.5"/>
    ${slime(250, 150, 1.25, "helmet")}
    <rect x="0" y="140" width="360" height="50" fill="#a8703f" stroke="${INK}" stroke-width="3"/><path d="M0 156 h360 M0 172 h360" stroke="#7a5a3c" stroke-width="2.5"/>
    <g transform="translate(172 142) scale(0.7)">${PROPS.mushrooms}</g><g transform="translate(318 142) scale(0.75)">${PROPS.lantern}</g>
    <rect x="250" y="150" width="96" height="30" rx="6" fill="#f6ead0" stroke="${INK}" stroke-width="2.5" transform="rotate(-3 298 165)"/>
    <text x="298" y="171" text-anchor="middle" font-family="Lilita One, sans-serif" font-size="16" fill="${INK}" transform="rotate(-3 298 165)">THE TRADER</text></svg>`;
}

/** A diamond, the premium currency: icy white and blue with a sparkle, where the gems of a match are purple. */
const diamond = (x: number, y: number, scale: number) =>
  `<g transform="translate(${x} ${y}) scale(${scale})"><path d="M-10 -2 L0 9 L10 -2Z" fill="#8fdcff" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M-6 -7.5 H6 L10 -2 H-10Z" fill="#f2fcff" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M-3 -2 L0 9 L3 -2 M-6 -7.5 L-3 -2 M6 -7.5 L3 -2" fill="none" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/><path d="M9 -13 l0.9 2.1 2.1 0.9 -2.1 0.9 -0.9 2.1 -0.9 -2.1 -2.1 -0.9 2.1 -0.9z" fill="#fff" stroke="${INK}" stroke-width="0.8"/></g>`;

/** The drawing of a pack of diamonds: a pouch, a sack, a chest, a minecart, fuller and fuller. */
export function packArt(id: string): string {
  const shadow = (radius: number) => `<ellipse cx="50" cy="75" rx="${radius}" ry="4.5" fill="rgba(0,0,0,0.3)"/>`;
  const body: Record<string, string> = {
    pouch: `${shadow(28)}<path d="M30 40 q-8 30 20 33 q28 -3 20 -33z" fill="#b07a45" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M33 40 q17 6 34 0" fill="none" stroke="${INK}" stroke-width="3"/>${diamond(43, 30, 1)}${diamond(58, 33, 0.9)}`,
    sack: `${shadow(36)}<path d="M22 38 q-10 34 28 36 q38 -2 28 -36z" fill="#c08a52" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M26 38 q24 8 48 0" fill="none" stroke="${INK}" stroke-width="3"/>${diamond(36, 27, 1)}${diamond(52, 21, 1.1)}${diamond(66, 28, 1)}${diamond(76, 66, 0.7)}`,
    chest: `${shadow(40)}<path d="M16 30 q34 -22 68 0 l-2 6 h-64z" fill="#8b5a2b" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>${diamond(31, 29, 0.9)}${diamond(48, 23, 1.1)}${diamond(65, 27, 1)}${diamond(75, 32, 0.7)}<rect x="16" y="36" width="68" height="36" rx="4" fill="#a86b33" stroke="${INK}" stroke-width="3"/><rect x="16" y="46" width="68" height="6" fill="#f2c14e" stroke="${INK}" stroke-width="2"/><rect x="44" y="42" width="12" height="16" rx="2" fill="#f2c14e" stroke="${INK}" stroke-width="2.5"/>`,
    minecart: `${shadow(44)}${diamond(23, 25, 1)}${diamond(39, 17, 1.2)}${diamond(59, 19, 1.2)}${diamond(75, 25, 1)}${diamond(44, 30, 0.9)}${diamond(63, 31, 0.8)}<path d="M8 34 h84 l-8 30 h-68z" fill="#6a7f96" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M12 44 h76" stroke="${INK}" stroke-width="2"/><circle cx="28" cy="68" r="8" fill="#3a2a52" stroke="${INK}" stroke-width="3"/><circle cx="72" cy="68" r="8" fill="#3a2a52" stroke="${INK}" stroke-width="3"/>`,
  };
  return `<svg viewBox="0 0 100 80" aria-hidden="true">${body[id] ?? body.pouch}</svg>`;
}

/** The Jeweler's counter, opposite the Trader: a Rock Golem with a loupe sells the diamonds. */
export function jewelerArt(): string {
  const stripes = Array.from(
    { length: 9 },
    (_, i) =>
      `<path d="M${i * 40} 12 h40 v30 q-10 12 -20 0 q-10 12 -20 0z" fill="${i % 2 ? "#5aa9d6" : "#dff6ff"}" stroke="${INK}" stroke-width="2.5"/>`,
  ).join("");
  return `<svg viewBox="0 0 360 190" role="img" aria-label="The Jeweler behind the counter">
    <rect width="360" height="190" fill="#1b2c45"/><circle cx="270" cy="70" r="70" fill="#8fdcff" opacity="0.08"/>
    <path d="M8 40 V178 M352 40 V178" stroke="#3d5f80" stroke-width="8"/>${stripes}
    <rect x="0" y="4" width="360" height="12" fill="#2c4a66" stroke="${INK}" stroke-width="2.5"/>
    <path d="M222 140 C214 96 236 62 266 60 C298 58 316 92 308 140Z" fill="#7d8a99" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round"/>
    <path d="M240 84 l10 8 M292 80 l-8 10 M230 118 l12 -4" stroke="#5f6b78" stroke-width="4" stroke-linecap="round"/>
    <circle cx="254" cy="102" r="6" fill="#8fdcff" stroke="${INK}" stroke-width="2.5"/><circle cx="282" cy="102" r="6" fill="#8fdcff" stroke="${INK}" stroke-width="2.5"/>
    <circle cx="282" cy="102" r="12" fill="none" stroke="#f2c14e" stroke-width="3.5"/><path d="M293 108 l14 10" stroke="#f2c14e" stroke-width="4" stroke-linecap="round"/>
    <path d="M256 122 q12 7 24 0" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>
    <rect x="0" y="140" width="360" height="50" fill="#3d5f80" stroke="${INK}" stroke-width="3"/><rect x="0" y="140" width="360" height="7" fill="#8fdcff"/><path d="M0 164 h360" stroke="#2c4a66" stroke-width="2.5"/>
    ${diamond(196, 132, 1.3)}${diamond(214, 134, 0.9)}${diamond(330, 132, 1.1)}
    <rect x="236" y="152" width="110" height="30" rx="6" fill="#ecfbff" stroke="${INK}" stroke-width="2.5" transform="rotate(-3 291 167)"/>
    <text x="291" y="173" text-anchor="middle" font-family="Lilita One, sans-serif" font-size="16" fill="${INK}" transform="rotate(-3 291 167)">THE JEWELER</text></svg>`;
}

/** The colour behind a decoration's drawing: blue for the taps, dark for the props, icy for the winter hat. */
function decorBackground(slot: string, variant: string): string {
  if (slot === "tap") return "#1f3350";
  if (slot === "front" || slot === "back") return "#2c2140";
  return variant === "winter" ? "#18324a" : "#2a1b40";
}

/** The drawing of one item, in a rounded square of its theme's colour. */
export function itemArt(item: Pick<ShopItem, "id" | "kind" | "category" | "theme" | "slot" | "variant">): string {
  const theme = item.theme ?? "base";
  let body = "";
  if (item.kind === "decor" && item.slot && item.variant) {
    const bg = decorBackground(item.slot, item.variant);
    return `<svg viewBox="0 0 80 80" aria-hidden="true"><rect x="2" y="2" width="76" height="76" rx="16" fill="${bg}"/>${decorArt(item.slot, item.variant)}</svg>`;
  }
  if (item.kind === "perk")
    // No ads: a screen with a play button, struck through.
    body = `<rect x="13" y="20" width="54" height="38" rx="9" fill="#7cc4ff" stroke="${INK}" stroke-width="3.5"/><path d="M34 30v18l15-9z" fill="#fff" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M30 66h20" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><path d="M16 14l48 54" stroke="${INK}" stroke-width="8" stroke-linecap="round"/><path d="M16 14l48 54" stroke="#ff8a7d" stroke-width="4" stroke-linecap="round"/>`;
  else if (item.kind === "pack")
    body = `<circle cx="40" cy="40" r="33" fill="none" stroke="#ffd86b" stroke-width="5" stroke-dasharray="10 5"/>${crystal("founder", 40, 62, 0.6)}`;
  else if (item.kind === "set")
    body = `<g transform="translate(-64 -60) scale(0.65)">${island(theme, 160, 150, 110)}</g>${crystal(theme, 40, 56, 0.45)}`;
  else if (item.kind === "emote") {
    const emote = premiumEmotes.find((x) => x.id === item.id);
    if (emote?.text) body = bubble(emote.text);
    else
      body = `${grower(theme, 40, 70, 1)}<path d="M62 18 q8 6 4 16 M68 12 q12 10 6 26" stroke="#ffd86b" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  } else {
    body =
      {
        crystal: `<g transform="translate(0 8)">${crystal(theme, 40, 70, 0.78)}</g>`,
        burst: `${crystal(theme, 40, 76, 0.4)}${burst(theme, 40, 40)}`,
        island: `<g transform="translate(-64 -64) scale(0.65)">${island(theme, 160, 150, 120)}</g>${crystal(theme, 40, 38, 0.3)}`,
        mascot: grower(theme, 40, 72, 1.15),
        pickaxe: pickaxe(theme, 40, 64, 0.85),
        attacks: `${rat(theme, 26, 60, 0.8)}${sack(theme, 58, 46, 0.75)}`,
        buildings: shaft(theme, 40, 76),
        heroes: gnome(theme, 40, 72, 0.8, true),
      }[item.category ?? "crystal"] ?? "";
  }
  return `<svg viewBox="0 0 80 80" aria-hidden="true"><rect x="2" y="2" width="76" height="76" rx="16" fill="${paletteOf(theme).bg}"/>${body}</svg>`;
}

/** An item's drawing as an element. */
export function ItemArt({
  item,
  size = 64,
}: {
  item: Pick<ShopItem, "id" | "kind" | "category" | "theme" | "slot" | "variant">;
  size?: number;
}) {
  return (
    <span
      className="item-art"
      style={{ width: size, height: size }}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: itemArt() writes only numbers and constants of this file and of core's premiumEmotes; the item's id, theme, slot, variant and category only pick among them
      dangerouslySetInnerHTML={{ __html: itemArt(item) }}
    />
  );
}
