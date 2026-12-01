import { premiumEmotes, type ShopItem } from "@clickerwars/core";

// Flat drawings of the shop's items, for the strips and the pay sheet.
// The fitting room shows the real thing in 3D;
// these thumbnails follow the same palettes (arena/themes.ts). Decorative:
// built from constants only, never from what a player typed.

const INK = "#160f24";

interface Palette {
  bg: string;
  top: string;
  side: string;
  line: string;
  cr: [string, string, string];
  glow: string;
  wood: string;
  trim: string;
  cloth: string;
  accent: string;
}

const P: Record<string, Palette> = {
  base: { bg: "#2a1b40", top: "#7a5a9a", side: "#3e2a5a", line: "#9b7cc0", cr: ["#c3a3f2", "#8f5bd6", "#efe4ff"], glow: "#a47bff", wood: "#a86b3c", trim: "#9fb3c8", cloth: "#8f5bd6", accent: "#ffd86b" },
  lava: { bg: "#3a1010", top: "#3d2b33", side: "#1d1218", line: "#ff7a1a", cr: ["#ffb35c", "#ff5a1f", "#ffe2a8"], glow: "#ff6a00", wood: "#3b2a2f", trim: "#ff8a2a", cloth: "#b8321f", accent: "#ffb347" },
  frost: { bg: "#123459", top: "#e6f6ff", side: "#7fb6dc", line: "#bde9ff", cr: ["#d6f8ff", "#4fc0ec", "#ffffff"], glow: "#7fe0ff", wood: "#6f8fb0", trim: "#e8fbff", cloth: "#3f7fc2", accent: "#bfefff" },
  moss: { bg: "#1f3a24", top: "#4f7a4a", side: "#2c3f2a", line: "#7be0a0", cr: ["#9ff0bf", "#2fb36a", "#e0ffe9"], glow: "#3be08a", wood: "#6b4a2a", trim: "#9fc38a", cloth: "#3b7a4a", accent: "#7be0a0" },
  founder: { bg: "#2e1a4a", top: "#7a5a9a", side: "#3e2a5a", line: "#ffd86b", cr: ["#ffe38f", "#c9952a", "#fff6d6"], glow: "#a05cff", wood: "#a86b3c", trim: "#ffd86b", cloth: "#8f5bd6", accent: "#ffd86b" },
};
const pal = (t: string | undefined) => P[t ?? "base"] ?? P.base!;

function crystal(t: string, x: number, y: number, s: number) {
  const k = pal(t);
  const [a, b, c] = k.cr;
  let extra = "";
  if (t === "founder") extra = `<path d="M${x - 26 * s} ${y} l6 ${-14 * s} l10 ${8 * s} l10 ${-12 * s} l10 ${12 * s} l10 ${-8 * s} l6 ${14 * s} z" fill="#ffd86b" stroke="${INK}" stroke-width="2.5"/>`;
  if (t === "lava") extra = `<path d="M${x - 4 * s} ${y - 50 * s} l6 ${14 * s} l-6 ${10 * s} l8 ${14 * s}" stroke="#fff1c4" stroke-width="${2.5 * s}" fill="none"/>`;
  if (t === "frost") extra = `<path d="M${x - 22 * s} ${y - 30 * s} l-10 -8 M${x + 22 * s} ${y - 26 * s} l11 -7" stroke="${c}" stroke-width="${3 * s}" stroke-linecap="round"/>`;
  if (t === "moss") extra = `<path d="M${x - 18 * s} ${y - 2} q-10 -8 -4 -16 q6 6 4 16z M${x + 16 * s} ${y - 2} q12 -6 6 -16 q-8 6 -6 16z" fill="#3bb37f" stroke="${INK}" stroke-width="2"/>`;
  const body = `M${x} ${y - 70 * s} L${x + 24 * s} ${y - 42 * s} L${x + 18 * s} ${y} L${x - 18 * s} ${y} L${x - 24 * s} ${y - 42 * s} Z`;
  return `<circle cx="${x}" cy="${y - 34 * s}" r="${46 * s}" fill="${k.glow}" opacity="0.28"/>
    <path d="${body}" fill="${a}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M${x} ${y - 70 * s} L${x + 24 * s} ${y - 42 * s} L${x + 18 * s} ${y} L${x + 4 * s} ${y} Z" fill="${b}"/>
    <path d="M${x - 8 * s} ${y - 54 * s} L${x - 16 * s} ${y - 40 * s} L${x - 10 * s} ${y - 12 * s}" stroke="${c}" stroke-width="${4 * s}" fill="none" stroke-linecap="round"/>
    <path d="${body}" fill="none" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>${extra}`;
}

