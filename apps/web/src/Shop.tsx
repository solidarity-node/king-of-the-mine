import { useEffect, useRef, useState } from "react";
import { decorSlots, noAdsItem, premiumEmotes, skinCategories, type ChallengesView, type Decorations, type DiamondPack, type Look, type ShopItem, type ShopView, type SkinCategory, type Skins } from "@clickerwars/core";
import type { CharacterKind } from "./arena/models.ts";
import type { Showcase } from "./arena/Showcase.ts";
import { Avatar } from "./Avatar.tsx";
import { useCaveColors } from "./CaveScene.tsx";
import { Diamond, DiamondChip, Nugget, NuggetChip, frameClass } from "./Looks.tsx";
import { RaceArt } from "./RaceArt.tsx";
import { ItemArt, itemArt, jewelerArt, packArt, stallArt } from "./ShopArt.tsx";
import type { Session } from "./session.ts";
import { play, soundOn, tapSound } from "./sound.ts";
import { buyDiamondsWithWallet } from "./wallet.ts";
import { configureAds } from "./ads.ts";

// The shop, as the Trader's stall (option B of
// public/mockups/shop-nuggets.html): the Trader sells four nugget items a
// day, the same for everyone, one of them at 30% off, and a new stall comes
// at midnight UTC. Below, everything is in stock, in two parts, each sorted
// by category: what nuggets buy (decorations, phrases, frames and titles,
// the Moss collection) and the premium looks. Tapping an item opens it: the
// island in 3D tries it on, mixed with what you wear, or you hear a tap
// sound, see the numbers fly, before you buy or wear it. Premium items cost
// diamonds (since 2 December), sold in four packs at the Jeweler's counter,
// on top of the premium part (option A of public/mockups/diamonds.html): a
// wallet pays a pack in test GNOT through Adena, any other player gets it
// from the demo payment page during the test. Diamonds and premium items are
// kept on chain; the server buys an item for the player with their diamonds.

type Part = "nuggets" | "premium";
interface Category {
  id: string;
  name: string;
  /** The shop's items of the category; frames and titles come from the challenges' looks instead. */
  test?: (i: ShopItem) => boolean;
  looks?: Look["kind"];
}

