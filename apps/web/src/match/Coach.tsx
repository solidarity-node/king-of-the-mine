import { useState } from "react";
import {
  AttackKind,
  Building,
  Goal,
  intrusionsIn,
  OpenPickaxe,
  Upgrade,
  type MatchView,
  type SeatView,
} from "@kingofthemine/core";
import type { DockKey } from "./actions/sheets.ts";
import { gems } from "../lib/names.ts";
import { browserStorage } from "../lib/session.ts";
import { goalText, inSentence, secondGoal } from "../story/goals.ts";

// The guided first matches: a short tip at the
// right moment, each shown once on this device. It reads the match as the
// server sent it, and only says where to look; it knows no rule.

interface Tip {
  id: string;
  text: string;
}

const seenName = "kingofthemine.tips";

function seen(): string[] {
  try {
    return JSON.parse(browserStorage.get(seenName) ?? "[]") as string[];
  } catch {
    return [];
  }
}

/** The tip the match calls for now, among those not seen yet. */
function tipFor(view: MatchView, me: SeatView, t: number, done: string[]): Tip | null {
  const tips: Array<Tip & { when: boolean }> = [
    {
      id: "tap",
      when: view.status === "running" && t - view.startAt < 25,
      text: "Tap the big crystal to mine gems. The gems you hold at the end are your score.",
    },
    {
      id: "build",
      // Not in a story level that does not open the Prospector yet.
      when:
        view.status === "running" &&
        (!me.allowed || (me.allowed.open & (1 << Building.Prospector)) !== 0) &&
        (me.buildings[Building.Prospector] ?? 0) === 0 &&
        me.stock >= (me.nextCost[Building.Prospector] ?? Infinity),
      text: "You can afford a Prospector: open Build. It mines for you every second, until the end.",
    },
    {
      id: "defend",
      when: (view.incoming ?? []).some((a) => a.to === me.seat && a.arriveAt > t && a.kind !== AttackKind.Convoy),
      text: "An attack is coming! When it lands, tap the intruders in your mine to chase them out.",
    },
    {
      id: "troll",
      when: (view.trolls ?? []).some((x) => !x.over && x.hp > 0 && x.at <= t && t < x.until),
      text: "A troll blocks the tunnel: tap it! Its chest goes to those who hit it.",
    },
    {
      id: "attack",
      when: view.status === "running" && t - view.startAt > 70 && me.allowed?.attacks !== 0,
      text: "Rich enough? Open Attack: rats eat their mining, a raid steals their gems.",
    },
  ];
  return tips.find((x) => x.when && !done.includes(x.id)) ?? null;
}

export function Coach({ view, me, t }: { view: MatchView; me: SeatView; t: number }) {
  const [done, setDone] = useState(seen);
  const tip = tipFor(view, me, t, done);
  if (!tip) return null;
  const dismiss = () => {
    const next = [...done, tip.id];
    setDone(next);
    browserStorage.set(seenName, JSON.stringify(next));
  };
  return (
    <div className="coach" role="status">
      <span>{tip.text}</span>
      <button type="button" onClick={dismiss}>
        Got it
      </button>
    </div>
  );
}

/** A step of the story guide: what to do now, and the button of the dock it points to. */
export interface GuideStep {
  text: string;
  dock?: DockKey;
}

/**
 * The guide of a story level: instead of the tips of
 * the first matches, one line that always says what to do now, worked out
 * from the level's goal, what the level opens and the match as the server
 * sent it, so it fits any level the chain adds. Danger first (a troll, an
 * intruder, an attack on the way), then the next step towards the goal.
 */
