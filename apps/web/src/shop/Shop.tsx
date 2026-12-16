import { useEffect, useRef, useState } from "react";
import { skinCategories, type ChallengesView, type DiamondPack, type ShopItem } from "@kingofthemine/core";
import { useCaveColors } from "../ui/CaveScene.tsx";
import { DiamondChip, Nugget, NuggetChip } from "../ui/Rewards.tsx";
import type { Session } from "../lib/session.ts";
import { buyDiamondsWithWallet } from "../lib/wallet.ts";
import { categories, type Part } from "./categories.ts";
import { ItemSheet } from "./ItemSheet.tsx";
import { JewelerCounter } from "./JewelerCounter.tsx";
import { LookSheet } from "./LookSheet.tsx";
import { PackSheet } from "./PackSheet.tsx";
import { ShopGrid } from "./ShopGrid.tsx";
import { diamondsBought, isWorn, nuggetsBought } from "./shopText.ts";
import { TraderStall } from "./TraderStall.tsx";
import { useShop } from "./useShop.ts";
import { count } from "../lib/names.ts";

// The shop, as the Trader's stall: the Trader sells
// four nugget items a day, the same for everyone, one of them the deal of the
// day (its discount is the server's, TraderView.dealOff), and a new stall
// comes at midnight UTC. Below, everything is in stock, in two
// parts, each sorted by category: what nuggets buy (tap sounds and numbers,
// phrases, two Moss pieces, frames and titles), and everything diamonds buy
// (collections, skins, hats, island props, emotes, card backgrounds, and
// what nuggets buy too). Tapping an
// item opens it: the island in 3D tries it on, mixed with what you wear, or
// you hear a tap sound, see the numbers fly, before you buy or wear it.
// Premium items cost diamonds, sold in four packs at the Jeweler's counter,
// on top of the premium part: a wallet pays a pack in GNOT through Adena
// (test GNOT off the mainnet), any other player gets it from the demo
// payment page during the test. Diamonds and premium items are kept on chain; the server buys an item
// for the player with their diamonds.

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What is open in the sheet: an item of the shop, or a frame or title of the challenges. */
type Open = { item: string } | { look: string };

