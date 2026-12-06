/** Stars, filled up to n, out of `of`. */
export function Stars({ n, of = 3, className = "" }: { n: number; of?: number; className?: string }) {
  return (
    <span className={`stars ${className}`} role="img" aria-label={`${n} of ${of} stars`}>
      {Array.from({ length: of }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the stars are a fixed row: a star's place is all there is to tell them apart
        <svg key={i} className={`star ${i < n ? "" : "off"}`} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 2.6l2.9 5.9 6.5.95-4.7 4.6 1.1 6.45L12 17.45 6.2 20.5l1.1-6.45-4.7-4.6 6.5-.95z" />
        </svg>
      ))}
    </span>
  );
}
