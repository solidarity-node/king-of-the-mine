import type { ShopItem, ShopView } from "@kingofthemine/core";
import { PriceTag } from "./PriceTag.tsx";
import { ItemArt, stallArt } from "./ShopArt.tsx";
import { countdown } from "./shopText.ts";

/** The Trader's stall at the top of the shop: the countdown to fresh stock, and today's four items, the deal first. */
export function TraderStall({
  shop,
  timeLeft,
  nuggets,
  diamonds,
  worn,
  onOpen,
}: {
  shop: ShopView;
  /** Seconds until the next stall. */
  timeLeft: number;
  nuggets: number;
  diamonds: number;
  worn: (item: ShopItem) => boolean;
  onOpen: (id: string) => void;
}) {
  return (
    <>
      <div className="trader-stall">
        <span
          // biome-ignore lint/security/noDangerouslySetInnerHtml: stallArt() builds its SVG from constants of ShopArt.tsx only, never from player or chain text
          dangerouslySetInnerHTML={{ __html: stallArt() }}
        />
        <p className="trader-say">
          Fresh stock in
          <br />
          <b>{countdown(timeLeft)}</b>
        </p>
      </div>
      <h2 className="mcard-sub shop-sub">
        Today's stall <small>new every day at midnight UTC</small>
      </h2>
      <div className="trader-picks">
        {shop.trader.picks.map((id) => {
          const item = shop.items.find((x) => x.id === id);
          if (!item) return null;
          const deal = id === shop.trader.deal && !item.owned;
          return (
            <button type="button" key={id} className={`trader-pick ${deal ? "deal" : ""}`} onClick={() => onOpen(id)}>
              {deal && <span className="trader-tag deal">−{shop.trader.dealOff}% today</span>}
              <ItemArt item={item} size={64} />
              <span className="trader-pick-name">
                <b>{item.name}</b>
                <PriceTag item={item} worn={worn(item)} nuggets={nuggets} diamonds={diamonds} />
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}