const skinNames: Record<SkinCategory, string> = {
  crystal: "Crystal",
  burst: "Tap burst",
  island: "Island",
  mascot: "Mascot",
  pickaxe: "Pickaxe",
  attacks: "Raiders",
  buildings: "Buildings",
  heroes: "Heroes",
};
const categories: Record<Part, Category[]> = {
  nuggets: [
    { id: "hats", name: "Hats", test: (i) => i.slot === "hat" },
    { id: "props", name: "Island props", test: (i) => i.slot === "front" || i.slot === "back" },
    { id: "taps", name: "Taps", test: (i) => i.slot === "tap" || i.slot === "numbers" },
    { id: "say", name: "Phrases & moves", test: (i) => (i.kind === "emote" && i.nuggets !== undefined) || i.slot === "victory" },
    { id: "cards", name: "Card backgrounds", test: (i) => i.slot === "card" },
    { id: "frames", name: "Frames", looks: "frame" },
    { id: "titles", name: "Titles", looks: "title" },
    { id: "moss", name: "Moss", test: (i) => i.kind === "skin" && i.nuggets !== undefined },
  ],
  premium: [
    { id: "packs", name: "Packs", test: (i) => i.kind === "pack" || i.kind === "perk" },
    { id: "sets", name: "Collections", test: (i) => i.kind === "set" },
    ...skinCategories.map((c): Category => ({ id: c, name: skinNames[c], test: (i) => i.kind === "skin" && i.category === c && i.diamonds !== undefined })),
    { id: "emotes", name: "Emotes", test: (i) => i.kind === "emote" && i.diamonds !== undefined },
  ],
};

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const gnot = (ugnot: number) => `${(ugnot / 1_000_000).toLocaleString("en-US", { maximumFractionDigits: 2 })} test GNOT`;
const fmt = (n: number) => n.toLocaleString("en-US");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A wait in hours, minutes and seconds. */
const clock = (s: number) => [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, "0")).join(":");
/** The day a season ends, in words: the day before `until`, which is a midnight UTC. */
const lastDay = (until: number) => new Date((until - 86_400) * 1000).toLocaleDateString("en-US", { day: "numeric", month: "long", timeZone: "UTC" });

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
  onChange: (v: ChallengesView) => void;
  onBack: () => void;
}) {
  useCaveColors();
  useEffect(() => {
    window.scrollTo(0, 0); // a block: scrollTo returns a promise in some browsers, which an effect must not
  }, []);
  const [shop, setShop] = useState<ShopView | null>(null);
  const [part, setPart] = useState<Part>("nuggets");
  const [cat, setCat] = useState<Record<Part, string>>({ nuggets: "hats", premium: "packs" });
  const [open, setOpen] = useState<Open | null>(null);
  const [paying, setPaying] = useState<DiamondPack | null>(null);
  const counter = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    session.server
      .shop()
      .then(setShop)
      .catch((e) => setError(message(e)));
  }, [session]);
  // The stall's countdown; at midnight UTC, a new stall.
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, []);
  const endsAt = shop?.trader.endsAt ?? 0;
  useEffect(() => {
    if (endsAt > 0 && now >= endsAt) void session.server.shop().then(setShop).catch(() => undefined);
  }, [now >= endsAt, endsAt, session]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const look = (id: string | null | undefined) => (id ? view?.looks.find((l) => l.id === id) : undefined);

  /** Runs a call to the server; `bought` plays the sound of a purchase when it succeeds. */
  const run = async (fn: () => Promise<ShopView>, done?: string, bought = false) => {
    setBusy(true);
    setError(null);
    try {
      setShop(await fn());
      if (done) setNote(done);
      if (bought) play("buy");
    } catch (e) {
      setError(message(e));
      play("nope");
    } finally {
      setBusy(false);
    }
  };
  const runLooks = async (fn: () => Promise<ChallengesView>, done?: string, bought = false) => {
    setBusy(true);
    setError(null);
    try {
      onChange(await fn());
      if (done) setNote(done);
      if (bought) play("buy");
    } catch (e) {
      setError(message(e));
      play("nope");
    } finally {
      setBusy(false);
    }
  };

  const buyNuggets = (i: ShopItem) =>
    run(async () => {
      const v = await session.server.buyWithNuggets(i.id);
      onChange(await session.server.challenges());
      return v;
    }, `${i.name} is yours, for ${fmt(i.nuggets!)} nuggets.${i.kind === "skin" || (i.slot && i.slot !== "victory") ? " Wearing it." : i.kind === "emote" ? " Say it in your next match." : ""}`, true);
  const buyDiamonds = (i: ShopItem) =>
    run(async () => {
      const v = await session.server.buyWithDiamonds(i.id);
      onChange(await session.server.challenges()); // the Founder pack gives a frame and a title
      return v;
    }, `${i.name} is yours, for ${fmt(i.diamonds!)} diamonds.${i.kind === "skin" ? " Wearing it." : i.kind === "emote" ? " Say it in your next match." : ""} Saved on chain ✓`, true);
  /** Shows the Jeweler's counter, from the diamond chip or an item short of diamonds. */
  const showCounter = () => {
    setOpen(null);
    setPart("premium");
    setTimeout(() => counter.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 50);
  };
  const wear = (i: ShopItem) => {
    const where = i.slot ?? i.category;
    if (!where) return;
    const on = i.slot ? shop?.decorations[i.slot] === i.id : shop?.wearing[i.category!] === i.id;
    void run(() => session.server.wearSkin(where, on ? "" : i.id));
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

  /** Whether an item is worn now. */
  const worn = (i: ShopItem) => (i.slot ? shop?.decorations[i.slot] === i.id : i.category ? shop?.wearing[i.category] === i.id : false);

  const nuggets = shop?.nuggets ?? view?.nuggets ?? 0;
  const diamonds = shop?.diamonds ?? 0;
  // The pack with the most diamonds per dollar says so; nothing claims what we cannot show.
  const best = shop?.packs.reduce<DiamondPack | null>((b, k) => (k.bonus > (b?.bonus ?? 0) ? k : b), null)?.id;
  const left = Math.max(0, endsAt - now);
  const current = categories[part].find((c) => c.id === cat[part]) ?? categories[part][0]!;
  const shown = current.test
    ? (shop?.items ?? []).filter((i) => current.test!(i) && (i.forSale || i.owned || i.diamonds !== undefined)).sort((a, b) => (a.nuggets ?? a.diamonds ?? 0) - (b.nuggets ?? b.diamonds ?? 0))
    : [];
  const shownLooks = current.looks ? (view?.looks ?? []).filter((l) => l.kind === current.looks) : [];

  return (
    <div className="mcard-screen shop-screen trader-screen">
      <header className="mcard-bar">
        <button className="mcard-back" onClick={onBack} aria-label="Back">
          ‹
        </button>
        <h1>Shop</h1>
        <NuggetChip nuggets={nuggets} />
        {shop && <DiamondChip diamonds={diamonds} onClick={showCounter} />}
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
          <div className="trader-stall">
            <span dangerouslySetInnerHTML={{ __html: stallArt() }} />
            <p className="trader-say">
              Fresh stock in
              <br />
              <b>{clock(left)}</b>
            </p>
          </div>
          <h2 className="mcard-sub shop-sub">
            Today's stall <small>new every day at midnight UTC</small>
          </h2>
          <div className="trader-picks">
            {shop.trader.picks.map((id) => {
              const i = item(id);
              if (!i) return null;
              const deal = id === shop.trader.deal && !i.owned;
              return (
                <button key={id} className={`trader-pick ${deal ? "deal" : ""}`} onClick={() => setOpen({ item: id })}>
                  {deal && <span className="trader-tag deal">−{shop.trader.dealOff}% today</span>}
                  <ItemArt item={i} size={64} />
                  <span className="trader-pick-name">
                    <b>{i.name}</b>
                    <PriceTag item={i} worn={worn(i)} nuggets={nuggets} diamonds={diamonds} />
                  </span>
                </button>
              );
            })}
          </div>

          <div className="trader-parts" role="tablist" aria-label="What to pay with">
            {(["nuggets", "premium"] as const).map((p) => (
              <button key={p} role="tab" aria-selected={part === p} className={`${p} ${part === p ? "on" : ""}`} onClick={() => setPart(p)}>
                {p === "nuggets" ? (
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
          {part === "premium" && (
            <div className="jeweler" ref={counter}>
              <div className="trader-stall jeweler-stall">
                <span dangerouslySetInnerHTML={{ __html: jewelerArt() }} />
                <p className="trader-say">
                  Diamonds, fresh from the deep.
                  <br />
                  <b>More for more!</b>
                </p>
              </div>
              <div className="jeweler-packs">
                {shop.packs.map((k) => (
                  <button key={k.id} className={`jeweler-pack ${k.id === best ? "best" : ""}`} disabled={!k.forSale} onClick={() => setPaying(k)}>
                    {k.id === best && <span className="trader-tag best">Best value</span>}
                    <span className="jeweler-pack-art" dangerouslySetInnerHTML={{ __html: packArt(k.id) }} />
                    <span className="jeweler-amount">
                      <Diamond size={20} />
                      {fmt(k.diamonds)}
                    </span>
                    {k.bonus > 0 && <span className="jeweler-bonus">+{k.bonus}% more</span>}
                    <span className="trader-price usd">{k.forSale ? dollars(k.cents) : "Waits for the chain"}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className={`trader-cats ${part}`} role="tablist" aria-label="Categories">
            {categories[part].map((c) => (
              <button key={c.id} role="tab" aria-selected={c.id === current.id} className={c.id === current.id ? "on" : ""} onClick={(e) => {
                  setCat({ ...cat, [part]: c.id });
                  e.currentTarget.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" });
                }}
              >
                {c.name}
              </button>
            ))}
          </div>
          <div className="trader-grid">
            {shown.map((i) => (
              <button key={i.id} className={`trader-item ${i.owned ? "owned" : ""}`} onClick={() => setOpen({ item: i.id })}>
                {i.fullNuggets !== undefined && !i.owned && <span className="trader-tag deal">−{shop.trader.dealOff}% today</span>}
                {i.fullNuggets === undefined && i.until !== undefined && i.forSale && <span className="trader-tag season">Winter</span>}
                <ItemArt item={i} size={68} />
                <b>{i.name}</b>
                <PriceTag item={i} worn={worn(i)} nuggets={nuggets} diamonds={diamonds} />
              </button>
            ))}
            {shownLooks.map((l) => (
              <button key={l.id} className={`trader-item ${l.owned ? "owned" : ""}`} onClick={() => setOpen({ look: l.id })}>
                <LookArt l={l} avatar={avatar} size={44} />
                <b>{l.name}</b>
                <span className={`trader-price ${l.owned ? "yours" : l.price > 0 ? (nuggets >= l.price ? "nug" : "need") : "lock"}`}>
                  {l.owned ? (
                    view?.wearing[l.kind] === l.id ? "Wearing" : "Yours"
                  ) : l.price > 0 ? (
                    <>
                      <Nugget size={14} /> {fmt(l.price)}
                    </>
                  ) : (
                    "🔒 Earn it"
                  )}
                </span>
              </button>
            ))}
            {shown.length + shownLooks.length === 0 && <p className="hint">Nothing here yet.</p>}
          </div>
          <p className="shop-hint">
            Nuggets come from the challenges: about 140 on a day with all three and the chest. Premium looks cost diamonds, sold in packs at the Jeweler's. A look changes how
            your mine looks, never how it plays. Your diamonds and premium looks are recorded on Gno.land, in your name.
          </p>
        </>
      )}

      {open && shop && "item" in open && item(open.item) && (
        <ItemSheet
          item={item(open.item)!}
          shop={shop}
          nuggets={nuggets}
          diamonds={diamonds}
          busy={busy}
          worn={worn(item(open.item)!)}
          onClose={() => setOpen(null)}
          onBuy={(i) => void buyNuggets(i)}
          onBuyDiamonds={(i) => void buyDiamonds(i)}
          onGetDiamonds={showCounter}
          onWear={wear}
          onWearSet={(s) => void wearSet(s)}
        />
      )}
      {open && view && "look" in open && look(open.look) && (
        <LookSheet
          l={look(open.look)!}
          view={view}
          avatar={avatar}
          busy={busy}
          onClose={() => setOpen(null)}
          onBuy={(l) => void runLooks(() => session.server.buyLook(l.id), `${l.name} is yours.`, true)}
          onWear={(l, on) => void runLooks(() => session.server.wearLook(on ? "" : l.id, l.kind))}
        />
      )}
      {paying && shop && (
        <PackSheet
          pack={paying}
          shop={shop}
          wallet={session.account?.kind === "wallet"}
          onClose={() => setPaying(null)}
          onPay={async (how) => {
            const k = paying;
            setPaying(null);
            await run(async () => {
              if (how === "demo") return session.server.demoBuy(k.id);
              await buyDiamondsWithWallet(shop.shopPath, k.id, k.ugnot);
              // The chain takes a block or two to show the purchase.
              for (let i = 0; i < 6; i++) {
                const v = await session.server.refreshShop();
                if (v.diamonds >= diamonds + k.diamonds) return v;
                await sleep(2000);
              }
              return session.server.refreshShop();
            }, `+${fmt(k.diamonds)} diamonds${how === "demo" ? " (demo, free)" : ""}. Saved on chain ✓`, true);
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

/** What an item costs, or that it is yours. */
function PriceTag({ item: i, worn, nuggets, diamonds }: { item: ShopItem; worn: boolean; nuggets: number; diamonds: number }) {
  if (i.owned) return <span className="trader-price yours">{worn ? "Wearing" : "Yours"}</span>;
  if (i.nuggets !== undefined)
    return (
      <span className={`trader-price ${nuggets >= i.nuggets ? "nug" : "need"}`}>
        <Nugget size={14} />
        {i.fullNuggets !== undefined && <s>{fmt(i.fullNuggets)}</s>} {fmt(i.nuggets)}
      </span>
    );
  if (!i.forSale) return <span className="trader-price lock">{i.diamonds !== undefined ? "Waits for the chain" : "Not for sale"}</span>;
  return (
    <span className={`trader-price ${diamonds >= i.diamonds! ? "prem" : "need-dia"}`}>
      <Diamond size={14} /> {fmt(i.diamonds!)}
    </span>
  );
}

/** A frame around the avatar, or a title. */
function LookArt({ l, avatar, size }: { l: Look; avatar: number; size: number }) {
  if (l.kind === "frame")
    return (
      <span className={`shop-frame ${frameClass(l.id)}`} style={{ width: size + 24, height: size + 24 }}>
        <Avatar index={avatar} size={size} />
      </span>
    );
  return <span className="fit-title-art">{l.name}</span>;
}

/** The mascot of each race in 3D (raceMiner in arena/models.ts, kept here so three.js loads only with the stage). */
const miners: CharacterKind[] = ["grower", "slime", "golem", "wisps"];

/** An item opened from the shop: tried on, heard or seen, with what it costs and its buttons. */
function ItemSheet({
  item: i,
  shop,
  nuggets,
  diamonds,
  busy,
  worn,
  onClose,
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
  onClose: () => void;
  onBuy: (i: ShopItem) => void;
  onBuyDiamonds: (i: ShopItem) => void;
  /** Shows the Jeweler's counter. */
  onGetDiamonds: () => void;
  onWear: (i: ShopItem) => void;
  onWearSet: (s: ShopItem) => void;
}) {
  const [race, setRace] = useState(0);
  const byId = (id: string) => shop.items.find((x) => x.id === id);
  const emote = i.kind === "emote" ? premiumEmotes.find((e) => e.id === i.id) : undefined;
  const in3D = i.kind === "skin" || i.kind === "set" || i.kind === "pack" || i.kind === "emote" || i.slot === "hat" || i.slot === "front" || i.slot === "back";

  // What the island wears, with the item tried on.
  let skins = Object.fromEntries(skinCategories.map((c) => [c, byId(shop.wearing[c])?.theme ?? "base"])) as Skins;
  if (i.kind === "skin" && i.category) skins = { ...skins, [i.category]: i.theme ?? "base" };
  if (i.kind === "set" && i.theme) skins = Object.fromEntries(skinCategories.map((c) => [c, i.theme!])) as Skins;
  if (i.kind === "pack") skins = { ...skins, crystal: "founder" };
  const decorations: Decorations = Object.fromEntries(decorSlots.flatMap((s) => (byId(shop.decorations[s])?.look ? [[s, byId(shop.decorations[s])!.look!]] : [])));
  if (i.slot && i.look) decorations[i.slot] = i.look;

  let buttons;
  if (i.owned) {
    if (i.kind === "set") buttons = <button className="fit-price wear" disabled={busy} onClick={() => onWearSet(i)}>Wear the whole set</button>;
    else if (i.kind === "skin" || (i.kind === "decor" && i.slot !== "victory"))
      buttons = (
        <button className={`fit-price ${worn ? "wearing" : "wear"}`} disabled={busy} onClick={() => onWear(i)}>
          {worn ? "Wearing · take off" : "Wear"}
        </button>
      );
    else buttons = <span className="fit-price wearing">{i.kind === "emote" ? "Yours: say it in a match" : i.slot === "victory" ? "Yours: win to see it" : "Yours"}</span>;
  } else if (i.nuggets !== undefined) {
    buttons = (
      <button className="fit-price nug" disabled={busy || !i.forSale || nuggets < i.nuggets} onClick={() => onBuy(i)}>
        <Nugget size={18} />
        {i.fullNuggets !== undefined && <s>{fmt(i.fullNuggets)}</s>}
        {fmt(i.nuggets)}
        {nuggets < i.nuggets && <small>{fmt(i.nuggets - nuggets)} more to go</small>}
      </button>
    );
  } else if (!i.forSale) buttons = <span className="fit-price ghost">{shop.chain ? "Not for sale" : "Prices wait for the chain"}</span>;
  else if (diamonds >= i.diamonds!)
    buttons = (
      <button className="fit-price prem" disabled={busy} onClick={() => onBuyDiamonds(i)}>
        {i.kind === "set" && (i.contents ?? []).some((id) => byId(id)?.owned) ? "Complete · " : ""}
        <Diamond size={18} />
        {fmt(i.diamonds!)}
      </button>
    );
  else
    buttons = (
      <>
        <span className="fit-price need-dia">
          <Diamond size={18} />
          {fmt(i.diamonds!)}
          <small>{fmt(i.diamonds! - diamonds)} more to go</small>
        </span>
        <button className="fit-price prem" onClick={onGetDiamonds}>
          Get diamonds at the Jeweler's
        </button>
      </>
    );

  return (
    <div className="fit-veil" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="fit-sheet item-sheet" role="dialog" aria-label={i.name}>
        <div className="item-preview">
          {in3D ? (
            <>
              <Stage skins={skins} decorations={decorations} gesture={emote?.gesture ?? null} miner={miners[race]!} />
              <div className="fit-races" role="radiogroup" aria-label="Race shown">
                {miners.map((_, r) => (
                  <button key={r} role="radio" aria-checked={race === r} className={race === r ? "on" : ""} onClick={() => setRace(r)}>
                    <RaceArt race={r} size={30} />
                  </button>
                ))}
              </div>
              {emote?.text && <span className="fit-bubble">{emote.text}</span>}
            </>
          ) : i.slot === "tap" || i.slot === "numbers" ? (
            <TapSample tap={i.slot === "tap" ? i.look! : decorations.tap} numbers={i.slot === "numbers" ? i.look! : decorations.numbers} hear={i.slot === "tap"} />
          ) : i.slot === "card" ? (
            <div className={`mcard-face mcard-front item-card bg-${i.look}`}>
              <Avatar index={0} size={64} />
              <b>Your card</b>
            </div>
          ) : i.slot === "victory" ? (
            <div className="item-victory">
              <span className="result-wiggle">
                <RaceArt race={race} size={110} />
              </span>
              <b>Victory!</b>
            </div>
          ) : (
            <div className="item-flat">
              <ItemArt item={i} size={140} />
            </div>
          )}
        </div>
        <div className="fit-what">
          <ItemArt item={i} size={64} />
          <div>
            <b>{i.name}</b>
            <small>{i.what}</small>
            {i.until !== undefined && (
              <small className="item-season">{i.forSale ? `Winter: on sale until ${lastDay(i.until)}.` : "Winter is over: kept by those who have it."}</small>
            )}
          </div>
        </div>
        <div className="fit-actions">
          {buttons}
          <button className="fit-price ghost" onClick={onClose}>
            Back to the stall
          </button>
        </div>
      </div>
    </div>
  );
}

/** A crystal to tap: plays a tap sound and floats the gain in a numbers style. */
function TapSample({ tap, numbers, hear }: { tap?: string; numbers?: string; hear: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const float = () => {
    const f = document.createElement("span");
    f.className = `arena-float ${numbers ? `num-${numbers}` : ""}`;
    f.textContent = "+1.0";
    f.style.left = `${42 + Math.random() * 16}%`;
    f.style.top = `${30 + Math.random() * 10}%`;
    host.current?.appendChild(f);
    setTimeout(() => f.remove(), 950);
  };
  // The numbers fly by themselves, so they show without a tap.
  useEffect(() => {
    const t = setInterval(float, 900);
    return () => clearInterval(t);
  }, [numbers]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="item-tap" ref={host}>
      <button
        className="item-tap-crystal"
        data-quiet
        aria-label="Tap the crystal"
        onClick={() => {
          play(tapSound(tap));
          float();
        }}
        dangerouslySetInnerHTML={{ __html: itemArt({ id: "base-crystal", kind: "skin", category: "crystal", theme: "base" }) }}
      />
      <small>{!hear ? "Only you see your numbers fly" : soundOn() ? "Tap the crystal to hear it. Only you hear it" : "The sound is off: turn it on in the menu to hear it"}</small>
    </div>
  );
}

/** A frame or a title of the challenges, opened from the shop. */
function LookSheet({
  l,
  view,
  avatar,
  busy,
  onClose,
  onBuy,
  onWear,
}: {
  l: Look;
  view: ChallengesView;
  avatar: number;
  busy: boolean;
  onClose: () => void;
  onBuy: (l: Look) => void;
  onWear: (l: Look, on: boolean) => void;
}) {
  const on = view.wearing[l.kind] === l.id;
  let button;
  if (l.owned)
    button = (
      <button className={`fit-price ${on ? "wearing" : "wear"}`} disabled={busy} onClick={() => onWear(l, on)}>
        {on ? "Wearing · take off" : "Wear"}
      </button>
    );
  else if (l.price > 0)
    button = (
      <button className="fit-price nug" disabled={busy || view.nuggets < l.price} onClick={() => onBuy(l)}>
        <Nugget size={18} />
        {fmt(l.price)}
        {view.nuggets < l.price && <small>{fmt(l.price - view.nuggets)} more to go</small>}
      </button>
    );
  else button = <span className="fit-price ghost">🔒 Earn it: {l.from}</span>;
  return (
    <div className="fit-veil" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="fit-sheet item-sheet" role="dialog" aria-label={l.name}>
        <div className="item-preview">
          <div className="fit-looks">
            {l.kind === "frame" ? <LookArt l={l} avatar={avatar} size={96} /> : <span className="fit-title-art big">{l.name}</span>}
            <b>{l.kind === "frame" ? "Around your avatar" : "Under your name"}</b>
          </div>
        </div>
        <div className="fit-actions">
          {button}
          <button className="fit-price ghost" onClick={onClose}>
            Back to the stall
          </button>
        </div>
      </div>
    </div>
  );
}

/** The island in 3D, loaded with three.js when an item opens; the base drawing without 3D. */
function Stage({ skins, decorations, gesture, miner }: { skins: Skins; decorations: Decorations; gesture: string | null; miner: CharacterKind }) {
  const host = useRef<HTMLDivElement>(null);
  const showcase = useRef<Showcase | null>(null);
  const latest = useRef({ skins, decorations, gesture, miner });
  latest.current = { skins, decorations, gesture, miner };
  const [flat, setFlat] = useState(false);
  useEffect(() => {
    let gone = false;
    void import("./arena/Showcase.ts").then(({ Showcase, canShow3D }) => {
      if (gone || !host.current) return;
      if (!canShow3D()) return setFlat(true);
      showcase.current = new Showcase(host.current);
      const l = latest.current;
      showcase.current.show(l.skins, l.miner, l.gesture, l.decorations);
    });
    return () => {
      gone = true;
      showcase.current?.dispose();
      showcase.current = null;
    };
  }, []);
  const key = `${skinCategories.map((c) => skins[c]).join(",")}|${decorSlots.map((s) => decorations[s] ?? "").join(",")}|${gesture ?? ""}|${miner}`;
  useEffect(() => {
    const l = latest.current;
    showcase.current?.show(l.skins, l.miner, l.gesture, l.decorations);
  }, [key]);
  return (
    <div className="fit-3d" ref={host}>
      {flat && <p className="fit-flat">Looks show in 3D, and this device can't draw it: you will see the base look in matches.</p>}
    </div>
  );
}

/** Paying for a pack of diamonds: test GNOT with a wallet, or the demo card page. */
function PackSheet({ pack: k, shop, wallet, onClose, onPay }: { pack: DiamondPack; shop: ShopView; wallet: boolean; onClose: () => void; onPay: (how: "wallet" | "demo") => void }) {
  return (
    <div className="fit-veil" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="fit-sheet" role="dialog" aria-label={`Buy the ${k.name} of diamonds`}>
        <div className="fit-what">
          <span className="jeweler-pack-art big" dangerouslySetInnerHTML={{ __html: packArt(k.id) }} />
          <div>
            <b className="jeweler-amount">
              <Diamond size={24} />
              {fmt(k.diamonds)} diamonds
            </b>
            <small>
              {k.name}
              {k.bonus > 0 ? ` · ${k.bonus}% more diamonds per dollar than the Pouch` : ""}
            </small>
          </div>
        </div>
        <div className="fit-sum">
          <span>
            Price <b>{dollars(k.cents)}</b>
          </span>
          <span>
            In test GNOT, at {(shop.rate / 1_000_000).toLocaleString("en-US")} per dollar <b>{gnot(k.ugnot)}</b>
          </span>
        </div>
        {wallet ? (
          <button className="gold fit-adena" onClick={() => onPay("wallet")}>
            Pay {gnot(k.ugnot)} with Adena
          </button>
        ) : (
          <button className="gold fit-card" disabled={!shop.demo} onClick={() => onPay("demo")}>
            Card · Demo: free during the test
          </button>
        )}
        {wallet && shop.demo && (
          <button className="ghost-link" onClick={() => onPay("demo")}>
            or take them from the demo page
          </button>
        )}
        <button className="ghost fit-cancel" onClick={onClose}>
          Not now
        </button>
        <p className="fit-note">
          Your diamonds are recorded on Gno.land, in your name, in the shop realm{wallet ? ", signed by your wallet" : "; the game server pays the transaction"}. They can only be spent in the
          shop: they can't be sent, sold or turned back into GNOT. Test items don't carry over to mainnet; testers get the Pioneer frame there.
        </p>
      </div>
    </div>
  );
}