function island(t: string, x: number, y: number, w: number) {
  const k = pal(t);
  let deco = "";
  if (t === "lava") deco = `<path d="M${x - w * 0.7} ${y + 10} l14 8 l10 -5 l16 10 M${x + w * 0.2} ${y + 12} l12 6 l16 -3" stroke="${k.line}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
  if (t === "frost") deco = `<path d="M${x - w + 4} ${y} q${w / 6} 10 ${w / 3} 0 q${w / 6} 10 ${w / 3} 0 q${w / 6} 10 ${w / 3} 0 q${w / 6} 10 ${w / 3} 0 q${w / 6} 10 ${w / 3} 0 q${w / 6} 10 ${w / 3} 0" fill="#fff" stroke="${INK}" stroke-width="2"/>`;
  if (t === "moss") deco = [-0.6, -0.1, 0.45].map((d) => `<circle cx="${x + d * w}" cy="${y - 4}" r="${w * 0.1}" fill="#3bb37f" stroke="${INK}" stroke-width="1.5"/>`).join("");
  return `<path d="M${x - w} ${y} Q${x - w + 10} ${y + w * 0.4} ${x} ${y + w * 0.42} Q${x + w - 10} ${y + w * 0.4} ${x + w} ${y} Z" fill="${k.side}" stroke="${INK}" stroke-width="3"/>
    <ellipse cx="${x}" cy="${y}" rx="${w}" ry="${w * 0.24}" fill="${k.top}" stroke="${INK}" stroke-width="3"/>${deco}`;
}

function shaft(t: string, x: number, y: number) {
  const k = pal(t);
  let extra = "";
  if (t === "lava") extra = `<path d="M${x - 20} ${y - 6} h40" stroke="${k.trim}" stroke-width="4"/>`;
  if (t === "frost") extra = `<path d="M${x - 16} ${y - 34} q16 -8 32 0" stroke="#fff" stroke-width="6" stroke-linecap="round"/>`;
  if (t === "moss") extra = `<circle cx="${x - 12}" cy="${y - 50}" r="6" fill="#3bb37f" stroke="${INK}" stroke-width="2"/><circle cx="${x + 14}" cy="${y - 24}" r="5" fill="#5fcf7f" stroke="${INK}" stroke-width="2"/>`;
  return `<path d="M${x - 24} ${y} L${x - 6} ${y - 62} M${x + 24} ${y} L${x + 6} ${y - 62} M${x - 16} ${y - 30} H${x + 16}" stroke="${k.wood}" stroke-width="7" stroke-linecap="round"/>
    <circle cx="${x}" cy="${y - 66}" r="12" fill="${k.trim}" stroke="${INK}" stroke-width="3"/><circle cx="${x}" cy="${y - 66}" r="3.5" fill="${INK}"/>
    <rect x="${x - 18}" y="${y - 22}" width="36" height="24" rx="4" fill="${k.wood}" stroke="${INK}" stroke-width="3"/><rect x="${x - 7}" y="${y - 14}" width="14" height="16" rx="3" fill="${INK}"/>${extra}`;
}

function gnome(t: string, x: number, y: number, s: number, ring: boolean) {
  const k = pal(t);
  const collar: Record<string, string> = {
    lava: `<path d="M${x - 16 * s} ${y - 32 * s} q${16 * s} ${10 * s} ${32 * s} 0" stroke="#ff6a00" stroke-width="${5 * s}" fill="none"/><path d="M${x - 18 * s} ${y - 30 * s} l-6 -10 l8 4z M${x + 18 * s} ${y - 30 * s} l6 -10 l-8 4z" fill="#2b1f26" stroke="${INK}" stroke-width="1.5"/>`,
    frost: `<path d="M${x - 17 * s} ${y - 31 * s} q${17 * s} ${11 * s} ${34 * s} 0" stroke="#f4fbff" stroke-width="${7 * s}" fill="none" stroke-linecap="round"/>`,
    moss: `<ellipse cx="${x - 16 * s}" cy="${y - 30 * s}" rx="${7 * s}" ry="${3 * s}" fill="#3bb37f" stroke="${INK}" stroke-width="1.5"/><ellipse cx="${x + 16 * s}" cy="${y - 30 * s}" rx="${7 * s}" ry="${3 * s}" fill="#3bb37f" stroke="${INK}" stroke-width="1.5"/>`,
  };
  return `${ring ? `<ellipse cx="${x}" cy="${y + 2}" rx="${26 * s}" ry="${8 * s}" fill="none" stroke="#5be0a0" stroke-width="4"/>` : ""}
    <path d="M${x - 18 * s} ${y} q${-2 * s} ${-34 * s} ${18 * s} ${-34 * s} q${20 * s} 0 ${18 * s} ${34 * s}z" fill="${t === "founder" ? P.base!.cloth : k.cloth}" stroke="${INK}" stroke-width="3"/>
    <circle cx="${x}" cy="${y - 44 * s}" r="${13 * s}" fill="#f2c9a0" stroke="${INK}" stroke-width="3"/>
    <path d="M${x - 11 * s} ${y - 40 * s} q${11 * s} ${22 * s} ${22 * s} 0" fill="#fff" stroke="${INK}" stroke-width="2.5"/>
    <path d="M${x - 16 * s} ${y - 46 * s} L${x} ${y - 82 * s} L${x + 16 * s} ${y - 46 * s} Z" fill="#e05a4f" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>${collar[t] ?? ""}`;
}

/** A Crystal Grower, the mascot of the cave folk, in a theme: a boulder on stubby feet, crystals growing from its back. */
function grower(t: string, x: number, y: number, s: number) {
  const k = pal(t);
  const rock: Record<string, string> = { lava: "#2b1f26", frost: "#cfe9f7", moss: "#7d8f68" };
  const body = rock[t] ?? "#a89077";
  const [a, b] = t === "base" || t === "founder" ? ["#ffbf4a", "#c96a00"] : k.cr;
  const spike = (dx: number, h: number, tilt: number) =>
    `<path d="M${x + dx * s - 6 * s} ${y - 36 * s} L${x + dx * s + tilt * s} ${y - (36 + h) * s} L${x + dx * s + 6 * s} ${y - 36 * s} Z" fill="${a}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/><path d="M${x + dx * s + tilt * s} ${y - (36 + h) * s} L${x + dx * s + 6 * s} ${y - 36 * s} L${x + dx * s + 1 * s} ${y - 36 * s} Z" fill="${b}"/>`;
  let deco = "";
  if (t === "lava") deco = `<path d="M${x - 12 * s} ${y - 20 * s} l6 5 l-3 6 l7 4 M${x + 10 * s} ${y - 30 * s} l-4 7 l6 4" stroke="#ff7a1a" stroke-width="${2.5 * s}" fill="none" stroke-linecap="round"/>`;
  if (t === "frost") deco = `<path d="M${x - 20 * s} ${y - 32 * s} q${20 * s} ${-12 * s} ${40 * s} 0" stroke="#ffffff" stroke-width="${6 * s}" fill="none" stroke-linecap="round"/>`;
  if (t === "moss") deco = `<circle cx="${x - 14 * s}" cy="${y - 30 * s}" r="${6 * s}" fill="#3bb37f" stroke="${INK}" stroke-width="1.5"/><circle cx="${x + 12 * s}" cy="${y - 10 * s}" r="${5 * s}" fill="#5fcf7f" stroke="${INK}" stroke-width="1.5"/>`;
  return `${spike(-12, 20, -4)}${spike(10, 18, 4)}${spike(0, 28, 0)}
    <ellipse cx="${x - 10 * s}" cy="${y - 2 * s}" rx="${7 * s}" ry="${4 * s}" fill="${body}" stroke="${INK}" stroke-width="2.5"/>
    <ellipse cx="${x + 10 * s}" cy="${y - 2 * s}" rx="${7 * s}" ry="${4 * s}" fill="${body}" stroke="${INK}" stroke-width="2.5"/>
    <path d="M${x - 24 * s} ${y - 16 * s} Q${x - 26 * s} ${y - 40 * s} ${x - 4 * s} ${y - 42 * s} Q${x + 24 * s} ${y - 42 * s} ${x + 25 * s} ${y - 18 * s} Q${x + 22 * s} ${y - 2 * s} ${x} ${y - 4 * s} Q${x - 22 * s} ${y - 2 * s} ${x - 24 * s} ${y - 16 * s} Z" fill="${body}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="${x - 7 * s}" cy="${y - 22 * s}" r="${2.6 * s}" fill="${INK}"/><circle cx="${x + 7 * s}" cy="${y - 22 * s}" r="${2.6 * s}" fill="${INK}"/>${deco}`;
}

