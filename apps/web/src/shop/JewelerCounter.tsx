import type { Ref } from "react";
import type { DiamondPack, ShopView } from "@kingofthemine/core";
import { Diamond } from "../ui/Rewards.tsx";
import { jewelerArt, packArt } from "./ShopArt.tsx";
import { dollars } from "./shopText.ts";
import { count } from "../lib/names.ts";

/** The Jeweler's counter, on top of the premium part: the four packs of diamonds, the best value marked. */
export function JewelerCounter({
  shop,
  counterRef,
  onPack,
}: {
  shop: ShopView;
  /** Where the shop scrolls to show the counter. */
  counterRef: Ref<HTMLDivElement>;
  onPack: (pack: DiamondPack) => void;
}) {
  // The pack with the most diamonds per dollar says so; nothing claims what we cannot show.
  const best = shop.packs.reduce<DiamondPack | null>(
    (most, pack) => (pack.bonus > (most?.bonus ?? 0) ? pack : most),
    null,
  )?.id;
  return (
    <div className="jeweler" ref={counterRef}>
      <div className="trader-stall jeweler-stall">
        <span
          // biome-ignore lint/security/noDangerouslySetInnerHtml: jewelerArt() builds its SVG from constants of ShopArt.tsx only, never from player or chain text
          dangerouslySetInnerHTML={{ __html: jewelerArt() }}
        />
        <p className="trader-say">
          Diamonds, fresh from the deep.
          <br />
          <b>More for more!</b>
        </p>
      </div>
      <div className="jeweler-packs">
        {shop.packs.map((pack) => (
          <button
            type="button"
            key={pack.id}
            className={`jeweler-pack ${pack.id === best ? "best" : ""}`}
            disabled={!pack.forSale}
            onClick={() => onPack(pack)}
          >
            {pack.id === best && <span className="trader-tag best">Best value</span>}
            <span
              className="jeweler-pack-art"
              // biome-ignore lint/security/noDangerouslySetInnerHtml: packArt() only uses the pack's id to pick one of its constant drawings, never to write it
              dangerouslySetInnerHTML={{ __html: packArt(pack.id) }}
            />
            <span className="jeweler-amount">
              <Diamond size={20} />
              {count(pack.diamonds)}
            </span>
            {pack.bonus > 0 && <span className="jeweler-bonus">+{pack.bonus}% more</span>}
            <span className="trader-price usd">{pack.forSale ? dollars(pack.cents) : "Waits for the chain"}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
