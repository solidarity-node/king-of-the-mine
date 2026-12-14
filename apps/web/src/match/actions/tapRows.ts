// The Tap tab: the upgrades of the tap, the Pickaxe and the Instinct.
import { OpenInstinct, OpenPickaxe, Upgrade } from "@kingofthemine/core";
import { gems, perSecond, seconds } from "../../lib/names.ts";
import { closedBit, type ActionProps, type ActionRow, type WhyNotSpend } from "./rows.ts";

export function tapRows(props: ActionProps, whyNotSpend: WhyNotSpend): ActionRow[] {
  const { view, me } = props;
  const { client } = props.session;
  const pickaxe = me.upgradeCost[Upgrade.Pickaxe];
  const instinct = me.upgradeCost[Upgrade.Instinct];
  const now = gems(me.tapGain, 1);
  const withPickaxe = gems(me.tapGainAfter[Upgrade.Pickaxe], 1);
  const withInstinct = gems(me.tapGainAfter[Upgrade.Instinct], 1);
  const fullSpeed = view.maxTapsPerSecond;
  // What one more level mines a second when the player taps at full speed, and how soon it pays back that way: the Build rows' terms, for the Instinct.
  const tapping = (upgrade: Upgrade) => {
    const gain = (me.tapGainAfter[upgrade] - me.tapGain) * fullSpeed;
    return { gain, back: gain > 0 ? seconds(me.upgradeCost[upgrade] / gain) : "never" };
  };
  const withPick = tapping(Upgrade.Pickaxe);
  const withInst = tapping(Upgrade.Instinct);
  // The Pickaxe speaks per tap: what one more level adds to a tap, and how many taps pay it back.
  const pickPerTap = me.tapGainAfter[Upgrade.Pickaxe] - me.tapGain;
  const pickTaps = pickPerTap > 0 ? Math.ceil(pickaxe / pickPerTap) : 0;
  const pickBack = pickTaps > 0 ? `${pickTaps} tap${pickTaps === 1 ? "" : "s"}` : "never";
  return [
    {
      key: "pickaxe",
      art: "gem",
      name: `Pickaxe (${me.upgrades[Upgrade.Pickaxe]})`,
      what: `+${gems(pickPerTap, 2)} gems per tap · back in ${pickBack}`,
      help: `Every tap on the crystal mines more: ${now} → ${withPickaxe} gems per tap, so +${perSecond(withPick.gain)} if you tap at full speed (${fullSpeed} taps a second). Each level costs more than the last.`,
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
        withInst.gain > 0
          ? `+${perSecond(withInst.gain)} at full speed · back in ${withInst.back} · grows with your buildings`
          : "Nothing yet: it shares what your buildings mine. Build first",
      help: `Every tap also mines a share of what your buildings mine each second, so it pays more as your mine grows: ${now} → ${withInstinct} gems per tap now, +${perSecond(withInst.gain)} if you tap at full speed (${fullSpeed} taps a second). Each level costs more than the last.`,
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