export function storyGuide(view: MatchView, me: SeatView, t: number): GuideStep | null {
  const campaign = view.campaign;
  if (!campaign) return null;
  const second = secondGoal(campaign);
  const both = second ? ` and ${inSentence(goalText(second))}` : "";
  const noTap = me.allowed?.tap === false,
    noChase = me.allowed?.chase === false;
  if (view.status === "lobby" || view.status === "starting")
    return {
      text: `Your goal: ${inSentence(goalText(campaign))}${both}. ${noTap ? "No tapping here: build!" : "Get ready to tap!"}`,
    };
  if (view.status !== "running") return null;
  const opens = (bit: number) => !me.allowed || (me.allowed.open & bit) !== 0;
  const affords = (cost: number | undefined) => cost !== undefined && cost > 0 && me.stock >= cost;
  const prospectors = me.buildings[Building.Prospector] ?? 0;
  const nextProspector = me.nextCost[Building.Prospector];

  if ((view.trolls ?? []).some((troll) => !troll.over && troll.hp > 0 && troll.at <= t && t < troll.until))
    return { text: "A troll blocks the bridge: tap it! Its chest goes to those who hit it." };
  if (intrusionsIn(view, me.seat, t).length > 0) {
    if (!noChase) return { text: "Intruders in your mine: tap them to chase them out!" };
    if (opens(1 << Building.GuardPost) && affords(me.nextCost[Building.GuardPost]))
      return { text: "Intruders in your mine: only Guard posts chase here. Build one!", dock: "attack" };
    return { text: "Intruders in your mine: your Guard posts chase them, one a second each." };
  }
  if ((view.incoming ?? []).some((attack) => attack.to === me.seat && attack.arriveAt > t))
    return { text: "An attack is on its way: when it lands, tap the intruders." };

  // With two goals: the first until it is reached (a duel's win comes last), then the second.
  const firstDone =
    campaign.goal !== Goal.Win &&
    campaign.goal !== Goal.WinWithHero &&
    (campaign.goal === Goal.RaidLoss ? false : campaign.value >= campaign.target);
  const goal = second && (firstDone || campaign.goal === Goal.Win) ? { ...campaign, ...second } : campaign;
  const tapOr = (text: string) =>
    noTap
      ? text
          .replace("Tap the crystal to pay", "Your buildings mine for you: wait to pay")
          .replace("Tap and build", "Build")
      : text;
  switch (goal.goal) {
    case Goal.HandMined:
      // Tapping first: the rest once a quarter of the goal is mined by hand.
      if (goal.value < goal.target / 4)
        return {
          text: `Tap the big crystal: every tap mines gems. ${gems(goal.value)} of ${gems(goal.target)} by hand.`,
        };
      if (goal.value >= goal.target) return { text: "Goal reached! Keep mining: a bigger hoard brings more stars." };
      if (opens(1 << Building.Prospector) && prospectors === 0 && affords(nextProspector))
        return {
          text: "You can pay a Prospector: open Build. It mines for you while you tap, and brings more stars.",
          dock: "build",
        };
      if (opens(OpenPickaxe) && me.upgrades[Upgrade.Pickaxe] === 0 && affords(me.upgradeCost[Upgrade.Pickaxe]))
        return { text: "A better pickaxe mines more at every tap: open Click.", dock: "click" };
      return {
        text: `Tap the big crystal: every tap counts. ${gems(goal.value)} of ${gems(goal.target)} gems by hand.`,
      };
    case Goal.Prospectors:
      if (prospectors >= goal.target) return { text: "Goal reached! Keep mining: a bigger hoard brings more stars." };
      if (affords(nextProspector))
        return { text: `Open Build and buy a Prospector: ${prospectors} of ${goal.target}.`, dock: "build" };
      return { text: tapOr(`Tap the crystal to pay for your next Prospector: ${gems(nextProspector ?? 0)} gems.`) };
    case Goal.WinWithHero:
      if (goal.value === 0)
        return affords(me.hireCost)
          ? { text: "Open Heroes and hire one: this level is won with a hero.", dock: "heroes" }
          : { text: tapOr(`Tap and build: a hero costs ${gems(me.hireCost)} gems.`) };
      return { text: "Your hero is hired: now hold more gems than them at the end." };
    case Goal.Chase:
      if (noChase)
        return opens(1 << Building.GuardPost) && affords(me.nextCost[Building.GuardPost])
          ? { text: "Only Guard posts chase here: build them before the intruders come.", dock: "attack" }
          : { text: "Intruders will come: your Guard posts chase them for you." };
      return { text: "Intruders will come into your mine: tap each one to chase it out." };
    case Goal.RaidLoss:
      if (
        opens(1 << Building.Strongbox) &&
        (me.buildings[Building.Strongbox] ?? 0) === 0 &&
        affords(me.nextCost[Building.Strongbox])
      )
        return {
          text: "Thieves are coming: a Strongbox keeps part of your gems out of their reach. Open Attack.",
          dock: "attack",
        };
      return { text: "When thieves land, tap them before they reach the bridge." };
    case Goal.Trolls:
      return { text: "Trolls will block the bridge: tap them as soon as they come." };
    default:
      return opens(1 << Building.Prospector) && affords(nextProspector) && prospectors < 5
        ? { text: "Out-mine them: open Build, every building mines for you until the end.", dock: "build" }
        : {
            text: noTap
              ? "Hold more gems than them at the end: build, and spend only what pays back."
              : "Hold more gems than them at the end: tap, build, and spend only what pays back.",
          };
  }
}

/** The story guide, above the scores; it replaces the tips in a story level. */
export function StoryGuide({ step }: { step: GuideStep | null }) {
  if (!step) return null;
  return (
    <div className="coach guide" role="status">
      <span>{step.text}</span>
    </div>
  );
}
