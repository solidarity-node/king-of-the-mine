// The defenses bought ahead, in the Attack tab next to the attacks: the
// Strongbox and the Guard post. Intruders are chased by tapping.
import { Building, Craft } from "@kingofthemine/core";
import { gems, guardTapText, howOftenText, wholePercent } from "../../lib/names.ts";
import { closedBit, type ActionProps, type WhyNotSpend, type SheetItem } from "./rows.ts";

export function defendRows(props: ActionProps, whyNotSpend: WhyNotSpend): SheetItem[] {
  const { view, me } = props;
  const { client } = props.session;
  const box = me.nextCost[Building.Strongbox] ?? 0;
  const guards = me.buildings[Building.GuardPost] ?? 0;
  const guardCost = me.nextCost[Building.GuardPost] ?? 0;
  const full = guards >= view.maxGuardPosts;
  /** The taps a second of `posts` Guard posts, one each every MatchView.guardTapEvery seconds. */
  const guardRate = (posts: number) => Number((posts / Math.max(0.1, view.guardTapEvery)).toFixed(1));
  const reinforce =
    me.workshop && (me.buildings[Building.Strongbox] ?? 0) > 0 ? (me.craftCost[Craft.ReinforcedStrongboxes] ?? 0) : 0;
  return [
    { title: "Defend" },
    {
      key: "strongbox",
      art: "strongbox",
      name: "Strongbox",
      what: `Safe from raids: ${wholePercent(me.protection)} → ${wholePercent(me.protectionNext)}${me.crafts[Craft.ReinforcedStrongboxes] ? " · reinforced" : ""}`,
      help:
        `Keeps part of your gems out of the thieves' reach, for the whole match: ${wholePercent(me.protection)} now, ${wholePercent(me.protectionNext)} with one more. Each one adds less, up to a limit. It does nothing against rats or rocks: those you chase by tapping.` +
        (reinforce
          ? ` Reinforce, once: your Strongboxes protect more, with a higher limit: ${wholePercent(me.protectionReinforced)} with the ones you have.`
          : ""),
      buttons: [
        {
          label: `Buy · ${gems(box)}`,
          why:
            closedBit(me, 1 << Building.Strongbox) ?? (me.protectionNext <= me.protection ? "Max" : whyNotSpend(box)),
          run: () => client.build(view.id, Building.Strongbox),
        },
        ...(reinforce
          ? [
              {
                label: `Reinforce · ${gems(reinforce)}`,
                why: whyNotSpend(reinforce),
                run: () => client.craft(view.id, Craft.ReinforcedStrongboxes),
              },
            ]
          : []),
      ],
    },
    {
      key: "guard",
      art: "hero-sentinel",
      name: guards ? `Guard post (${guards})` : "Guard post",
      what: full
        ? `Taps intruders for you: ${guardRate(guards)} a second · ${view.maxGuardPosts} at most`
        : `Taps intruders for you: ${guardRate(guards)} → ${guardRate(guards + 1)} a second · up to ${view.maxGuardPosts}`,
      help:
        `A Guard post taps the most urgent intruder in your mine for you, ${howOftenText(view.guardTapEvery)}: the one the Chase button aims at. Each of its taps counts ${guardTapText(view.guardTapBP)}. Its taps are not yours, so you keep mining while it works. ` +
        `Alone it does not stop a big attack: it helps you clear it. ${view.maxGuardPosts} at most; each one costs more than the last, and the price grows with your mining.`,
      buttons: [
        {
          label: full ? "Max" : `Buy · ${gems(guardCost)}`,
          why: closedBit(me, 1 << Building.GuardPost) ?? (full ? "Max" : whyNotSpend(guardCost)),
          run: () => client.build(view.id, Building.GuardPost),
        },
      ],
    },
  ];
}
