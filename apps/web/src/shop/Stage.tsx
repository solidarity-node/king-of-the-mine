import { useEffect, useRef, useState } from "react";
import { decorSlots, skinCategories, type Decorations, type Skins } from "@kingofthemine/core";
import type { CharacterKind } from "../arena/models.ts";
import type { Showcase } from "../arena/Showcase.ts";

/** The island in 3D, loaded with three.js when an item opens; the base drawing without 3D. */
export function Stage({
  skins,
  decorations,
  gesture,
  miner,
}: {
  skins: Skins;
  decorations: Decorations;
  gesture: string | null;
  miner: CharacterKind;
}) {
  const host = useRef<HTMLDivElement>(null);
  const showcase = useRef<Showcase | null>(null);
  const latest = useRef({ skins, decorations, gesture, miner });
  latest.current = { skins, decorations, gesture, miner };
  const [flat, setFlat] = useState(false);
  useEffect(() => {
    let gone = false;
    void import("../arena/Showcase.ts").then(({ Showcase, canShow3D }) => {
      if (gone || !host.current) return;
      if (!canShow3D()) return setFlat(true);
      showcase.current = new Showcase(host.current);
      const shown = latest.current;
      showcase.current.show(shown.skins, shown.miner, shown.gesture, shown.decorations);
    });
    return () => {
      gone = true;
      showcase.current?.dispose();
      showcase.current = null;
    };
  }, []);
  // What the island wears, in one string: the stage changes only when it does, not at each render.
  const worn = `${skinCategories.map((category) => skins[category]).join(",")}|${decorSlots.map((slot) => decorations[slot] ?? "").join(",")}|${gesture ?? ""}|${miner}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `worn` sums up what the island wears; the effect reads it through `latest`, as the props are new objects at each render
  useEffect(() => {
    const shown = latest.current;
    showcase.current?.show(shown.skins, shown.miner, shown.gesture, shown.decorations);
  }, [worn]);
  return (
    <div className="fit-3d" ref={host}>
      {flat && (
        <p className="fit-flat">
          Looks show in 3D, and this device can't draw it: you will see the base look in matches.
        </p>
      )}
    </div>
  );
}
