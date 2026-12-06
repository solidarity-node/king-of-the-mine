import type { ChallengesView, ShopItem, ShopView } from "@kingofthemine/core";
import { type Category, type Part, categories, itemsOf } from "./categories.ts";
import { LookArt } from "./LookArt.tsx";
import { LookPrice, PriceTag } from "./PriceTag.tsx";
import { ItemArt } from "./ShopArt.tsx";

/** A part of the shop: its categories as tabs, then the items or looks of the one picked. */
export function ShopGrid({
  shop,
  view,
  part,
  current,
  avatar,
  nuggets,
  diamonds,
  worn,
  onCategory,
  onItem,
  onLook,
}: {
  shop: ShopView;
  view: ChallengesView | null;
  part: Part;
  current: Category;
  avatar: number;
  nuggets: number;
  diamonds: number;
  worn: (item: ShopItem) => boolean;
  onCategory: (id: string) => void;
  onItem: (id: string) => void;
  onLook: (id: string) => void;
}) {
  const shown = itemsOf(current, shop.items);
  const shownLooks = current.looks ? (view?.looks ?? []).filter((look) => look.kind === current.looks) : [];
  return (
    <>
      <div className={`trader-cats ${part}`} role="tablist" aria-label="Categories">
        {categories[part].map((category) => (
          <button
            type="button"
            key={category.id}
            role="tab"
            aria-selected={category.id === current.id}
            className={category.id === current.id ? "on" : ""}
            onClick={(event) => {
              onCategory(category.id);
              event.currentTarget.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" });
            }}
          >
            {category.name}
          </button>
        ))}
      </div>
      <div className="trader-grid">
        {shown.map((item) => (
          <button
            type="button"
            key={item.id}
            className={`trader-item ${item.owned ? "owned" : ""}`}
            onClick={() => onItem(item.id)}
          >
            {item.fullNuggets !== undefined && !item.owned && (
              <span className="trader-tag deal">−{shop.trader.dealOff}% today</span>
            )}
            {item.fullNuggets === undefined && item.until !== undefined && item.forSale && (
              <span className="trader-tag season">Winter</span>
            )}
            <ItemArt item={item} size={68} />
            <b>{item.name}</b>
            <PriceTag item={item} worn={worn(item)} nuggets={nuggets} diamonds={diamonds} />
          </button>
        ))}
        {shownLooks.map((look) => (
          <button
            type="button"
            key={look.id}
            className={`trader-item ${look.owned ? "owned" : ""}`}
            onClick={() => onLook(look.id)}
          >
            <LookArt look={look} avatar={avatar} size={44} />
            <b>{look.name}</b>
            <LookPrice look={look} worn={view?.wearing[look.kind] === look.id} nuggets={nuggets} />
          </button>
        ))}
        {shown.length + shownLooks.length === 0 && <p className="hint">Nothing here yet.</p>}
      </div>
    </>
  );
}
