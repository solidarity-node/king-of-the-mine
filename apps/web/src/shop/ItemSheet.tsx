import { useState } from "react";
import { premiumEmotes, type ShopItem, type ShopView } from "@kingofthemine/core";
import { minerOf, raceMiner } from "../arena/mascots.ts";
import { Avatar } from "../ui/Avatar.tsx";
import { Diamond, Nugget } from "../ui/Rewards.tsx";
import { RaceArt } from "../ui/RaceArt.tsx";
import { ItemArt } from "./ShopArt.tsx";
import { lastDay, ownedNote } from "./shopText.ts";
import { Stage } from "./Stage.tsx";
import { TapSample } from "./TapSample.tsx";
import { showsIn3D, triedOn } from "./tryOn.ts";
import { count } from "../lib/names.ts";

interface ItemHandlers {
  onBuy: (item: ShopItem) => void;
  onBuyDiamonds: (item: ShopItem) => void;
  /** Shows the Jeweler's counter. */
  onGetDiamonds: () => void;
  onWear: (item: ShopItem) => void;
  onWearSet: (set: ShopItem) => void;
}

/** An item opened from the shop: tried on, heard or seen, with what it costs and its buttons. */
export function ItemSheet({
  item,
  shop,
  nuggets,
  diamonds,
  busy,
  worn,
  onClose,
  ...handlers
}: {
  item: ShopItem;
  shop: ShopView;
  nuggets: number;
  diamonds: number;
  busy: boolean;
  worn: boolean;
  onClose: () => void;
} & ItemHandlers) {
  const [race, setRace] = useState(0);
  return (
    <div className="fit-veil" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div className="fit-sheet item-sheet" role="dialog" aria-label={item.name}>
        <div className="item-preview">
          <ItemPreview item={item} shop={shop} race={race} onRace={setRace} />
        </div>
        <div className="fit-what">
          <ItemArt item={item} size={64} />
          <div>
            <b>{item.name}</b>
            <small>{item.what}</small>
            {item.until !== undefined && (
              <small className="item-season">
                {item.forSale
                  ? `Winter: on sale until ${lastDay(item.until)}.`
                  : "Winter is over: kept by those who have it."}
              </small>
            )}
          </div>
        </div>
        <div className="fit-actions">
          <ItemActions
            item={item}
            shop={shop}
            nuggets={nuggets}
            diamonds={diamonds}
            busy={busy}
            worn={worn}
            {...handlers}
          />
          <button type="button" className="fit-price ghost" onClick={onClose}>
            Back to the stall
          </button>
        </div>
      </div>
    </div>
  );
}

/** The item tried on: on the island in 3D with a race to pick, as a tap to hear, on a card, in a victory, or drawn. */
function ItemPreview({
  item,
  shop,
  race,
  onRace,
}: {
  item: ShopItem;
  shop: ShopView;
  race: number;
  onRace: (race: number) => void;
}) {
  const { skins, decorations } = triedOn(shop, item);
  if (showsIn3D(item)) {
    const emote = item.kind === "emote" ? premiumEmotes.find((candidate) => candidate.id === item.id) : undefined;
    return (
      <>
        <Stage skins={skins} decorations={decorations} gesture={emote?.gesture ?? null} miner={minerOf(race)} />
        <div className="fit-races" role="radiogroup" aria-label="Race shown">
          {raceMiner.map((miner, raceOption) => (
            <button
              type="button"
              key={miner}
              role="radio"
              aria-checked={race === raceOption}
              className={race === raceOption ? "on" : ""}
              onClick={() => onRace(raceOption)}
            >
              <RaceArt race={raceOption} size={30} />
            </button>
          ))}
        </div>
        {emote?.text && <span className="fit-bubble">{emote.text}</span>}
      </>
    );
  }
  if (item.slot === "tap" || item.slot === "numbers")
    return (
      <TapSample
        tap={item.slot === "tap" ? item.variant : decorations.tap}
        numbers={item.slot === "numbers" ? item.variant : decorations.numbers}
        hear={item.slot === "tap"}
      />
    );
  if (item.slot === "card")
    return (
      <div className={`mcard-face mcard-front item-card bg-${item.variant}`}>
        <Avatar index={0} size={64} />
        <b>Your card</b>
      </div>
    );
  if (item.slot === "victory")
    return (
      <div className="item-victory">
        <span className="result-wiggle">
          <RaceArt race={race} size={110} />
        </span>
        <b>Victory!</b>
      </div>
    );
  return (
    <div className="item-flat">
      <ItemArt item={item} size={140} />
    </div>
  );
}