function pickaxe(t: string, x: number, y: number, s: number) {
  const k = pal(t);
  const head = t === "base" || t === "founder" ? "#b8c4d2" : t === "lava" ? "#ff8a2a" : t === "frost" ? "#9fe6ff" : "#7d8f68";
  const handle = t === "lava" ? "#2b1f26" : t === "frost" ? "#e8fbff" : k.wood;
  let extra = "";
  if (t === "lava") extra = `<circle cx="${x - 20 * s}" cy="${y - 34 * s}" r="${4 * s}" fill="#ffd08a" stroke="#ff5a1f" stroke-width="2"/><circle cx="${x + 18 * s}" cy="${y - 44 * s}" r="${3.5 * s}" fill="#ffd08a" stroke="#ff5a1f" stroke-width="2"/>`;
  if (t === "frost") extra = `<path d="M${x - 30 * s} ${y - 26 * s} l-6 10 l8 -2z M${x + 26 * s} ${y - 50 * s} l10 -4 l-6 8z" fill="#ffffff" stroke="${INK}" stroke-width="1.8"/>`;
  if (t === "moss") extra = `<ellipse cx="${x - 2 * s}" cy="${y - 8 * s}" rx="${8 * s}" ry="${3 * s}" fill="#3bb37f" stroke="${INK}" stroke-width="1.5" transform="rotate(-30 ${x - 2 * s} ${y - 8 * s})"/>`;
  return `<circle cx="${x}" cy="${y - 30 * s}" r="${40 * s}" fill="${k.glow}" opacity="0.22"/>
    <path d="M${x - 22 * s} ${y + 12 * s} L${x + 14 * s} ${y - 40 * s}" stroke="${INK}" stroke-width="${10 * s}" stroke-linecap="round"/>
    <path d="M${x - 22 * s} ${y + 12 * s} L${x + 14 * s} ${y - 40 * s}" stroke="${handle}" stroke-width="${6 * s}" stroke-linecap="round"/>
    <path d="M${x - 30 * s} ${y - 24 * s} Q${x - 6 * s} ${y - 62 * s} ${x + 34 * s} ${y - 50 * s} Q${x + 2 * s} ${y - 48 * s} ${x - 30 * s} ${y - 24 * s} Z" fill="${head}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>${extra}`;
}

