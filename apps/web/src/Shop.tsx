import { useEffect, useRef, useState, type ReactNode } from "react";
import { noAdsItem, premiumEmotes, skinCategories, type ChallengesView, type Look, type ShopItem, type ShopView, type SkinCategory, type Skins } from "@clickerwars/core";
import type { CharacterKind } from "./arena/models.ts";
import type { Showcase } from "./arena/Showcase.ts";
import { Avatar } from "./Avatar.tsx";
import { useCaveColors } from "./CaveScene.tsx";
import { Nugget, NuggetChip, frameClass } from "./Looks.tsx";
import { RaceArt } from "./RaceArt.tsx";
import { ItemArt } from "./ShopArt.tsx";
import type { Session } from "./session.ts";
import { buyWithWallet } from "./wallet.ts";
import { configureAds } from "./ads.ts";

// The shop, as a fitting room (option B of
// public/mockups/shop.html): your island fills the top, in 3D, with what you
// wear; tap an item to try it on, mixed with the rest, before you buy or wear
// it. Gold dots cost nuggets, blue dots are premium, green dots are yours.
// Premium items are bought on chain: a wallet pays in test GNOT through
// Adena, any other player gets them from the demo payment page during the
// test. Frames and titles are the looks of the challenges.

type Cat = SkinCategory | "emotes" | "frames" | "titles";
const cats: Array<{ id: Cat; name: string }> = [
  { id: "crystal", name: "Crystal" },
  { id: "burst", name: "Tap burst" },
  { id: "island", name: "Island" },
  { id: "mascot", name: "Mascot" },
  { id: "pickaxe", name: "Pickaxe" },
  { id: "attacks", name: "Raiders" },
  { id: "buildings", name: "Buildings" },
  { id: "heroes", name: "Heroes" },
  { id: "emotes", name: "Emotes" },
  { id: "frames", name: "Frames" },
  { id: "titles", name: "Titles" },
];

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const gnot = (ugnot: number) => `${(ugnot / 1_000_000).toLocaleString("en-US", { maximumFractionDigits: 2 })} test GNOT`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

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
  onChange: (v: ChallengesView) => void;
  onBack: () => void;
}) {
  useCaveColors();
  useEffect(() => {
    window.scrollTo(0, 0); // a block: scrollTo returns a promise in some browsers, which an effect must not
  }, []);
  const [shop, setShop] = useState<ShopView | null>(null);
  const [cat, setCat] = useState<Cat>("crystal");
  const [trying, setTrying] = useState<string | null>(null);
  /** The race whose mascot the fitting room shows: skins fit every race. */
  const [race, setRace] = useState(0);
  const [paying, setPaying] = useState<ShopItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    session.server
      .shop()
      .then(setShop)
      .catch((e) => setError(message(e)));
  }, [session]);
  // A purchase of No ads stops the ad break at once.
  useEffect(() => {
    if (shop) configureAds({ noAds: shop.items.some((i) => i.id === noAdsItem && i.owned) });
  }, [shop]);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 2800);
    return () => clearTimeout(t);
  }, [note]);

  const item = (id: string | null | undefined) => (id ? shop?.items.find((i) => i.id === id) : undefined);
  const look = (id: string | null) => (id ? view?.looks.find((l) => l.id === id) : undefined);
  const isLooks = cat === "frames" || cat === "titles";

  // What the island wears, and what it would wear with the item tried on.
  const worn = Object.fromEntries(skinCategories.map((c) => [c, item(shop?.wearing[c])?.theme ?? "base"])) as Skins;
  const tried = isLooks ? undefined : item(trying);
  let skins = worn;
  if (tried?.kind === "skin" && tried.category) skins = { ...worn, [tried.category]: tried.theme ?? "base" };
  if (tried?.kind === "set" && tried.theme) skins = Object.fromEntries(skinCategories.map((c) => [c, tried.theme!])) as Skins;
  if (tried?.kind === "pack") skins = { ...worn, crystal: "founder" };
  const emote = tried?.kind === "emote" ? premiumEmotes.find((e) => e.id === tried.id) : undefined;

  const run = async (fn: () => Promise<ShopView>, done?: string) => {
    setBusy(true);
    setError(null);
    try {
      setShop(await fn());
      if (done) setNote(done);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  const runLooks = async (fn: () => Promise<ChallengesView>) => {
    setBusy(true);
    setError(null);
    try {
      onChange(await fn());
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const buyNuggets = (i: ShopItem) =>
    run(async () => {
      const v = await session.server.buyWithNuggets(i.id);
      onChange(await session.server.challenges());
      return v;
    }, `${i.name} is yours, for ${i.nuggets} nuggets.`);
  const wear = (i: ShopItem) => {
    if (!i.category) return;
    const on = shop?.wearing[i.category] === i.id;
    void run(() => session.server.wearSkin(i.category!, on ? "" : i.id));
  };
  const wearSet = (set: ShopItem) =>
    run(async () => {
      let v = shop!;
      for (const c of skinCategories) {
        const id = `${set.theme}-${c}`;
        if (item(id)?.owned) v = await session.server.wearSkin(c, id);
      }
      return v;
    }, `Wearing the whole ${set.name.replace(" collection", "")}.`);

  /** The buttons for the item tried on. */
  const actions = () => {
    if (isLooks) {
      const l = look(trying);
      if (!l) return <p className="fit-pick">Tap a {cat === "frames" ? "frame" : "title"} to try it.</p>;
      return <LookActions l={l} view={view!} busy={busy} onBuy={() => runLooks(() => session.server.buyLook(l.id))} onWear={(on) => runLooks(() => session.server.wearLook(on ? "" : l.id, l.kind))} />;
    }
    const founder = item("founder");
    if (!tried)
      return founder && !founder.owned && founder.forSale ? (
        <>
          <button className="fit-price prem" disabled={busy} onClick={() => setPaying(founder)}>
            Founder pack {dollars(founder.cents!)}
            <small>{gnot(founder.ugnot!)}</small>
          </button>
          <button className="fit-price ghost" onClick={() => document.getElementById("fit-sets")?.scrollIntoView({ behavior: "smooth", block: "start" })}>
            Collections ↓
          </button>
        </>
      ) : (
        <p className="fit-pick">Tap an item below to try it on.</p>
      );
    const back = (
      <button className="fit-price ghost" onClick={() => setTrying(null)}>
        Back to mine
      </button>
    );
    if (tried.kind === "set") {
      if (tried.owned)
        return (
          <>
            <button className="fit-price wear" disabled={busy} onClick={() => void wearSet(tried)}>
              Wear the whole set
            </button>
            {back}
          </>
        );
    }
    if (tried.owned) {
      if (tried.kind === "skin") {
        const on = !!tried.category && shop?.wearing[tried.category] === tried.id;
        return (
          <>
            <button className={`fit-price ${on ? "wearing" : "wear"}`} disabled={busy} onClick={() => wear(tried)}>
              {on ? "Wearing · take off" : "Wear"}
            </button>
            {back}
          </>
        );
      }
      return (
        <>
          <span className="fit-price wearing">Yours{tried.kind === "emote" ? ": say it in a match" : ""}</span>
          {back}
        </>
      );
    }
    if (tried.nuggets !== undefined)
      return (
        <>
          <button className="fit-price nug" disabled={busy || (shop?.nuggets ?? 0) < tried.nuggets} onClick={() => void buyNuggets(tried)}>
            <Nugget size={18} />
            {tried.nuggets.toLocaleString("en-US")}
            {(shop?.nuggets ?? 0) < tried.nuggets && <small>{(tried.nuggets - (shop?.nuggets ?? 0)).toLocaleString("en-US")} to go</small>}
          </button>
          {back}
        </>
      );
    if (!tried.forSale)
      return (
        <>
          <span className="fit-price ghost">{shop?.chain ? "Not for sale" : "Prices wait for the chain"}</span>
          {back}
        </>
      );
    return (
      <>
        <button className="fit-price prem" disabled={busy} onClick={() => setPaying(tried)}>
          {tried.kind === "set" && (tried.contents ?? []).some((id) => item(id)?.owned) ? "Complete · " : ""}
          {dollars(tried.cents!)}
          <small>{gnot(tried.ugnot!)}</small>
        </button>
        {back}
      </>
    );
  };

  const strip: Array<{ key: string; dot: string; art: ReactNode; name: string }> = isLooks
    ? (view?.looks ?? [])
        .filter((l) => l.kind === (cat === "frames" ? "frame" : "title"))
        .map((l) => ({
          key: l.id,
          dot: l.owned ? "own" : l.price > 0 ? "nug" : "lock",
          art:
            l.kind === "frame" ? (
              <span className={`shop-frame ${frameClass(l.id)}`}>
                <Avatar index={avatar} size={40} />
              </span>
            ) : (
              <span className="fit-title-art">{l.name}</span>
            ),
          name: l.kind === "frame" ? l.name.replace(" frame", "") : "Title",
        }))
    : (shop?.items ?? [])
        .filter((i) => (cat === "emotes" ? i.kind === "emote" : i.kind === "skin" && i.category === cat) && (i.forSale || i.owned || i.cents !== undefined))
        .filter((i) => i.id !== "founder-crystal" || i.owned)
        .map((i) => ({ key: i.id, dot: i.owned ? "own" : i.nuggets !== undefined ? "nug" : "prem", art: <ItemArt item={i} size={58} />, name: i.name }));

  const sets = (shop?.items ?? []).filter((i) => i.kind === "set");
  const founder = item("founder");
  const noAds = item(noAdsItem);
  const triedName = isLooks ? look(trying)?.name : tried?.name;

  return (
    <div className="mcard-screen shop-screen fit-screen">
      <header className="mcard-bar">
        <button className="mcard-back" onClick={onBack} aria-label="Back">
          ‹
        </button>
        <h1>Shop</h1>
        {shop && <NuggetChip nuggets={shop.nuggets} />}
      </header>
      {shop?.demo && (
        <p className="fit-test">
          <b>Test mode, no real money.</b> Test items don't carry over to mainnet; testers get the <b>Pioneer frame</b> there.
        </p>
      )}
      {error && <p className="error banner">{error}</p>}
      {!shop && !error && <p className="center">Opening the shop…</p>}
      {shop && (
        <>
          <div className="fit-stage">
            {isLooks ? (
              <div className="fit-looks">
                <span className={`shop-frame ${frameClass(cat === "frames" ? (trying ?? view?.wearing.frame ?? "") : (view?.wearing.frame ?? ""))}`}>
                  <Avatar index={avatar} size={96} />
                </span>
                <b>{cat === "titles" ? (look(trying)?.name ?? (look(view?.wearing.title ?? "")?.name || "No title")) : "Your frame"}</b>
              </div>
            ) : (
              <>
                <Stage skins={skins} gesture={emote?.gesture ?? null} miner={miners[race]!} />
                <div className="fit-races" role="radiogroup" aria-label="Race shown">
                  {miners.map((_, r) => (
                    <button key={r} role="radio" aria-checked={race === r} className={race === r ? "on" : ""} onClick={() => setRace(r)}>
                      <RaceArt race={r} size={30} />
                    </button>
                  ))}
                </div>
              </>
            )}
            {emote?.text && <span className="fit-bubble">{emote.text}</span>}
            <span className="fit-label">{triedName ? <>Trying on: <b>{triedName}</b></> : "What you wear now"}</span>
          </div>
          <div className="fit-actions">{actions()}</div>
          <div className="fit-cats" role="tablist" aria-label="Categories">
            {cats.map((c) => (
              <button
                key={c.id}
                role="tab"
                aria-selected={cat === c.id}
                className={cat === c.id ? "on" : ""}
                onClick={() => {
                  setCat(c.id);
                  setTrying(null);
                }}
              >
                {c.name}
              </button>
            ))}
          </div>
          <div className="fit-strip">
            {strip.length === 0 && <p className="hint">Nothing here yet.</p>}
            {strip.map((s) => (
              <button key={s.key} className={trying === s.key ? "on" : ""} aria-pressed={trying === s.key} onClick={() => setTrying(trying === s.key ? null : s.key)}>
                <i className={`dot ${s.dot}`} />
                {s.art}
                <small>{s.name}</small>
              </button>
            ))}
          </div>
          <h2 className="mcard-sub shop-sub" id="fit-sets">
            Collections
          </h2>
          <div className="fit-sets">
            {sets.map((s) => (
              <button key={s.id} className={trying === s.id && !isLooks ? "on" : ""} onClick={() => (setCat("crystal"), setTrying(s.id))}>
                <ItemArt item={s} size={44} />
                <span>
                  {s.name.replace(" collection", "")}
                  <small>{s.owned ? "Yours · tap to wear it all" : s.forSale ? `Set ${dollars(s.cents!)} · ${saving(s, shop)}` : "Prices wait for the chain"}</small>
                </span>
              </button>
            ))}
            {founder && (
              <button className={trying === "founder" ? "on" : ""} onClick={() => (setCat("crystal"), setTrying("founder"))}>
                <ItemArt item={founder} size={44} />
                <span>
                  Founder pack
                  <small>{founder.owned ? "Yours" : founder.forSale ? `${dollars(founder.cents!)} · Season 1 only` : "Prices wait for the chain"}</small>
                </span>
              </button>
            )}
            {noAds && (
              <button
                onClick={() => {
                  if (noAds.owned) setNote("No ads is yours: no ad between matches.");
                  else if (noAds.forSale) setPaying(noAds);
                  else setNote(shop.chain ? "No ads is not for sale right now." : "Prices wait for the chain.");
                }}
              >
                <ItemArt item={noAds} size={44} />
                <span>
                  No ads
                  <small>{noAds.owned ? "Yours · no ad between matches" : noAds.forSale ? `${dollars(noAds.cents!)} · forever, on all your devices` : "Prices wait for the chain"}</small>
                </span>
              </button>
            )}
          </div>
          <p className="shop-hint">
            Green: yours. Gold: nuggets, earned with challenges. Blue: premium, at a shown price. A skin changes how your mine looks, never how it plays. Your looks are
            recorded on Gno.land, in your name.
          </p>
        </>
      )}
      {paying && shop && (
        <PaySheet
          item={paying}
          shop={shop}
          wallet={session.account?.kind === "wallet"}
          onClose={() => setPaying(null)}
          onPay={async (how) => {
            const it = paying;
            setPaying(null);
            await run(async () => {
              if (how === "demo") return session.server.demoBuy(it.id);
              await buyWithWallet(shop.shopPath, it.id, it.ugnot!);
              // The chain takes a block or two to show the purchase.
              for (let i = 0; i < 6; i++) {
                const v = await session.server.refreshShop();
                if (v.items.find((x) => x.id === it.id)?.owned) return v;
                await sleep(2000);
              }
              return session.server.refreshShop();
            }, `${it.name} is yours${how === "demo" ? " (demo, free)" : ""}. Saved on chain ✓`);
            onChange(await session.server.challenges());
          }}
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

/** How much a collection saves on its items bought one by one. */
function saving(set: ShopItem, shop: ShopView): string {
  const retail = (set.contents ?? []).reduce((s, id) => s + (shop.items.find((i) => i.id === id)?.cents ?? 0), 0);
  const left = (set.contents ?? []).filter((id) => !shop.items.find((i) => i.id === id)?.owned).length;
  if (left < (set.contents?.length ?? 0)) return `${left} items left`;
  return retail > 0 ? `save ${Math.round((1 - (set.cents ?? 0) / retail) * 100)} %` : "";
}

/** The buttons of a frame or a title of the challenges. */
function LookActions({ l, view, busy, onBuy, onWear }: { l: Look; view: ChallengesView; busy: boolean; onBuy: () => void; onWear: (on: boolean) => void }) {
  const on = view.wearing[l.kind] === l.id;
  if (l.owned)
    return (
      <button className={`fit-price ${on ? "wearing" : "wear"}`} disabled={busy} onClick={() => onWear(on)}>
        {on ? "Wearing · take off" : "Wear"}
      </button>
    );
  if (l.price > 0)
    return (
      <button className="fit-price nug" disabled={busy || view.nuggets < l.price} onClick={onBuy}>
        <Nugget size={18} />
        {l.price.toLocaleString("en-US")}
        {view.nuggets < l.price && <small>{(l.price - view.nuggets).toLocaleString("en-US")} to go</small>}
      </button>
    );
  return <span className="fit-price ghost">🔒 Earn it: {l.from}</span>;
}

/** The mascot of each race in 3D (raceMiner in arena/models.ts, kept here so three.js loads only with the stage). */
const miners: CharacterKind[] = ["grower", "slime", "golem", "wisps"];

/** The island in 3D, loaded with three.js when the shop opens; the base drawing without 3D. */
function Stage({ skins, gesture, miner }: { skins: Skins; gesture: string | null; miner: CharacterKind }) {
  const host = useRef<HTMLDivElement>(null);
  const showcase = useRef<Showcase | null>(null);
  const latest = useRef({ skins, gesture, miner });
  latest.current = { skins, gesture, miner };
  const [flat, setFlat] = useState(false);
  useEffect(() => {
    let gone = false;
    void import("./arena/Showcase.ts").then(({ Showcase, canShow3D }) => {
      if (gone || !host.current) return;
      if (!canShow3D()) return setFlat(true);
      showcase.current = new Showcase(host.current);
      showcase.current.show(latest.current.skins, latest.current.miner, latest.current.gesture);
    });
    return () => {
      gone = true;
      showcase.current?.dispose();
      showcase.current = null;
    };
  }, []);
  const key = `${skinCategories.map((c) => skins[c]).join(",")}|${gesture ?? ""}|${miner}`;
  useEffect(() => {
    showcase.current?.show(latest.current.skins, latest.current.miner, latest.current.gesture);
  }, [key]);
  return (
    <div className="fit-3d" ref={host}>
      {flat && <p className="fit-flat">Skins show in 3D, and this device can't draw it: you will see the base look in matches.</p>}
    </div>
  );
}

/** Paying for a premium item: test GNOT with a wallet, or the demo card page. */
function PaySheet({ item, shop, wallet, onClose, onPay }: { item: ShopItem; shop: ShopView; wallet: boolean; onClose: () => void; onPay: (how: "wallet" | "demo") => void }) {
  return (
    <div className="fit-veil" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="fit-sheet" role="dialog" aria-label={`Buy ${item.name}`}>
        <div className="fit-what">
          <ItemArt item={item} size={72} />
          <div>
            <b>{item.name}</b>
            <small>{item.what}</small>
          </div>
        </div>
        <div className="fit-sum">
          <span>
            Price <b>{dollars(item.cents!)}</b>
          </span>
          <span>
            In test GNOT, at {(shop.rate / 1_000_000).toLocaleString("en-US")} per dollar <b>{gnot(item.ugnot!)}</b>
          </span>
        </div>
        {wallet ? (
          <button className="gold fit-adena" onClick={() => onPay("wallet")}>
            Pay {gnot(item.ugnot!)} with Adena
          </button>
        ) : (
          <button className="gold fit-card" disabled={!shop.demo} onClick={() => onPay("demo")}>
            Card · Demo: free during the test
          </button>
        )}
        {wallet && shop.demo && (
          <button className="ghost-link" onClick={() => onPay("demo")}>
            or take it from the demo page
          </button>
        )}
        <button className="ghost fit-cancel" onClick={onClose}>
          Not now
        </button>
        <p className="fit-note">
          {item.kind === "perk" ? `${item.name} is` : "Your looks are"} recorded on Gno.land, in your name, in the shop realm{wallet ? ", signed by your wallet" : "; the game server pays the transaction"}. Test items don't carry over to mainnet; testers get the
          Pioneer frame there.
        </p>
      </div>
    </div>
  );
}