export function ShopScreen({
  session,
  view,
  avatar,
  onChange,
  onBack,
}: {
  session: Session;
  view: ChallengesView | null;
  /** The avatar shown in the frames. */
  avatar: number;
  onChange: (view: ChallengesView) => void;
  onBack: () => void;
}) {
  useCaveColors();
  useEffect(() => {
    window.scrollTo(0, 0); // a block: scrollTo returns a promise in some browsers, which an effect must not
  }, []);
  const { shop, busy, error, note, timeLeft, run, runLooks } = useShop(session, onChange);
  const [part, setPart] = useState<Part>("nuggets");
  const [picked, setPicked] = useState<Record<Part, string>>({ nuggets: "taps", premium: "packs" });
  const [open, setOpen] = useState<Open | null>(null);
  const [paying, setPaying] = useState<DiamondPack | null>(null);
  const counter = useRef<HTMLDivElement>(null);

  const itemOf = (id: string | null | undefined) => (id ? shop?.items.find((item) => item.id === id) : undefined);
  const lookOf = (id: string | null | undefined) => (id ? view?.looks.find((look) => look.id === id) : undefined);

  const buyNuggets = (item: ShopItem) =>
    run(
      async () => {
        const fresh = await session.server.buyWithNuggets(item.id);
        onChange(await session.server.challenges());
        return fresh;
      },
      nuggetsBought(item),
      true,
    );
  const buyDiamonds = (item: ShopItem) =>
    run(
      async () => {
        const fresh = await session.server.buyWithDiamonds(item.id);
        onChange(await session.server.challenges()); // the Founder pack gives a frame and a title
        return fresh;
      },
      diamondsBought(item),
      true,
    );
  /** Shows the Jeweler's counter, from the diamond chip or an item short of diamonds. */
  const showCounter = () => {
    setOpen(null);
    setPart("premium");
    setTimeout(() => counter.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 50);
  };
  /** Wears an item, or takes it off when it is worn. */
  const wear = (item: ShopItem) => {
    const where = item.slot ?? item.category;
    if (!where) return;
    void run(() => session.server.wearSkin(where, isWorn(shop, item) ? "" : item.id));
  };
  const wearSet = (set: ShopItem) =>
    run(
      async () => {
        let fresh = shop!;
        for (const category of skinCategories) {
          const id = `${set.theme}-${category}`;
          if (itemOf(id)?.owned) fresh = await session.server.wearSkin(category, id);
        }
        return fresh;
      },
      `Wearing the whole ${set.name.replace(" collection", "")}.`,
    );
  const worn = (item: ShopItem) => isWorn(shop, item);

  const nuggets = shop?.nuggets ?? view?.nuggets ?? 0;
  const diamonds = shop?.diamonds ?? 0;
  const current = categories[part].find((category) => category.id === picked[part]) ?? categories[part][0]!;
  const openItem = open && "item" in open ? itemOf(open.item) : undefined;
  const openLook = open && "look" in open ? lookOf(open.look) : undefined;

  /** Pays for a pack, then waits for the chain to show the diamonds. */
  const pay = async (pack: DiamondPack, how: "wallet" | "demo") => {
    if (!shop) return;
    setPaying(null);
    await run(
      async () => {
        if (how === "demo") return session.server.demoBuy(pack.id);
        await buyDiamondsWithWallet(shop.shopPath, pack.id, pack.ugnot);
        // The chain takes a block or two to show the purchase.
        for (let i = 0; i < 6; i++) {
          const fresh = await session.server.refreshShop();
          if (fresh.diamonds >= diamonds + pack.diamonds) return fresh;
          await sleep(2000);
        }
        return session.server.refreshShop();
      },
      `+${count(pack.diamonds)} diamonds${how === "demo" ? " (demo, free)" : ""}. Saved on chain ✓`,
      true,
    );
  };

  return (
    <div className="mcard-screen shop-screen trader-screen">
      <header className="mcard-bar">
        <button type="button" className="mcard-back" onClick={onBack} aria-label="Back">
          ‹
        </button>
        <h1>Shop</h1>
        <NuggetChip nuggets={nuggets} />
        {shop && <DiamondChip diamonds={diamonds} onClick={showCounter} />}
      </header>
      {shop?.demo && (
        <p className="fit-test">
          <b>Test mode, no real money.</b> Test items don't carry over to mainnet; testers get the <b>Pioneer frame</b>{" "}
          there.
        </p>
      )}
      {error && <p className="error banner">{error}</p>}
      {!shop && !error && <p className="center">Opening the shop…</p>}
      {shop && (
        <>
          <TraderStall
            shop={shop}
            timeLeft={timeLeft}
            nuggets={nuggets}
            diamonds={diamonds}
            worn={worn}
            onOpen={(id) => setOpen({ item: id })}
          />

          <div className="trader-parts" role="tablist" aria-label="What to pay with">
            {(["nuggets", "premium"] as const).map((kind) => (
              <button
                type="button"
                key={kind}
                role="tab"
                aria-selected={part === kind}
                className={`${kind} ${part === kind ? "on" : ""}`}
                onClick={() => setPart(kind)}
              >
                {kind === "nuggets" ? (
                  <>
                    <Nugget size={18} /> Nuggets
                  </>
                ) : (
                  <>
                    <span aria-hidden="true">◆</span> Premium
                  </>
                )}
              </button>
            ))}
          </div>
          {part === "premium" && <JewelerCounter shop={shop} counterRef={counter} onPack={setPaying} />}
          <ShopGrid
            shop={shop}
            view={view}
            part={part}
            current={current}
            avatar={avatar}
            nuggets={nuggets}
            diamonds={diamonds}
            worn={worn}
            onCategory={(id) => setPicked({ ...picked, [part]: id })}
            onItem={(id) => setOpen({ item: id })}
            onLook={(id) => setOpen({ look: id })}
          />
          <p className="shop-hint">
            Nuggets come from the challenges: each one done, and the chest once all three are. Premium items cost
            diamonds, sold in packs at the Jeweler's. An item changes how your mine looks, never how it plays. Your
            diamonds and premium items are recorded on Gno.land, in your name.
          </p>
        </>
      )}

      {shop && openItem && (
        <ItemSheet
          item={openItem}
          shop={shop}
          nuggets={nuggets}
          diamonds={diamonds}
          busy={busy}
          worn={worn(openItem)}
          onClose={() => setOpen(null)}
          onBuy={(item) => void buyNuggets(item)}
          onBuyDiamonds={(item) => void buyDiamonds(item)}
          onGetDiamonds={showCounter}
          onWear={wear}
          onWearSet={(set) => void wearSet(set)}
        />
      )}
      {view && openLook && (
        <LookSheet
          look={openLook}
          view={view}
          avatar={avatar}
          busy={busy}
          onClose={() => setOpen(null)}
          onBuy={(look) => void runLooks(() => session.server.buyLook(look.id), `${look.name} is yours.`, true)}
          onWear={(look, on) => void runLooks(() => session.server.wearLook(on ? "" : look.id, look.kind))}
        />
      )}
      {paying && shop && (
        <PackSheet
          pack={paying}
          shop={shop}
          wallet={session.account?.kind === "wallet"}
          onClose={() => setPaying(null)}
          onPay={(how) => void pay(paying, how)}
        />
      )}
      {note && (
        <div className="fit-toast" role="status">
          {note}
        </div>
      )}
    </div>
  );
}
