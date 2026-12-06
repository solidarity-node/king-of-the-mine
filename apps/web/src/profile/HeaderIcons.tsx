// The small icons of the home page's header and its menu. Decorative: each button has its words.

export function BagIcon() {
  return (
    <svg viewBox="0 0 32 32" width="24" height="24" aria-hidden="true">
      <path
        d="M6.5 11.5h19l-1.5 14.8a2.2 2.2 0 0 1-2.2 2H10.2a2.2 2.2 0 0 1-2.2-2z"
        fill="#8f5bd6"
        stroke="#160f24"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path
        d="M11.5 11.5V9.4a4.5 4.5 0 0 1 9 0v2.1"
        fill="none"
        stroke="#160f24"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M16 15.5l3.4 3.2-3.4 4.2-3.4-4.2z"
        fill="#c9a8ff"
        stroke="#160f24"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CardIcon() {
  return (
    <svg viewBox="0 0 28 28" width="26" height="26" aria-hidden="true">
      <rect x="3" y="6" width="22" height="16" rx="3" fill="#4b2f7a" stroke="#160f24" strokeWidth="2.2" />
      <circle cx="10" cy="13" r="3" fill="#f2c6a0" stroke="#160f24" strokeWidth="1.8" />
      <path d="M6 19c.8-2.4 2.2-3.2 4-3.2s3.2.8 4 3.2" fill="#e05a4f" stroke="#160f24" strokeWidth="1.8" />
      <path d="M17 12h5M17 16h4" stroke="#ffd86b" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function BoardIcon() {
  return (
    <svg viewBox="0 0 28 28" width="26" height="26" aria-hidden="true">
      <rect x="3" y="5" width="22" height="15" rx="2" fill="#a86b3c" stroke="#160f24" strokeWidth="2.2" />
      <path d="M9 20v5M19 20v5" stroke="#160f24" strokeWidth="2.4" strokeLinecap="round" />
      <rect
        x="6.5"
        y="8"
        width="6"
        height="7"
        fill="#fff3d6"
        stroke="#160f24"
        strokeWidth="1.6"
        transform="rotate(-6 9.5 11.5)"
      />
      <rect
        x="15"
        y="8"
        width="6"
        height="7"
        fill="#fff3d6"
        stroke="#160f24"
        strokeWidth="1.6"
        transform="rotate(5 18 11.5)"
      />
    </svg>
  );
}

export function ChainIcon() {
  return (
    <svg viewBox="0 0 28 28" width="26" height="26" aria-hidden="true">
      <rect x="3" y="9" width="13" height="10" rx="5" fill="none" stroke="#7fd3ff" strokeWidth="3" />
      <rect x="12" y="9" width="13" height="10" rx="5" fill="none" stroke="#7fd3ff" strokeWidth="3" />
    </svg>
  );
}

/** A speech bubble with a question mark: Help & support. */
export function HelpIcon() {
  return (
    <svg viewBox="0 0 28 28" width="26" height="26" aria-hidden="true">
      <path
        d="M5 5.5h18a2.5 2.5 0 0 1 2.5 2.5v10a2.5 2.5 0 0 1-2.5 2.5H13l-5.5 4.5V20.5H5A2.5 2.5 0 0 1 2.5 18V8A2.5 2.5 0 0 1 5 5.5z"
        fill="#4aa3df"
        stroke="#160f24"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M11.2 10.6a2.9 2.9 0 1 1 4 2.7c-.8.4-1.2.9-1.2 1.8"
        fill="none"
        stroke="#fffaf2"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="14" cy="17.6" r="1.3" fill="#fffaf2" />
    </svg>
  );
}

export function KeyIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <circle cx="8" cy="12" r="4.5" fill="none" stroke="currentColor" strokeWidth="2.6" />
      <path d="M12.5 12H21M18 12v3.5M21 12v2.5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function DoorIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d="M13 4H6v16h7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
      <path
        d="M11 12h10M17.5 8.5L21 12l-3.5 3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
