/** The King of the Mine gem, flat cartoon style. */
export function GemLogo({ size = 44 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <polygon points="16,9 48,9 60,25 32,58 4,25" fill="var(--gem)" stroke="var(--ink)" strokeWidth="4" strokeLinejoin="round" />
      <polygon points="24,25 32,9 40,25" fill="var(--gem-light)" stroke="var(--ink)" strokeWidth="3" strokeLinejoin="round" />
      <polyline points="4,25 60,25" fill="none" stroke="var(--ink)" strokeWidth="3" />
      <polyline points="16,9 24,25 32,58 40,25 48,9" fill="none" stroke="var(--ink)" strokeWidth="3" strokeLinejoin="round" />
      <polygon points="13,14 19,12 15,21" fill="var(--paper)" />
    </svg>
  );
}

const INK = "#160f24";

/**
 * The name of the game, big, on the race to riches of the home page and at
 * the top of the welcome page (5 December, option D of
 * mockups/home-name.html): KING and MINE in gold
 * letters of the game's font, "of the" small between them, and a gold crown
 * set with the game's gems, tilted on the K. Outlined in the cave's ink, with a
 * dark step under them and a purple glow (styles.css, .home-logo and
 * .vs-logo). Once per page: its gold is a gradient with an id. In SVG, so
 * that the outline sits behind the letters in every browser.
 */
export function TitleLogo() {
  return (
    <svg viewBox="0 0 420 130" role="img" aria-label="King of the Mine">
      <defs>
        <Gold id="title-gold" />
      </defs>
      <Crown cx={44} bottom={74} width={72} tilt={-14} gold="url(#title-gold)" />
      <Word text="KING" x={10} y={114} size={64} anchor="start" />
      <Word text="OF" x={205} y={80} size={30} />
      <Word text="THE" x={205} y={110} size={30} />
      <Word text="MINE" x={410} y={114} size={64} anchor="end" />
    </svg>
  );
}

/**
 * The crown of the name, alone, upright: the ranked matches among what signing
 * in gives, on the welcome page (Welcome.tsx). Decorative.
 */
export function CrownIcon({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-6 -4 92 70" aria-hidden="true">
      <defs>
        <Gold id="crown-gold" />
      </defs>
      <Crown cx={40} bottom={58} width={72} tilt={0} gold="url(#crown-gold)" />
    </svg>
  );
}

/** The gold of the name, light at the top, dark at the bottom. */
function Gold({ id }: { id: string }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#fff6c2" />
      <stop offset="0.5" stopColor="#ffd86b" />
      <stop offset="1" stopColor="#f0a12e" />
    </linearGradient>
  );
}

/** One word of the name: a dark step under it, then gold letters with their outline behind them. */
function Word({ text, x, y, size, anchor = "middle" }: { text: string; x: number; y: number; size: number; anchor?: "start" | "middle" | "end" }) {
  const stroke = Math.max(5, Math.min(12, size * 0.15));
  const step = Math.max(4, Math.min(7, size * 0.09));
  const letters = { x, textAnchor: anchor, fontFamily: "Lilita One, Fredoka, sans-serif", fontSize: size, letterSpacing: 1, strokeLinejoin: "round" } as const;
  return (
    <>
      <text {...letters} y={y + step} fill={INK} stroke={INK} strokeWidth={stroke + 2}>
        {text}
      </text>
      <text {...letters} y={y} fill="url(#title-gold)" stroke={INK} strokeWidth={stroke} paintOrder="stroke fill">
        {text}
      </text>
    </>
  );
}

/** The king's crown: gold (`gold`, a fill), a ruby, an amethyst, a sapphire and an emerald, tilted by `tilt` degrees around its base. */
function Crown({ cx, bottom, width, tilt, gold }: { cx: number; bottom: number; width: number; tilt: number; gold: string }) {
  const h = width * 0.62;
  const left = cx - width / 2;
  const right = cx + width / 2;
  const top = bottom - h;
  const shoulder = top + h * 0.18;
  const dip = top + h * 0.55;
  const outline = `M${left},${bottom} L${left},${shoulder} L${left + width * 0.25},${dip} L${cx},${top} L${right - width * 0.25},${dip} L${right},${shoulder} L${right},${bottom} Z`;
  const tips = [
    [left, shoulder, "#e05a4f"],
    [cx, top, "#8f5bd6"],
    [right, shoulder, "#4f8fe0"],
  ] as const;
  return (
    <g transform={`rotate(${tilt} ${cx} ${bottom})`}>
      <path d={outline} transform="translate(0 6)" fill={INK} stroke={INK} strokeWidth="12" strokeLinejoin="round" />
      <path d={outline} fill={gold} stroke={INK} strokeWidth="8" strokeLinejoin="round" paintOrder="stroke fill" />
      <rect x={left + 2} y={bottom - h * 0.28} width={width - 4} height={h * 0.16} fill="#f0a12e" />
      {tips.map(([x, y, color]) => (
        <circle key={color} cx={x} cy={y} r={width * 0.075} fill={color} stroke={INK} strokeWidth="4" />
      ))}
      <circle cx={cx} cy={bottom - h * 0.2} r={width * 0.09} fill="#5be0a0" stroke={INK} strokeWidth="4" />
    </g>
  );
}
