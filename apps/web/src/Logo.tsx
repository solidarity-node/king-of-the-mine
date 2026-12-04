/** The Tap Wars gem, flat cartoon style. */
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

/**
 * The name of the game, big, on the race to riches of the home page
 * (2 December): gold letters of the game's font, outlined in the cave's ink,
 * with a dark step under them and a purple glow (styles.css, .home-logo).
 * In SVG, so that the outline sits behind the letters in every browser.
 */
export function TapWarsLogo() {
  const letters = { x: 210, textAnchor: "middle", fontFamily: "Lilita One, Fredoka, sans-serif", fontSize: 80, letterSpacing: 1 } as const;
  return (
    <svg viewBox="0 0 420 100" role="img" aria-label="Tap Wars">
      <defs>
        <linearGradient id="tap-wars-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff6c2" />
          <stop offset="0.5" stopColor="#ffd86b" />
          <stop offset="1" stopColor="#f0a12e" />
        </linearGradient>
      </defs>
      <text {...letters} y="87" fill="#160f24" stroke="#160f24" strokeWidth="14" strokeLinejoin="round">
        TAP WARS
      </text>
      <text {...letters} y="80" fill="url(#tap-wars-gold)" stroke="#160f24" strokeWidth="12" strokeLinejoin="round" paintOrder="stroke fill">
        TAP WARS
      </text>
    </svg>
  );
}
