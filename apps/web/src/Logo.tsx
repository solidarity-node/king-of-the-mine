/** The Clicker Wars gem, flat cartoon style. */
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
