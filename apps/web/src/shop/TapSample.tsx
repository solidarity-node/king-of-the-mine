import { useCallback, useEffect, useRef } from "react";
import { play, soundOn, tapSound } from "../lib/sound.ts";
import { itemArt } from "./ShopArt.tsx";
import { tapSampleHint } from "./shopText.ts";

/** A crystal to tap: plays a tap sound and floats the gain in a numbers style. */
export function TapSample({ tap, numbers, hear }: { tap?: string; numbers?: string; hear: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const float = useCallback(() => {
    const floater = document.createElement("span");
    floater.className = `arena-float ${numbers ? `num-${numbers}` : ""}`;
    floater.textContent = "+1.0";
    floater.style.left = `${42 + Math.random() * 16}%`;
    floater.style.top = `${30 + Math.random() * 10}%`;
    host.current?.appendChild(floater);
    setTimeout(() => floater.remove(), 950);
  }, [numbers]);
  // The numbers fly by themselves, so they show without a tap.
  useEffect(() => {
    const timer = setInterval(float, 900);
    return () => clearInterval(timer);
  }, [float]);
  return (
    <div className="item-tap" ref={host}>
      <button
        type="button"
        className="item-tap-crystal"
        data-quiet
        aria-label="Tap the crystal"
        onClick={() => {
          play(tapSound(tap));
          float();
        }}
        // biome-ignore lint/security/noDangerouslySetInnerHtml: the base crystal of ShopArt.tsx, drawn from constants only
        dangerouslySetInnerHTML={{
          __html: itemArt({ id: "base-crystal", kind: "skin", category: "crystal", theme: "base" }),
        }}
      />
      <small>{tapSampleHint(hear, soundOn())}</small>
    </div>
  );
}
