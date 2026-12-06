import { useEffect } from "react";

// The glowing cave behind the screens: a dark cave with stalactites, two
// flickering torches and a purple glow. UI decoration only: it lives in the app, not on the chain.
// While it is shown, the page switches to its dark colours.
export function CaveScene() {
  useCaveColors();
  return (
    <div className="cave-scene" aria-hidden="true">
      <svg className="cave-top" viewBox="0 0 400 120" preserveAspectRatio="none" aria-hidden="true">
        <path
          d="M0 0 H400 V40 L370 95 L346 40 L316 118 L286 46 L258 84 L230 30 L198 108 L166 38 L138 92 L108 34 L78 110 L50 44 L24 80 L0 40 Z"
          fill="#120b1e"
        />
      </svg>
      <svg className="cave-bottom" viewBox="0 0 400 160" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 40 Q100 0 200 26 T400 14 V160 H0 Z" fill="#1b1229" />
        <path d="M0 80 Q130 50 240 70 T400 64 V160 H0 Z" fill="#140d20" />
        <g fill="#8f5bd6" opacity="0.5">
          <path d="M44 38 l10 -26 l10 26 z" />
          <path d="M340 22 l8 -20 l8 20 z" />
          <path d="M312 44 l6 -14 l6 14 z" />
        </g>
      </svg>
      <span className="torch left" />
      <span className="torch right" />
    </div>
  );
}

/** Switches the page to the dark colours of the cave while the component shows. */
export function useCaveColors() {
  useEffect(() => {
    document.documentElement.classList.add("in-cave");
    return () => document.documentElement.classList.remove("in-cave");
  }, []);
}
