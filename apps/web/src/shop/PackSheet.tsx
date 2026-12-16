import type { DiamondPack, ShopView } from "@kingofthemine/core";
import { Diamond } from "../ui/Rewards.tsx";
import { config } from "../lib/config.ts";
import { packArt } from "./ShopArt.tsx";
import { dollars, gnot, gnotName } from "./shopText.ts";
import { count } from "../lib/names.ts";

/** Paying for a pack of diamonds: GNOT with a wallet (test GNOT off the mainnet), or the demo card page during the test. */
export function PackSheet({
  pack,
  shop,
  wallet,
  onClose,
  onPay,
}: {
  pack: DiamondPack;
  shop: ShopView;
  wallet: boolean;
  onClose: () => void;
  onPay: (how: "wallet" | "demo") => void;
}) {
  return (
    <div className="fit-veil" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div className="fit-sheet" role="dialog" aria-label={`Buy the ${pack.name} of diamonds`}>
        <div className="fit-what">
          <span
            className="jeweler-pack-art big"
            // biome-ignore lint/security/noDangerouslySetInnerHtml: packArt() only uses the pack's id to pick one of its constant drawings, never to write it
            dangerouslySetInnerHTML={{ __html: packArt(pack.id) }}
          />
          <div>
            <b className="jeweler-amount">
              <Diamond size={24} />
              {count(pack.diamonds)} diamonds
            </b>
            <small>
              {pack.name}
              {pack.bonus > 0 ? ` · ${pack.bonus}% more diamonds per dollar than the Pouch` : ""}
            </small>
          </div>
        </div>
        <div className="fit-sum">
          <span>
            Price <b>{dollars(pack.cents)}</b>
          </span>
          <span>
            In {gnotName(config.mainnet)}, at {(shop.rate / 1_000_000).toLocaleString("en-US")} per dollar{" "}
            <b>{gnot(pack.ugnot, config.mainnet)}</b>
          </span>
        </div>
        {wallet ? (
          <button type="button" className="gold fit-adena" onClick={() => onPay("wallet")}>
            Pay {gnot(pack.ugnot, config.mainnet)} with Adena
          </button>
        ) : (
          <button type="button" className="gold fit-card" disabled={!shop.demo} onClick={() => onPay("demo")}>
            {shop.demo || !config.mainnet
              ? "Card · Demo: free during the test"
              : "Card · Coming soon: pay with Adena for now"}
          </button>
        )}
        {wallet && shop.demo && (
          <button type="button" className="ghost-link" onClick={() => onPay("demo")}>
            or take them from the demo page
          </button>
        )}
        <button type="button" className="ghost fit-cancel" onClick={onClose}>
          Not now
        </button>
        <p className="fit-note">
          Your diamonds are recorded on Gno.land, in your name, in the shop realm
          {wallet ? ", signed by your wallet" : "; the game server pays the transaction"}. They can only be spent in the
          shop: they can't be sent, sold or turned back into GNOT.
          {!config.mainnet && " Test items don't carry over to mainnet; testers get the Pioneer frame there."}
        </p>
      </div>
    </div>
  );
}