function rat(t: string, x: number, y: number, s: number) {
  const acc: Record<string, string> = {
    lava: `<path d="M${x + 6 * s} ${y - 12 * s} q8 -8 16 0z" fill="#2b1f26" stroke="${INK}" stroke-width="2"/>`,
    frost: `<path d="M${x + 4 * s} ${y - 3 * s} q8 4 16 -2" stroke="#e05a4f" stroke-width="${4 * s}" fill="none" stroke-linecap="round"/>`,
    moss: `<ellipse cx="${x - 2 * s}" cy="${y - 10 * s}" rx="${9 * s}" ry="${3 * s}" fill="#3bb37f" stroke="${INK}" stroke-width="1.5"/>`,
  };
  return `<path d="M${x - 16 * s} ${y + 2 * s} q-14 -2 -18 -12" stroke="#e8a07a" stroke-width="${3 * s}" fill="none" stroke-linecap="round"/>
    <ellipse cx="${x}" cy="${y}" rx="${16 * s}" ry="${9 * s}" fill="#9a8f84" stroke="${INK}" stroke-width="2.5"/>
    <circle cx="${x + 14 * s}" cy="${y - 4 * s}" r="${7 * s}" fill="#9a8f84" stroke="${INK}" stroke-width="2.5"/>
    <circle cx="${x + 10 * s}" cy="${y - 10 * s}" r="${4 * s}" fill="#e8a07a" stroke="${INK}" stroke-width="2"/>
    <circle cx="${x + 17 * s}" cy="${y - 5 * s}" r="1.6" fill="${INK}"/>${acc[t] ?? ""}`;
}

function sack(t: string, x: number, y: number, s: number) {
  const tie = { base: "#7a4a28", lava: "#ff6a00", frost: "#ffffff", moss: "#3bb37f", founder: "#7a4a28" }[t] ?? "#7a4a28";
  return `<path d="M${x - 18 * s} ${y + 16 * s} q-6 -26 8 -32 l-4 -8 h28 l-4 8 q14 6 8 32 z" fill="#a8794a" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M${x - 10 * s} ${y - 16 * s} h20" stroke="${tie}" stroke-width="${5 * s}" stroke-linecap="round"/>`;
}

