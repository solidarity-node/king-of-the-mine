// The Build tab: the mines, the next one's price and gain, its payback, and
// the workshop's craft that makes a kind of mine mine more.
import { BP, Building, Craft, type ArtName, type MatchView, type SeatView } from "@kingofthemine/core";
import { asMuchText, gems, perSecond, percent, seconds, timesText } from "../../lib/names.ts";
import { closedBit, type ActionProps, type ActionRow, type WhyNotSpend } from "./rows.ts";

/** A kind of mine the Build sheet sells: its building, names, picture and what it is for. */
interface MineKind {
  building: Building;
  name: string;
  plural: string;
  art: ArtName;
  about: string;
}

const mineKinds: MineKind[] = [
  {
    building: Building.Prospector,
    name: "Prospector",
    plural: "Prospectors",
    art: "prospector",
    about: "A small, cheap mine that pays back fast: the best start, and the best in short matches.",
  },
  {
    building: Building.MineShaft,
    name: "Mine Shaft",
    plural: "Mine Shafts",
    art: "mine-shaft",
    about: "A bigger mine, for the middle of the match.",
  },
  {
    building: Building.CrystalForge,
    name: "Crystal Forge",
    plural: "Crystal Forges",
    art: "crystal-forge",
    about: "A huge mine, but expensive: made for long matches.",
  },
];

/** The workshop's giant drill, in the matches that open the workshop (MatchView.workshopLengths). */
const deepDrill: MineKind = {
  building: Building.DeepDrill,
  name: "Deep Drill",
  plural: "Deep Drills",
  art: "mine-shaft",
  about: "The workshop's giant drill: the mine that still pays late in the match.",
};

/** The workshop's craft that makes each kind of mine mine more (MatchView.craftMineBP). */
const crafts: Partial<Record<Building, { craft: Craft; name: string }>> = {
  [Building.Prospector]: { craft: Craft.Lanterns, name: "Lanterns" },
  [Building.MineShaft]: { craft: Craft.Rails, name: "Rails" },
  [Building.CrystalForge]: { craft: Craft.Bellows, name: "Bellows" },
};

/** What the next milestone of a kind of mine does (MatchView.milestoneBP): "×2 for them all!" with the next one, or in a few more. */
function milestoneText(milestone: number, owned: number, bp: number): string {
  if (milestone === owned + 1) return ` · ${timesText(bp)} for them all!`;
  if (milestone > 0) return ` · ${milestone - owned} more → ${timesText(bp)}`;
  return "";
}

export function buildRows(props: ActionProps, whyNotSpend: WhyNotSpend): ActionRow[] {
  const { view, me } = props;
  const { client } = props.session;
  const offered = me.workshop ? [...mineKinds, deepDrill] : mineKinds;
  const payback = (building: Building) => (me.nextCost[building] ?? 0) / Math.max(1, me.buildingGain[building] ?? 0);
  const best = [...offered].sort((x, y) => payback(x.building) - payback(y.building))[0]?.building;
  return offered.map((kind) => {
    const cost = me.nextCost[kind.building] ?? 0;
    const craft = crafts[kind.building];
    const owned = me.buildings[kind.building] ?? 0;
    const upgrade = me.workshop && craft && owned > 0 ? (me.craftCost[craft.craft] ?? 0) : 0;
    const milestone = me.nextMilestone[kind.building] ?? 0;
    const gain = me.buildingGain[kind.building] ?? 0;
    return {
      key: `b${kind.building}`,
      art: kind.art,
      name: owned ? `${kind.name} (${owned})` : kind.name,
      badge: kind.building === best ? "Best" : undefined,
      best: kind.building === best,
      what: `+${gems(gain, 2)} / s · back in ${seconds(payback(kind.building))}${milestoneText(milestone, owned, view.milestoneBP)}${craft && me.crafts[craft.craft] ? ` · ${craft.name} +${percent(view.craftMineBP - BP)}` : ""}`,
      help:
        `${kind.about} The next one mines ${perSecond(gain)} for you until the end, and pays itself back in ${seconds(payback(kind.building))}. ` +
        `Each one costs more than the last.${milestone > 0 ? ` At ${milestone} ${kind.plural}, they all mine ${asMuchText(view.milestoneBP)}.` : ""} ` +
        craftHelp(view, me, craft, upgrade, kind) +
        "Spent gems leave your score: buy what pays itself back well before the end.",
      buttons: [
        {
          label: `Buy · ${gems(cost)}`,
          why: closedBit(me, 1 << kind.building) ?? whyNotSpend(cost),
          run: () => client.build(view.id, kind.building),
        },
        ...(upgrade && craft
          ? [
              {
                label: `Upgrade · ${gems(upgrade)}`,
                why: whyNotSpend(upgrade),
                run: () => client.craft(view.id, craft.craft),
              },
            ]
          : []),
      ],
    };
  });
}

/** The craft's line in a mine's help, when it can be bought. */
function craftHelp(
  view: MatchView,
  me: SeatView,
  craft: { craft: Craft; name: string } | undefined,
  upgrade: number,
  kind: MineKind,
): string {
  if (!upgrade || !craft) return "";
  return `Upgrade, once: ${craft.name}, all your ${kind.plural} mine ${percent(view.craftMineBP - BP)} more, +${perSecond(me.craftGain[craft.craft] ?? 0)} now. `;
}
