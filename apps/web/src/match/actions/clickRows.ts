// The Click tab: the upgrades of the tap, the Pickaxe and the Instinct.
import { OpenInstinct, OpenPickaxe, Upgrade } from "@kingofthemine/core";
import { gems } from "../../lib/names.ts";
import { closedBit, type ActionProps, type ActionRow, type WhyNotSpend } from "./rows.ts";

export function clickRows(props: ActionProps, whyNotSpend: WhyNotSpend): ActionRow[] {
  const { view, me } = props;
  const { client } = props.session;
  const pickaxe = me.upgradeCost[Upgrade.Pickaxe];
  const instinct = me.upgradeCost[Upgrade.Instinct];
  const now = gems(me.clickGain, 1);
  const withPickaxe = gems(me.clickGainAfter[Upgrade.Pickaxe], 1);
  const withInstinct = gems(me.clickGainAfter[Upgrade.Instinct], 1);
  return [
    {
      key: "pickaxe",
      art: "gem",
      name: `Pickaxe (${me.upgrades[Upgrade.Pickaxe]})`,
      what: `Per tap: ${now} → ${withPickaxe} gems`,
      help: `Every tap on the crystal mines more: ${now} → ${withPickaxe} gems per tap. Worth it if you tap a lot. Each level costs more than the last.`,
      buttons: [
        {
          label: `Buy · ${gems(pickaxe)}`,
          why: closedBit(me, OpenPickaxe) ?? whyNotSpend(pickaxe),
          run: () => client.upgrade(view.id, Upgrade.Pickaxe),
        },
      ],
    },
    {
      key: "instinct",
      art: "sprite-swarm",
      name: `Instinct (${me.upgrades[Upgrade.Instinct]})`,
      // It shares what the buildings mine: without buildings, it gives nothing yet, and says so.
      what:
        me.clickGainAfter[Upgrade.Instinct] > me.clickGain
          ? `Per tap: ${now} → ${withInstinct} gems · grows with your buildings`
          : "Nothing yet: it shares what your buildings mine. Build first",
      help: `Every tap also mines a share of what your buildings mine each second, so tapping stays worth it as your mine grows: ${now} → ${withInstinct} gems per tap now. Each level costs more than the last.`,
      buttons: [
        {
          label: `Buy · ${gems(instinct)}`,
          why: closedBit(me, OpenInstinct) ?? whyNotSpend(instinct),
          run: () => client.upgrade(view.id, Upgrade.Instinct),
        },
      ],
    },
  ];
}
