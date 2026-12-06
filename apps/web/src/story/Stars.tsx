/** The numbers of the stars of a row, from 1 to `of`: each star's identity is its number. */
export const starNumbers = (of: number) => Array.from({ length: of }, (_, index) => index + 1);

/** Stars, filled up to `filled`, out of `of`. */
export function Stars({ filled, of = 3, className = "" }: { filled: number; of?: number; className?: string }) {
  return (
    <span className={`stars ${className}`} role="img" aria-label={`${filled} of ${of} stars`}>
      {starNumbers(of).map((star) => (
        <svg key={star} className={`star ${star <= filled ? "" : "off"}`} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 2.6l2.9 5.9 6.5.95-4.7 4.6 1.1 6.45L12 17.45 6.2 20.5l1.1-6.45-4.7-4.6 6.5-.95z" />
        </svg>
      ))}
    </span>
  );
}
