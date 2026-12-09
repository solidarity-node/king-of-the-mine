import type { ReactNode } from "react";
import type { Look, ShopItem } from "@kingofthemine/core";
import { Diamond, Nugget } from "../ui/Rewards.tsx";
import { lookPriceTone } from "./shopText.ts";
import { count } from "../lib/names.ts";

/** What an item costs (in nuggets, with its price in diamonds beside when diamonds buy it too), or that it is yours. */
export function PriceTag({
  item,
  worn,
  nuggets,
  diamonds,
}: {
  item: ShopItem;
  worn: boolean;
  nuggets: number;
  diamonds: number;
}) {
  if (item.owned) return <span className="trader-price yours">{worn ? "Wearing" : "Yours"}</span>;
  if (item.nuggets !== undefined)
    return (
      <span className={`trader-price ${nuggets >= item.nuggets ? "nug" : "need"}`}>
        <Nugget size={14} />
        {item.fullNuggets !== undefined && <s>{count(item.fullNuggets)}</s>} {count(item.nuggets)}
        {item.diamonds !== undefined && (
          <span className="or-diamonds">
            <Diamond size={11} />
            {count(item.diamonds)}
          </span>
        )}
      </span>
    );
  if (!item.forSale)
    return (
      <span className="trader-price lock">{item.diamonds !== undefined ? "Waits for the chain" : "Not for sale"}</span>
    );
  const price = item.diamonds ?? 0;
  return (
    <span className={`trader-price ${diamonds >= price ? "prem" : "need-dia"}`}>
      <Diamond size={14} /> {count(price)}
    </span>
  );
}

/** What a frame or a title costs, or that it is yours, or worn, or only earned. */
export function LookPrice({ look, worn, nuggets }: { look: Look; worn: boolean; nuggets: number }) {
  let text: ReactNode = "🔒 Earn it";
  if (look.owned) text = worn ? "Wearing" : "Yours";
  else if (look.price > 0)
    text = (
      <>
        <Nugget size={14} /> {count(look.price)}
      </>
    );
  return <span className={`trader-price ${lookPriceTone(look, nuggets)}`}>{text}</span>;
}
