// The Build tab: the mines, the next one's price and gain, its payback, and
// the workshop's craft that makes a kind of mine mine more.
import { BP, Building, Craft, type ArtName, type MatchView, type SeatView } from "@kingofthemine/core";
import { gems, perSecond, percent, seconds } from "../../lib/names.ts";
import { closedBit, type ActionProps, type ActionRow, type Cant } from "./rows.ts";

interface Mine {
  building: Building;
  name: string;
  plural: string;
  art: ArtName;
  about: string;
}

const mines: Mine[] = [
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

/** The workshop's giant drill, in matches of 5 minutes and more. */
const deepDrill: Mine = {
  building: Building.DeepDrill,
  name: "Deep Drill",
  plural: "Deep Drills",
  art: "mine-shaft",
  about: "The workshop's giant drill, in matches of 5 minutes and more: the mine that still pays late in the match.",
};

/** The workshop's craft that makes each kind of mine mine 50 % more. */
const crafts: Partial<Record<Building, { craft: Craft; name: string }>> = {
  [Building.Prospector]: { craft: Craft.Lanterns, name: "Lanterns" },
  [Building.MineShaft]: { craft: Craft.Rails, name: "Rails" },
  [Building.CrystalForge]: { craft: Craft.Bellows, name: "Bellows" },
};

/** What the next milestone of a kind of mine does: doubles them all with the next one, or in a few more. */
function milestoneText(milestone: number, owned: number): string {
  if (milestone === owned + 1) return " · doubles them all!";
  if (milestone > 0) return ` · ${milestone - owned} more → ×2`;
  return "";
}

export function buildRows(props: ActionProps, cant: Cant): ActionRow[] {
  const { view, me } = props;
  const { client } = props.session;
  const offered = me.workshop ? [...mines, deepDrill] : mines;
  const payback = (building: Building) => (me.nextCost[building] ?? 0) / Math.max(1, me.buildingGain[building] ?? 0);
  const best = [...offered].sort((x, y) => payback(x.building) - payback(y.building))[0]?.building;
  return offered.map((mine) => {
    const cost = me.nextCost[mine.building] ?? 0;
    const craft = crafts[mine.building];
    const owned = me.buildings[mine.building] ?? 0;
    const upgrade = me.workshop && craft && owned > 0 ? (me.craftCost[craft.craft] ?? 0) : 0;
    const milestone = me.nextMilestone[mine.building] ?? 0;
    const gain = me.buildingGain[mine.building] ?? 0;
    return {
      key: `b${mine.building}`,
      art: mine.art,
      name: owned ? `${mine.name} (${owned})` : mine.name,
      badge: mine.building === best ? "Best" : undefined,
      best: mine.building === best,
      what: `+${gems(gain, 2)} / s · back in ${seconds(payback(mine.building))}${milestoneText(milestone, owned)}${craft && me.crafts[craft.craft] ? ` · ${craft.name} +${percent(view.craftMineBP - BP)}` : ""}`,
      help:
        `${mine.about} The next one mines ${perSecond(gain)} for you until the end, and pays itself back in ${seconds(payback(mine.building))}. ` +
        `Each one costs more than the last.${milestone > 0 ? ` At ${milestone} ${mine.plural}, they all mine twice as much.` : ""} ` +
        craftHelp(view, me, craft, upgrade, mine) +
        "Spent gems leave your score: buy what pays itself back well before the end.",
      buttons: [
        {
          label: `Buy · ${gems(cost)}`,
          why: closedBit(me, 1 << mine.building) ?? cant(cost),
          run: () => client.build(view.id, mine.building),
        },
        ...(upgrade && craft
          ? [
              {
                label: `Upgrade · ${gems(upgrade)}`,
                why: cant(upgrade),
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
  mine: Mine,
): string {
  if (!upgrade || !craft) return "";
  return `Upgrade, once: ${craft.name}, all your ${mine.plural} mine ${percent(view.craftMineBP - BP)} more, +${perSecond(me.craftGain[craft.craft] ?? 0)} now. `;
}
