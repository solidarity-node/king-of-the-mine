import { useState } from "react";
import { artDataUrl } from "@kingofthemine/core";

// The pictures of the end of a match: the trophy, the broken gem, and the celebration of a victory.

/** Golden rays turning behind the trophy, and gems raining down. */
export function Celebration() {
  const [drops] = useState(() =>
    Array.from({ length: 18 }, (_, i) => ({
      id: i,
      left: Math.random() * 100,
      delay: Math.random() * 2.4,
      duration: 2.2 + Math.random() * 1.6,
      size: 14 + Math.random() * 14,
    })),
  );
  return (
    <div className="result-party" aria-hidden="true">
      <div className="result-rays" />
      {drops.map((drop) => (
        <img
          key={drop.id}
          className="result-drop"
          src={artDataUrl("gem")}
          alt=""
          style={{
            left: `${drop.left}%`,
            width: drop.size,
            height: drop.size,
            animationDelay: `${drop.delay}s`,
            animationDuration: `${drop.duration}s`,
          }}
        />
      ))}
    </div>
  );
}

/** The trophy of a victory; dim for a draw or a match the reader did not play. */
export function Trophy({ dim }: { dim: boolean }) {
  return (
    <svg viewBox="0 0 120 120" className={dim ? "dim" : ""} aria-hidden="true">
      <path d="M32 28 H14 C12 50 24 60 38 62" fill="none" stroke="#160f24" strokeWidth="12" strokeLinecap="round" />
      <path d="M88 28 H106 C108 50 96 60 82 62" fill="none" stroke="#160f24" strokeWidth="12" strokeLinecap="round" />
      <path d="M32 28 H14 C12 50 24 60 38 62" fill="none" stroke="#f2c14e" strokeWidth="5" strokeLinecap="round" />
      <path d="M88 28 H106 C108 50 96 60 82 62" fill="none" stroke="#f2c14e" strokeWidth="5" strokeLinecap="round" />
      <rect x="51" y="74" width="18" height="18" fill="#d9a531" stroke="#160f24" strokeWidth="5" />
      <path
        d="M30 16 H90 V42 C90 64 77 78 60 78 C43 78 30 64 30 42 Z"
        fill="#f2c14e"
        stroke="#160f24"
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <path
        d="M40 24 V42 C40 52 44 60 49 65"
        fill="none"
        stroke="#fff3c4"
        strokeWidth="5"
        strokeLinecap="round"
        opacity="0.85"
      />
      <polygon
        points="60,30 71,42 60,58 49,42"
        fill="#b48cff"
        stroke="#160f24"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <rect x="34" y="90" width="52" height="16" rx="5" fill="#8f5bd6" stroke="#160f24" strokeWidth="5" />
    </svg>
  );
}

/** The broken gem of a defeat. */
export function BrokenGem() {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <path
        d="M22 100 Q60 86 98 100 L92 114 L28 114 Z"
        fill="#2a1c40"
        stroke="#160f24"
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <g transform="rotate(-10 44 60)">
        <polygon
          points="58,12 30,40 44,98 54,66 46,46"
          fill="#7a6b8f"
          stroke="#160f24"
          strokeWidth="5"
          strokeLinejoin="round"
        />
        <polygon points="58,12 46,46 40,36" fill="#a497b5" />
      </g>
      <g transform="rotate(12 76 62)">
        <polygon
          points="64,14 92,42 74,100 64,68 72,48"
          fill="#5a4d6e"
          stroke="#160f24"
          strokeWidth="5"
          strokeLinejoin="round"
        />
      </g>
      <g fill="#a497b5" stroke="#160f24" strokeWidth="3">
        <polygon points="54,104 60,96 64,104" />
        <polygon points="82,96 88,90 90,98" />
      </g>
    </svg>
  );
}