function burst(t: string, x: number, y: number) {
  const k = pal(t);
  const at = [[-30, 6], [28, -2], [-18, -22], [22, -26], [0, -34]];
  return at
    .map(([dx, dy], i) => {
      const px = x + dx!, py = y + dy!;
      if (t === "lava") return `<circle cx="${px}" cy="${py}" r="${4 + (i % 2)}" fill="#ffb347" stroke="#ff5a1f" stroke-width="2"/>`;
      if (t === "frost") return `<path d="M${px - 6} ${py} h12 M${px} ${py - 6} v12 M${px - 4} ${py - 4} l8 8 M${px + 4} ${py - 4} l-8 8" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>`;
      if (t === "moss") return `<ellipse cx="${px}" cy="${py}" rx="7" ry="3" fill="#6be09a" stroke="${INK}" stroke-width="1.5" transform="rotate(${i * 40} ${px} ${py})"/>`;
      return `<path d="M${px} ${py - 6} l5 6 l-5 6 l-5 -6z" fill="${k.cr[0]}" stroke="${INK}" stroke-width="1.8"/>`;
    })
    .join("");
}

/** The drawing of one item, in a rounded square of its theme's colour. */
export function itemArt(item: Pick<ShopItem, "id" | "kind" | "category" | "theme">): string {
  const t = item.theme ?? "base";
  let body = "";
  if (item.kind === "perk")
    // No ads: a screen with a play button, struck through.
    body = `<rect x="13" y="20" width="54" height="38" rx="9" fill="#7cc4ff" stroke="${INK}" stroke-width="3.5"/><path d="M34 30v18l15-9z" fill="#fff" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M30 66h20" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><path d="M16 14l48 54" stroke="${INK}" stroke-width="8" stroke-linecap="round"/><path d="M16 14l48 54" stroke="#ff8a7d" stroke-width="4" stroke-linecap="round"/>`;
  else if (item.kind === "pack") body = `<circle cx="40" cy="40" r="33" fill="none" stroke="#ffd86b" stroke-width="5" stroke-dasharray="10 5"/>${crystal("founder", 40, 62, 0.6)}`;
  else if (item.kind === "set") body = `<g transform="translate(-64 -60) scale(0.65)">${island(t, 160, 150, 110)}</g>${crystal(t, 40, 56, 0.45)}`;
  else if (item.kind === "emote") {
    const e = premiumEmotes.find((x) => x.id === item.id);
    if (e?.text)
      body = `<path d="M10 16 h60 a6 6 0 0 1 6 6 v22 a6 6 0 0 1 -6 6 h-38 l-10 10 v-10 h-12 a6 6 0 0 1 -6 -6 v-22 a6 6 0 0 1 6 -6z" fill="#fff" stroke="${INK}" stroke-width="2.5"/><text x="40" y="38" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="700" font-size="10" fill="${INK}">${e.text}</text>`;
    else body = `${grower(t, 40, 70, 1)}<path d="M62 18 q8 6 4 16 M68 12 q12 10 6 26" stroke="#ffd86b" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  } else {
    body =
      {
        crystal: `<g transform="translate(0 8)">${crystal(t, 40, 70, 0.78)}</g>`,
        burst: `${crystal(t, 40, 76, 0.4)}${burst(t, 40, 40)}`,
        island: `<g transform="translate(-64 -64) scale(0.65)">${island(t, 160, 150, 120)}</g>${crystal(t, 40, 38, 0.3)}`,
        mascot: grower(t, 40, 72, 1.15),
        pickaxe: pickaxe(t, 40, 64, 0.85),
        attacks: `${rat(t, 26, 60, 0.8)}${sack(t, 58, 46, 0.75)}`,
        buildings: shaft(t, 40, 76),
        heroes: gnome(t, 40, 72, 0.8, true),
      }[item.category ?? "crystal"] ?? "";
  }
  return `<svg viewBox="0 0 80 80" aria-hidden="true"><rect x="2" y="2" width="76" height="76" rx="16" fill="${pal(t).bg}"/>${body}</svg>`;
}

/** An item's drawing as an element. */
export function ItemArt({ item, size = 64 }: { item: Pick<ShopItem, "id" | "kind" | "category" | "theme">; size?: number }) {
  return <span className="item-art" style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: itemArt(item) }} />;
}