/** The item's buttons: wear it or the whole set, buy it with nuggets or diamonds, or get more diamonds. */
function ItemActions({
  item,
  shop,
  nuggets,
  diamonds,
  busy,
  worn,
  onBuy,
  onBuyDiamonds,
  onGetDiamonds,
  onWear,
  onWearSet,
}: {
  item: ShopItem;
  shop: ShopView;
  nuggets: number;
  diamonds: number;
  busy: boolean;
  worn: boolean;
} & ItemHandlers) {
  if (item.owned) {
    if (item.kind === "set")
      return (
        <button type="button" className="fit-price wear" disabled={busy} onClick={() => onWearSet(item)}>
          Wear the whole set
        </button>
      );
    if (item.kind === "skin" || (item.kind === "decor" && item.slot !== "victory"))
      return (
        <button
          type="button"
          className={`fit-price ${worn ? "wearing" : "wear"}`}
          disabled={busy}
          onClick={() => onWear(item)}
        >
          {worn ? "Wearing · take off" : "Wear"}
        </button>
      );
    return <span className="fit-price wearing">{ownedNote(item)}</span>;
  }
  const withNuggets = item.nuggets !== undefined && (
    <button
      type="button"
      className="fit-price nug"
      disabled={busy || !item.forSale || nuggets < item.nuggets}
      onClick={() => onBuy(item)}
    >
      <Nugget size={18} />
      {item.fullNuggets !== undefined && <s>{count(item.fullNuggets)}</s>}
      {count(item.nuggets)}
      {nuggets < item.nuggets && <small>{count(item.nuggets - nuggets)} more to go</small>}
    </button>
  );
  if (item.diamonds === undefined) return withNuggets || null;
  // Its price in diamonds counts once the chain answers; nuggets still buy an item that has both prices.
  if (!item.forSale || !shop.chain)
    return (
      withNuggets || (
        <span className="fit-price ghost">{shop.chain ? "Not for sale" : "Prices wait for the chain"}</span>
      )
    );
  const price = item.diamonds;
  const or = withNuggets ? "or " : "";
  if (diamonds >= price) {
    // A collection the player already has part of costs only what is missing.
    const partly =
      item.kind === "set" && (item.contents ?? []).some((id) => shop.items.find((x) => x.id === id)?.owned);
    return (
      <>
        {withNuggets}
        <button type="button" className="fit-price prem" disabled={busy} onClick={() => onBuyDiamonds(item)}>
          {or}
          {partly ? "Complete · " : ""}
          <Diamond size={18} />
          {count(price)}
        </button>
      </>
    );
  }
  if (withNuggets)
    return (
      <>
        {withNuggets}
        <button type="button" className="fit-price prem" onClick={onGetDiamonds}>
          or <Diamond size={18} />
          {count(price)}
          <small>Get diamonds at the Jeweler's</small>
        </button>
      </>
    );
  return (
    <>
      <span className="fit-price need-dia">
        <Diamond size={18} />
        {count(price)}
        <small>{count(price - diamonds)} more to go</small>
      </span>
      <button type="button" className="fit-price prem" onClick={onGetDiamonds}>
        Get diamonds at the Jeweler's
      </button>
    </>
  );
}
