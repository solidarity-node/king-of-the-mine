import { useState } from "react";
import { AttackKind, Boost, Building, Craft, Hero, OpenInstinct, OpenPickaxe, Upgrade, type ArtName, type IntrusionView, type MatchView, type SeatView } from "@clickerwars/core";
import { Art } from "./Art.tsx";
import { heroActionsReady, heroRows } from "./HeroTiles.tsx";
import { attackNames, gems, perSecond, percent, seconds, trapNames } from "./names.ts";
import { pathRows } from "./PathPick.tsx";
import type { Session } from "./session.ts";

// The actions of the match screen (option 1 of the mockups): what threatens
// you shows as red bars on top; everything else sits behind a dock of four
// buttons (build, heroes, attack, click) that opens a sheet of short rows.
// Every row and every alert has a "?" that unfolds what the action does, in
// plain words. Every number comes from the match as the server computed it;
// the rows only compare times and stocks.

export type Act = (fn: () => Promise<unknown>) => void;

export interface ActionProps {
  view: MatchView;
  me: SeatView;
  /** The opponent the attacks go to, when there is one to attack. */
  target: SeatView | null;
  t: number;
  /** My stock as displayed, including clicks not read back yet. */
  stock: number;
  act: Act;
  session: Session;
}

/** Why spending cost now is impossible, or null. */
export type Cant = (cost: number, readyAt?: number) => string | null;

export function makeCant({ view, me, t, stock }: ActionProps): Cant {
  return (cost, readyAt = 0) => {
    if (view.status !== "running") return view.status === "ended" ? "Match over" : "Wait for the start";
    if (t < readyAt) return `Ready in ${seconds(readyAt - t)}`;
    if (stock < cost) return `Need ${gems(cost - stock)}`;
    return null;
  };
}

/**
 * In a story level, what the level does not open says so instead of
 * its price, as the server refuses it: a building, an upgrade or the heroes
 * by their bit of `allowed.open`, an attack by its kind. Null outside the story.
 */
export const notInLevel = "Not in this level";
export function closedBit(me: SeatView, bit: number): string | null {
  return me.allowed && (me.allowed.open & bit) === 0 ? notInLevel : null;
}
export function closedAttack(me: SeatView, kind: AttackKind): string | null {
  return me.allowed && (me.allowed.attacks & (1 << kind)) === 0 ? notInLevel : null;
}

export interface ActionButton {
  label: string;
  /** Why the button cannot be used now; null when it can. */
  why: string | null;
  run?: () => Promise<unknown>;
  primary?: boolean;
}

export interface ActionRow {
  key: string;
  art: ArtName;
  name: string;
  badge?: string;
  what: string;
  /** What the action does, in plain words, unfolded by the row's "?". */
  help: string;
  best?: boolean;
  buttons: ActionButton[];
  /** A setting to pick before the action, shown under the row: a trap's. */
  setting?: RowSetting;
}

/** A setting of three or so options, each with two lines and their meters out of 5. */
export interface RowSetting {
  label: string;
  options: Array<{ name: string; lines: Array<{ text: string; meter: number; tone: "cut" | "taps" }> }>;
  chosen: number;
  pick: (i: number) => void;
}

export type SheetItem = ActionRow | { title: string };

interface Threat {
  key: string;
  tone: "threat" | "safe";
  art: ArtName;
  text: string;
  detail?: string;
  /** What the parade does, unfolded by the alert's "?". */
  help?: string;
  button?: ActionButton;
}

const pct = (bp: number) => `${Math.round(bp / 100)} %`;
const buildingNames: Record<number, string> = { [Building.Prospector]: "Prospector", [Building.MineShaft]: "Mine Shaft", [Building.CrystalForge]: "Crystal Forge" };

function nameOf(view: MatchView, i: number): string {
  const s = view.players?.[i];
  return s ? s.name || `Player #${s.playerId}` : "?";
}

/** The intruders in seat `seat`'s mine at t, and those over in the last seconds, for their result. */
export const intrusionsIn = (view: MatchView, seat: number, t: number) =>
  (view.intrusions ?? []).filter((x) => x.to === seat && x.overAt === 0 && t < x.until && x.health.some((h) => h > 0));

/** The intruder to tap first: the thief nearest the bridge, then the strongest trap, a rat, a rock. */
export function mostUrgent(view: MatchView, seat: number, t: number): { x: IntrusionView; i: number } | null {
  const order = (x: IntrusionView) => (x.kind === AttackKind.Raid ? 0 : x.kind === AttackKind.Trap || x.kind === AttackKind.Quake ? 1 : x.kind === AttackKind.Rats ? 2 : 3);
  const list = intrusionsIn(view, seat, t).sort(
    (a, b) => order(a) - order(b) || (a.kind === AttackKind.Trap ? (b.share[0] ?? 0) - (a.share[0] ?? 0) : a.until - b.until),
  );
  for (const x of list) {
    const i = x.health.findIndex((h) => h > 0);
    if (i >= 0) return { x, i };
  }
  return null;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What an attack's intruders did, once they are gone: for the defender, or for the attacker. */
function resultOf(view: MatchView, x: IntrusionView, mine: boolean): Threat {
  const n = x.health.length, chased = x.chasedAt.filter((c) => c > 0).length;
  const who = nameOf(view, mine ? x.from : x.to);
  if (x.kind === AttackKind.Trap) {
    const name = (trapNames[x.setting ?? 0] ?? "trap").toLowerCase();
    const text = mine
      ? chased ? `You cleared ${who}'s ${name}` : `${who}'s ${name} wore off`
      : chased ? `${who} cleared your ${name}` : `Your ${name} wore off`;
    // Green when it went well for the reader: cleared in their mine, or left to run in the other.
    const wentWell = mine ? chased > 0 : chased === 0;
    return { key: `r${x.id}`, tone: wentWell ? "safe" : "threat", art: "traps", text, detail: `It cost ${mine ? "you" : "them"} ${gems(x.taken)} gems; left alone, ${gems(x.potential)}` };
  }
  const art: ArtName = x.kind === AttackKind.Rats ? "rats" : x.kind === AttackKind.Raid ? "raid" : "cave-in";
  const words = x.kind === AttackKind.Rats ? ["rat", "rats"] : x.kind === AttackKind.Raid ? ["thief", "thieves"] : x.kind === AttackKind.Quake ? ["tremor", "tremors"] : ["rock", "rocks"];
  const took =
    x.kind === AttackKind.CaveIn || x.kind === AttackKind.Quake ? `It cost ${mine ? "you" : "them"} ${gems(x.taken)} gems` : `${mine ? "They took" : "You took"} ${gems(x.taken)} gems`;
  const text = mine
    ? chased === n ? `You chased all ${n} ${words[1]}` : chased === 0 ? `${who}'s ${words[1]} got through` : `You chased ${chased} of ${n} ${words[1]}`
    : `${who} chased ${chased} of your ${plural(n, words[0]!, words[1]!)}`;
  // Green when it went well for the reader: most intruders chased from their mine, or most of theirs left in the other mine.
  const wentWell = mine ? chased > n / 2 : chased <= n / 2;
  return { key: `r${x.id}`, tone: wentWell ? "safe" : "threat", art, text, detail: `${took}; left alone, ${gems(x.potential)}` };
}

function threatsOf(props: ActionProps): Threat[] {
  const { view, me, t } = props;
  const { client } = props.session;
  const running = view.status === "running";
  const threats: Threat[] = [];
  const sentinel = me.heroes[Hero.Sentinel];
  const breeder = me.heroes[Hero.FerretBreeder];

  // Intruders in my mine: tap them in the arena; the button taps the most urgent one.
  const inMine = intrusionsIn(view, me.seat, t);
  if (running && inMine.length > 0) {
    const alive = (k: AttackKind) => inMine.filter((x) => x.kind === k).reduce((n, x) => n + x.health.filter((h) => h > 0).length, 0);
    const rats = alive(AttackKind.Rats), thieves = alive(AttackKind.Raid), rocks = alive(AttackKind.CaveIn), traps = alive(AttackKind.Trap);
    const tremors = alive(AttackKind.Quake);
    const names = [
      thieves && plural(thieves, "thief", "thieves"),
      traps && plural(traps, "trap", "traps"),
      tremors && plural(tremors, "tremor", "tremors"),
      rats && plural(rats, "rat", "rats"),
      rocks && plural(rocks, "rock", "rocks"),
    ].filter(Boolean);
    const guards = me.buildings[Building.GuardPost] ?? 0;
    let eat = 0, onTheRun = 0;
    for (const x of inMine) {
      x.health.forEach((h, i) => {
        if (h <= 0) return;
        if (x.kind === AttackKind.Rats || x.kind === AttackKind.Trap || x.kind === AttackKind.Quake) eat += x.share[i] ?? 0;
        if (x.kind === AttackKind.Raid) onTheRun += x.share[i] ?? 0;
      });
      if (x.kind === AttackKind.CaveIn) eat += x.loss ?? 0;
    }
    const urgent = mostUrgent(view, me.seat, t);
    const taps = urgent ? Math.ceil((urgent.x.health[urgent.i] ?? 0) / Math.max(1, me.tapPower)) : 0;
    const huntable = rats + thieves + traps + tremors; // what a Hunt chases: all but the rocks
    threats.push({
      key: "intruders",
      tone: "threat",
      art: thieves ? "raid" : traps ? "traps" : (rocks || tremors) && !rats ? "cave-in" : "rats",
      text: `In your mine: ${names.join(", ")}`,
      detail: [
        eat && `−${perSecond(eat)}`,
        onTheRun && `${gems(onTheRun)} gems running to the bridge`,
        me.allowed?.chase === false ? (guards ? `your Guard post${guards > 1 ? "s chase" : " chases"} them` : "only Guard posts chase here") : guards ? `tap them, your Guard post${guards > 1 ? "s help" : " helps"}` : "tap them!",
      ]
        .filter(Boolean)
        .join(" · "),
      help:
        "Tap each intruder in your mine to chase it; its dots are the taps it still takes. A rat eats part of your mining and gives it to the attacker; a thief carries gems to the bridge, and drops them when you catch it; " +
        "a trap cuts your mining while it stays; tremors cut what your buildings mine; rocks stop a building until the last one is gone. Taps on intruders come from the same 6 taps a second as the crystal: chasing costs mining, so chase what is worth it. " +
        (guards ? `Your Guard post${guards > 1 ? "s tap" : " taps"} the most urgent one once a second${guards > 1 ? " each" : ""}, without taking your taps. ` : "") +
        (breeder && breeder.level > 0 ? "Your Ferret Breeder's Hunt chases every rat, thief, trap and tremor at once." : "The Chase button taps the most urgent one."),
      button:
        breeder && breeder.level > 0 && huntable > 0 && breeder.readyAt <= t
          ? { label: `Hunt · ${huntable}`, why: null, run: () => client.useHero(view.id, Hero.FerretBreeder) }
          : urgent
            ? { label: `Chase ×${Math.min(6, taps)}`, why: me.allowed?.chase === false ? notInLevel : null, run: () => client.chase(view.id, [{ attack: urgent.x.id, intruder: urgent.i, hits: Math.min(6, taps) }]) }
            : undefined,
    });
  }
  // What the last attacks did, for a few seconds.
  for (const x of view.intrusions ?? []) {
    if (x.overAt === 0 || t - x.overAt > 6) continue;
    if (x.to === me.seat) threats.push(resultOf(view, x, true));
    else if (x.from === me.seat) threats.push(resultOf(view, x, false));
  }

  // The tunnel troll: announced, then standing.
  for (const tr of view.trolls ?? []) {
    if (tr.over) continue;
    if (tr.at > t && tr.at - t <= 20) {
      threats.push({
        key: `troll${tr.at}`,
        tone: "safe",
        art: "troll",
        text: `A troll comes out in ${seconds(tr.at - t)}`,
        help: "A troll will block the tunnel for a while. Tap it to knock it out: its chest is shared by the hits. If it is still standing when it leaves, it robs whoever hit it least.",
      });
    } else if (tr.at <= t && t < tr.until && tr.hp > 0) {
      threats.push({
        key: `troll${tr.at}`,
        tone: "threat",
        art: "troll",
        text: `A troll blocks the tunnel: ${tr.hp}/${tr.maxHp}`,
        detail: `${seconds(tr.until - t)} left · chest ${gems(tr.chest)} · your hits ${tr.damage[me.seat] ?? 0}`,
        help: `Tap the troll (or this button) to hit it: taps on it do not mine. When it falls, its chest of ${gems(tr.chest)} gems is shared by the hits. If it is still standing when it leaves, it takes 15 % of the unprotected gems of whoever hit it least.`,
        button: { label: "Hit ×6", why: running ? null : "Match over", run: () => client.hitTroll(view.id, 6) },
      });
    }
  }
  for (const a of view.incoming ?? []) {
    if (a.to !== me.seat || a.arriveAt <= t) continue;
    const left = seconds(a.arriveAt - t);
    const from = nameOf(view, a.from);
    if (a.kind === AttackKind.Convoy) {
      threats.push({ key: `a${a.id}`, tone: "safe", art: "gem", text: `Convoy from ${from}: +${gems(a.gems ?? 0)} in ${left}` });
      continue;
    }
    if (a.kind === AttackKind.Intercept) {
      const sender = view.incoming?.find((c) => c.id === a.convoy);
      threats.push({
        key: `a${a.id}`,
        tone: "threat",
        art: "raid",
        text: `${from} goes for your convoy in ${left}`,
        detail: `They would steal half: ${gems(Math.floor((sender?.gems ?? 0) / 2))} gems`,
        help: `${from} sent an interception at the convoy coming to you: if it gets there first, it steals half of it.`,
      });
      continue;
    }
    const kind = attackNames[a.kind];
    // The Crystal Shield: what lands while it works bounces off.
    const shield = me.workshop ? me.boosts[Boost.CrystalShield] : undefined;
    if (shield && a.arriveAt < shield.until) {
      threats.push({ key: `a${a.id}`, tone: "safe", art: "hide", text: `${kind} in ${left}: it bounces off your Crystal Shield` });
      continue;
    }
    const shieldButton =
      shield && running && shield.readyAt <= t && shield.until <= t && a.arriveAt - t < shield.lasts
        ? { label: `Shield · ${gems(shield.cost)}`, why: props.stock < shield.cost ? `Need ${gems(shield.cost - props.stock)}` : null, run: () => client.boost(view.id, Boost.CrystalShield) }
        : undefined;
    if (a.kind === AttackKind.Quake) {
      const loss = view.players?.[a.from]?.quakeLoss[me.seat] ?? 0;
      const lasts = view.players?.[a.from]?.quakeLasts ?? 0;
      threats.push({
        key: `a${a.id}`,
        tone: "threat",
        art: "cave-in",
        text: `Quake from ${from} in ${left}`,
        detail: `−${perSecond(loss)} until you chase the tremors · get ready to tap`,
        help: `When it lands, four tremors shake your mine: together they cut ${perSecond(loss)}, half of what your buildings mine, for up to ${seconds(lasts)}. Tap each tremor to chase it: it stops cutting at once. The Crystal Shield makes it bounce off.`,
        ...(shieldButton ? { button: shieldButton } : {}),
      });
      continue;
    }
    if (shieldButton && (a.kind === AttackKind.Raid ? a.arriveAt >= me.raidShieldUntil : true)) {
      threats.push({
        key: `a${a.id}`,
        tone: "threat",
        art: "hide",
        text: `${kind} from ${from} in ${left}`,
        detail: "Your Crystal Shield can make it bounce off",
        help: `The Crystal Shield, from the quick bar: everything that lands on you in the next ${seconds(shield!.lasts)} bounces off. Then it recharges.`,
        button: shieldButton,
      });
      continue;
    }
    if (sentinel && sentinel.level > 0) {
      if (a.arriveAt < sentinel.until) {
        threats.push({ key: `a${a.id}`, tone: "safe", art: "hero-sentinel", text: `${kind} in ${left}: it bounces back to ${from}` });
        continue;
      }
      if (running && sentinel.readyAt <= t && a.arriveAt - t < sentinel.duration) {
        threats.push({
          key: `a${a.id}`,
          tone: "threat",
          art: "hero-sentinel",
          text: `${kind} from ${from} in ${left}`,
          detail: "Your Sentinel can send it back",
          help: `Return to Sender, your Sentinel's button: the next attack that lands on you in the next ${seconds(sentinel.duration)} hits the player who sent it instead, with all its strength. Free, then it recharges.`,
          button: { label: "Send back", why: null, run: () => client.useHero(view.id, Hero.Sentinel) },
        });
        continue;
      }
    }
    if (a.kind === AttackKind.Rats) {
      const loss = view.players?.[a.from]?.ratsLoss[me.seat] ?? 0;
      threats.push({
        key: `a${a.id}`,
        tone: "threat",
        art: "rats",
        text: `Rats from ${from} in ${left}`,
        detail: `−${perSecond(loss)} until you chase them · get ready to tap`,
        help: `When they land, six rats run into your mine. Together they eat ${perSecond(loss)} of your mining and bring it to ${from}, for up to ${seconds(view.ratsDuration)}. Tap each rat to chase it: a rat chased stops eating at once.`,
      });
      continue;
    }
    if (a.kind === AttackKind.Trap) {
      const k = view.trapSettings[a.setting ?? 0];
      const name = trapNames[a.setting ?? 0] ?? "Trap";
      threats.push({
        key: `a${a.id}`,
        tone: "threat",
        art: "traps",
        text: `${name} from ${from} in ${left}`,
        detail: k ? `−${percent(k.cutBP)} of your mining for ${seconds(k.lasts)} · get ready to tap` : "get ready to tap",
        help: `When it lands, the ${name.toLowerCase()} cuts ${k ? percent(k.cutBP) : "part"} of your mining while it stays, for up to ${k ? seconds(k.lasts) : "a while"}. Tap it to clear it: it stops cutting at once. Guard posts tap it for you.`,
      });
      continue;
    }
    if (a.kind === AttackKind.CaveIn) {
      const loss = view.players?.[a.from]?.caveInLoss[me.seat] ?? 0;
      threats.push(
        loss === 0
          ? { key: `a${a.id}`, tone: "safe", art: "cave-in", text: `Cave-in in ${left}: you have no mine for it to hit` }
          : {
              key: `a${a.id}`,
              tone: "threat",
              art: "cave-in",
              text: `Cave-in from ${from} in ${left}`,
              detail: `−${perSecond(loss)} until you clear the rocks · get ready to tap`,
              help: `When the rocks fall, your best building stops mining: −${perSecond(loss)}, for up to ${seconds(view.caveInDuration)}. Tap the rocks: the building runs again as soon as the last one is gone.`,
            },
      );
      continue;
    }
    const atRisk = view.players?.[a.from]?.raidLoot[me.seat] ?? 0;
    threats.push(
      a.arriveAt < me.raidShieldUntil
        ? { key: `a${a.id}`, tone: "safe", art: "strongbox", text: "The raid bounces off your raid shield" }
        : {
            key: `a${a.id}`,
            tone: "threat",
            art: "raid",
            text: `Raid from ${from} in ${left}`,
            detail: `≈ ${gems(atRisk)} gems at risk · catch the thieves before the bridge`,
            help: `When the raid lands, five thieves grab about ${gems(atRisk)} of your gems and run to the bridge: they need ${seconds(me.thievesRun)}. Tap each thief to catch it: it drops its sack in your mine. What reaches the bridge goes to ${from}. Strongboxes keep part of your gems out of their reach.`,
          },
    );
  }
  return threats;
}

function buildRows(props: ActionProps, cant: Cant): ActionRow[] {
  const { view, me } = props;
  const { client } = props.session;
  const mines: Array<{ building: Building; name: string; plural: string; art: ArtName; about: string }> = [
    { building: Building.Prospector, name: "Prospector", plural: "Prospectors", art: "prospector", about: "A small, cheap mine that pays back fast: the best start, and the best in short matches." },
    { building: Building.MineShaft, name: "Mine Shaft", plural: "Mine Shafts", art: "mine-shaft", about: "A bigger mine, for the middle of the match." },
    { building: Building.CrystalForge, name: "Crystal Forge", plural: "Crystal Forges", art: "crystal-forge", about: "A huge mine, but expensive: made for long matches." },
    ...(me.workshop
      ? [{ building: Building.DeepDrill, name: "Deep Drill", plural: "Deep Drills", art: "mine-shaft" as ArtName, about: "The workshop's giant drill, in matches of 5 minutes and more: the mine that still pays late in the match." }]
      : []),
  ];
  /** The workshop's craft that makes each kind of mine mine 50 % more. */
  const crafts: Partial<Record<Building, { craft: Craft; name: string }>> = {
    [Building.Prospector]: { craft: Craft.Lanterns, name: "Lanterns" },
    [Building.MineShaft]: { craft: Craft.Rails, name: "Rails" },
    [Building.CrystalForge]: { craft: Craft.Bellows, name: "Bellows" },
  };
  const payback = (b: Building) => (me.nextCost[b] ?? 0) / Math.max(1, me.buildingGain[b] ?? 0);
  const best = [...mines].sort((x, y) => payback(x.building) - payback(y.building))[0]?.building;
  const rows: ActionRow[] = mines.map((m) => {
    const cost = me.nextCost[m.building] ?? 0;
    const c = crafts[m.building];
    const upgrade = me.workshop && c && (me.buildings[m.building] ?? 0) > 0 ? (me.craftCost[c.craft] ?? 0) : 0;
    const owned = me.buildings[m.building] ?? 0;
    const milestone = me.nextMilestone[m.building] ?? 0;
    const boost = milestone === owned + 1 ? " · doubles them all!" : milestone > 0 ? ` · ${milestone - owned} more → ×2` : "";
    return {
      key: `b${m.building}`,
      art: m.art,
      name: owned ? `${m.name} (${owned})` : m.name,
      badge: m.building === best ? "Best" : undefined,
      best: m.building === best,
      what: `+${gems(me.buildingGain[m.building] ?? 0, 2)} / s · back in ${seconds(payback(m.building))}${boost}${c && me.crafts[c.craft] ? ` · ${c.name} +50 %` : ""}`,
      help:
        `${m.about} The next one mines ${perSecond(me.buildingGain[m.building] ?? 0)} for you until the end, and pays itself back in ${seconds(payback(m.building))}. ` +
        `Each one costs more than the last.${milestone > 0 ? ` At ${milestone} ${m.plural}, they all mine twice as much.` : ""} ` +
        (upgrade ? `Upgrade, once: ${c!.name}, all your ${m.plural} mine 50 % more, +${perSecond(me.craftGain[c!.craft] ?? 0)} now. ` : "") +
        "Spent gems leave your score: buy what pays itself back well before the end.",
      buttons: [
        { label: `Buy · ${gems(cost)}`, why: closedBit(me, 1 << m.building) ?? cant(cost), run: () => client.build(view.id, m.building) },
        ...(upgrade ? [{ label: `Upgrade · ${gems(upgrade)}`, why: cant(upgrade), run: () => client.craft(view.id, c!.craft) }] : []),
      ],
    };
  });
  return rows;
}

/** The defenses bought ahead, in the Attack tab next to the attacks: the Strongbox and the Guard post. Intruders are chased by tapping. */
function defendRows(props: ActionProps, cant: Cant): SheetItem[] {
  const { view, me } = props;
  const { client } = props.session;
  const box = me.nextCost[Building.Strongbox] ?? 0;
  const guards = me.buildings[Building.GuardPost] ?? 0;
  const guardCost = me.nextCost[Building.GuardPost] ?? 0;
  const full = guards >= view.maxGuardPosts;
  const reinforce = me.workshop && (me.buildings[Building.Strongbox] ?? 0) > 0 ? (me.craftCost[Craft.ReinforcedStrongboxes] ?? 0) : 0;
  return [
    { title: "Defend" },
    {
      key: "strongbox",
      art: "strongbox",
      name: "Strongbox",
      what: `Safe from raids: ${pct(me.protection)} → ${pct(me.protectionNext)}${me.crafts[Craft.ReinforcedStrongboxes] ? " · reinforced" : ""}`,
      help:
        `Keeps part of your gems out of the thieves' reach, for the whole match: ${pct(me.protection)} now, ${pct(me.protectionNext)} with one more. Each one adds less, up to a limit. It does nothing against rats or rocks: those you chase by tapping.` +
        (reinforce ? ` Reinforce, once: your Strongboxes protect 30 % more, up to 80 %: ${pct(me.protectionReinforced)} with the ones you have.` : ""),
      buttons: [
        { label: `Buy · ${gems(box)}`, why: closedBit(me, 1 << Building.Strongbox) ?? (me.protectionNext <= me.protection ? "Max" : cant(box)), run: () => client.build(view.id, Building.Strongbox) },
        ...(reinforce ? [{ label: `Reinforce · ${gems(reinforce)}`, why: cant(reinforce), run: () => client.craft(view.id, Craft.ReinforcedStrongboxes) }] : []),
      ],
    },
    {
      key: "guard",
      art: "hero-sentinel",
      name: guards ? `Guard post (${guards})` : "Guard post",
      what: full
        ? `Taps intruders for you: ${guards} a second · ${view.maxGuardPosts} at most`
        : `Taps intruders for you: ${guards} → ${guards + 1} a second · up to ${view.maxGuardPosts}`,
      help:
        "A Guard post taps the most urgent intruder in your mine for you, once a second: thieves first, then traps and tremors, rats and rocks. Its taps are not yours, so you keep mining while it works. " +
        `Alone it does not stop a big attack: it helps you clear it. ${view.maxGuardPosts} at most; each one costs more than the last, and the price grows with your mining.`,
      buttons: [{ label: full ? "Max" : `Buy · ${gems(guardCost)}`, why: closedBit(me, 1 << Building.GuardPost) ?? (full ? "Max" : cant(guardCost)), run: () => client.build(view.id, Building.GuardPost) }],
    },
  ];
}

/** The trap setting the player picked, kept for the next trap. */
export interface TrapChoice {
  chosen: number;
  pick: (i: number) => void;
}

function attackRows(props: ActionProps, cant: Cant, trap: TrapChoice): ActionRow[] {
  const { view, me, target, t } = props;
  const { client } = props.session;
  if (!target || target.team === me.team || target.surrendered) return [];
  const busy = me.inFlight >= 2 ? "2 on the way" : null;
  /** The button of an attack, with why it cannot leave now. */
  const launch = (kind: AttackKind.Rats | AttackKind.Raid | AttackKind.CaveIn, label: string, cost: number, arrive: number, blocked: string | null) => ({
    label: cost > 0 ? `${label} · ${gems(cost)}` : `${label} · free`,
    why: closedAttack(me, kind) ?? cant(cost, me.attackReadyAt[kind]) ?? busy ?? (arrive >= view.endAt ? "Too late" : blocked),
    run: () => client.attack(view.id, target.seat, kind),
  });
  const ratsCost = me.attackCost[AttackKind.Rats];
  const ratsArrive = t + me.attackTravel[AttackKind.Rats];
  const ratsLasts = Math.max(0, Math.min(view.ratsDuration, view.endAt - ratsArrive));
  const drain = me.ratsLoss[target.seat] ?? 0;
  const raidCost = me.attackCost[AttackKind.Raid];
  const raidArrive = t + me.attackTravel[AttackKind.Raid];
  const caveCost = me.attackCost[AttackKind.CaveIn];
  const caveArrive = t + me.attackTravel[AttackKind.CaveIn];
  const caveLasts = Math.max(0, Math.min(view.caveInDuration, view.endAt - caveArrive));
  const shut = me.caveInLoss[target.seat] ?? 0;
  const settings = view.trapSettings ?? [];
  const chosen = Math.min(trap.chosen, Math.max(0, settings.length - 1));
  const k = settings[chosen];
  const taps = me.trapTaps?.[target.seat] ?? [];
  const most = Math.max(1, ...taps);
  const trapArrive = t + me.trapTravel;
  const trapLasts = k ? Math.max(0, Math.min(k.lasts, view.endAt - trapArrive)) : 0;
  const trapCut = k ? Math.floor((target.rate * k.cutBP) / 10_000) : 0;
  const trapRow: ActionRow | null = k
    ? {
        key: "trap",
        art: "traps",
        name: "Set a trap",
        what: `${trapNames[chosen]}: ≈ −${perSecond(trapCut)} for them for ${seconds(trapLasts)} · lands in ${seconds(me.trapTravel)}`,
        help:
          `A trap lands in ${nameOf(view, target.seat)}'s mine in ${seconds(me.trapTravel)} and cuts their mining while it stays. It brings you nothing, but it costs less than rats. ` +
          `Pick its setting: ${settings.map((x, i) => `${trapNames[i]}, −${percent(x.cutBP)} for ${seconds(x.lasts)}${taps[i] ? ` and ${taps[i]} taps to clear` : ""}`).join("; ")}. ` +
          "Left alone, they all do about the same harm: a strong trap pays against a player who looks away, a long one against a player who leaves it. Their Guard posts tap it too.",
        buttons: [
          {
            label: `Set · ${gems(me.trapCost)}`,
            why: closedAttack(me, AttackKind.Trap) ?? cant(me.trapCost, me.trapReadyAt) ?? busy ?? (trapArrive >= view.endAt ? "Too late" : null),
            run: () => client.attack(view.id, target.seat, AttackKind.Trap, chosen),
          },
        ],
        setting: {
          label: "Trap setting",
          chosen,
          pick: trap.pick,
          options: settings.map((x, i) => ({
            name: trapNames[i] ?? `Trap ${i + 1}`,
            lines: [
              { text: `−${percent(x.cutBP)} · ${seconds(x.lasts)}`, meter: Math.max(1, Math.round(x.cutBP / 1000)), tone: "cut" as const },
              { text: taps[i] ? `${taps[i]} taps` : "taps", meter: taps[i] ? Math.max(1, Math.round((5 * taps[i]) / most)) : 0, tone: "taps" as const },
            ],
          })),
        },
      }
    : null;
  const caveIn: ActionRow = {
    key: "cavein",
    art: "cave-in",
    name: "Cave-in",
    what: shut
      ? `−${perSecond(shut)} for them for ${seconds(caveLasts)} · lands in ${seconds(me.attackTravel[AttackKind.CaveIn])}`
      : "They have no mine to hit: half your gems come back",
    help:
      `Rocks fall on ${nameOf(view, target.seat)}'s best building and land in ${seconds(me.attackTravel[AttackKind.CaveIn])}: it stops mining for ${seconds(view.caveInDuration)}, ${perSecond(shut)} less for them. ` +
      "It brings you nothing, but in a race for the biggest hoard, what they lose counts too. They clear the rocks by tapping, and every tap is one they do not mine. With no mine to hit, half your gems come back.",
    buttons: [launch(AttackKind.CaveIn, "Cave-in", caveCost, caveArrive, null)],
  };
  const interceptions: ActionRow[] = (view.incoming ?? [])
    .filter((c) => c.kind === AttackKind.Convoy && view.players?.[c.to]?.team !== me.team)
    .map((c) => {
      const arrive = t + me.interceptTravel;
      return {
        key: `intercept${c.id}`,
        art: "raid" as ArtName,
        name: `Intercept ${nameOf(view, c.from)}'s convoy`,
        what: `Steal half: ${gems(Math.floor((c.gems ?? 0) / 2))} gems · lands in ${seconds(me.interceptTravel)}, the convoy in ${seconds(c.arriveAt - t)}`,
        help: `${nameOf(view, c.from)} is sending ${gems(c.gems ?? 0)} gems to ${nameOf(view, c.to)}. An interception that gets there first steals half of them.`,
        buttons: [
          {
            label: `Intercept · ${gems(me.interceptCost)}`,
            why: closedAttack(me, AttackKind.Intercept) ?? cant(me.interceptCost, me.interceptReadyAt) ?? busy ?? (arrive >= c.arriveAt ? "Too late" : null),
            run: () => client.intercept(view.id, c.id),
          },
        ],
      };
    });
  return [
    ...interceptions,
    {
      key: "rats",
      art: "rats",
      name: "Send rats",
      what: `−${perSecond(drain)} for them, ≈ ${gems(drain * ratsLasts)} for you · lands in ${seconds(me.attackTravel[AttackKind.Rats])}`,
      help:
        `Six rats run to ${nameOf(view, target.seat)} and land in ${seconds(me.attackTravel[AttackKind.Rats])}. Then, for up to ${seconds(view.ratsDuration)}, they eat ${perSecond(drain)} of their mining and bring it to you. ` +
        "They see the rats coming and chase them by tapping: each rat chased stops eating, and every tap is one they do not mine. You can have 2 attacks on the way at once.",
      buttons: [launch(AttackKind.Rats, "Send", ratsCost, ratsArrive, null)],
    },
    {
      key: "raid",
      art: "raid",
      name: "Raid",
      what: `Steal ≈ ${gems(me.raidLoot[target.seat] ?? 0)} gems · ${me.wallwalk ? "Wallwalk armed" : `lands in ${seconds(me.attackTravel[AttackKind.Raid])}`}`,
      help:
        `Five thieves run to ${nameOf(view, target.seat)} and land in ${seconds(me.attackTravel[AttackKind.Raid])}. They grab part of the gems there, about ${gems(me.raidLoot[target.seat] ?? 0)} now, and run back over the bridge: what gets across is yours. ` +
        `${nameOf(view, target.seat)} catches thieves by tapping them, and their strongboxes keep part of their gems safe. Thieves must cross before the end. After a raid lands, they cannot be raided for ${seconds(view.raidShieldDuration)}.`,
      buttons: [
        launch(
          AttackKind.Raid,
          "Raid",
          raidCost,
          raidArrive,
          raidArrive < target.raidShieldUntil ? "Shield" : raidArrive + target.thievesRun >= view.endAt ? "Too late" : null,
        ),
      ],
    },
    ...(trapRow ? [trapRow] : []),
    caveIn,
    ...(me.workshop ? [quakeRow(props, cant, busy)] : []),
  ];
}

/** The workshop's attack: four tremors cut half of what the target's buildings mine while they stay. */
function quakeRow(props: ActionProps, cant: Cant, busy: string | null): ActionRow {
  const { view, me, target, t } = props;
  const { client } = props.session;
  const arrive = t + me.quakeTravel;
  const lasts = Math.max(0, Math.min(me.quakeLasts, view.endAt - arrive));
  const cut = target ? (me.quakeLoss[target.seat] ?? 0) : 0;
  return {
    key: "quake",
    art: "cave-in",
    name: "Quake",
    what: cut ? `−${perSecond(cut)} for them for ${seconds(lasts)} · lands in ${seconds(me.quakeTravel)}` : "Their buildings mine nothing yet",
    help:
      `The ground shakes under ${target ? nameOf(view, target.seat) : "them"}'s mine: four tremors land in ${seconds(me.quakeTravel)} and cut half of what their buildings mine, ${perSecond(cut)}, for up to ${seconds(me.quakeLasts)}. ` +
      "It brings you nothing, but what they lose counts in the race for the biggest hoard. They chase the tremors by tapping. In matches of 5 minutes and more.",
    buttons: [
      {
        label: `Quake · ${gems(me.quakeCost)}`,
        why: cant(me.quakeCost, me.quakeReadyAt) ?? busy ?? (arrive >= view.endAt ? "Too late" : cut === 0 ? "No mine" : null),
        run: () => (target ? client.attack(view.id, target.seat, AttackKind.Quake) : Promise.resolve([])),
      },
    ],
  };
}

/** In 2v2: sending gems to the teammate at once, for a fee. */
function teamRows(props: ActionProps, cant: Cant): SheetItem[] {
  const { view, me } = props;
  const { client } = props.session;
  const mate = (view.players ?? []).find((p) => p.team === me.team && p.seat !== me.seat);
  if (!mate) return [];
  const keep = (g: number) => Math.floor((g * (10_000 - view.sendFeeBP)) / 10_000);
  const part = (share: number) => Math.floor((props.stock * share) / 1000) * 1000; // whole gems
  const quarter = part(0.25), half = part(0.5);
  const name = nameOf(view, mate.seat);
  const button = (amount: number, label: string) => ({
    label: `${label} · ${gems(amount)}`,
    why: cant(amount, me.sendReadyAt) ?? (amount < 1000 ? "Too few" : null),
    run: () => client.send(view.id, mate.seat, amount),
  });
  const carry = (g: number) => Math.floor((g * (10_000 - view.convoyFeeBP)) / 10_000);
  const convoyButton = (amount: number, label: string) => ({
    label: `${label} · ${gems(amount)}`,
    why: cant(amount, me.sendReadyAt) ?? (amount < 1000 ? "Too few" : props.t + view.convoyTravel >= view.endAt ? "Too late" : null),
    run: () => client.send(view.id, mate.seat, amount, true),
  });
  return [
    { title: "Your teammate" },
    {
      key: "send",
      art: "gem",
      name: `Send gems to ${name}`,
      what: `They get ${gems(keep(quarter))} or ${gems(keep(half))} at once · ${pct(view.sendFeeBP)} is lost on the way`,
      help:
        `Gems you send reach ${name} at once, but ${pct(view.sendFeeBP)} of them are lost on the way. Your team's score is your two hoards added up, so sending scores nothing: ` +
        "it puts gems where they do the most. A Crystal Grower builds more with them, a Rock Golem keeps them safer from raids, and your teammate can pay for an attack. Then sending recharges.",
      buttons: [button(quarter, "¼"), button(half, "½")],
    },
    {
      key: "convoy",
      art: "gem",
      name: `Send a convoy to ${name}`,
      what: `They get ${gems(carry(half))} in ${seconds(view.convoyTravel)} · ${pct(view.convoyFeeBP)} lost · the other team can intercept it`,
      help:
        `A convoy loses only ${pct(view.convoyFeeBP)} on the way, but it takes ${seconds(view.convoyTravel)}, everyone sees it, and the other team can send an interception that steals half of it. ` +
        "It shares its recharge with the express send.",
      buttons: [convoyButton(half, "½")],
    },
    {
      key: "decoy",
      art: "gem",
      name: "Fake convoy",
      what: `Shows ${gems(carry(half))} on the way to ${name} · carries nothing · ${gems(me.decoyCost)}`,
      help:
        `A fake convoy looks like a real one to everyone: the other team sees ${gems(carry(half))} gems on their way to ${name}, but it carries nothing and your gems stay with you. ` +
        `It costs ${gems(me.decoyCost)}, less than the interception it baits: if they go for it, they pay for nothing. It recharges apart from the sends, so a real convoy can leave with it. ` +
        `${name} sees it as a real convoy too, until it arrives empty.`,
      buttons: [
        {
          label: `Fake ½ · ${gems(me.decoyCost)}`,
          why: cant(me.decoyCost, me.decoyReadyAt) ?? (half < 1000 ? "Too few" : props.t + view.convoyTravel >= view.endAt ? "Too late" : null),
          run: () => client.decoy(view.id, mate.seat, half),
        },
      ],
    },
  ];
}

function clickRows(props: ActionProps, cant: Cant): ActionRow[] {
  const { view, me } = props;
  const { client } = props.session;
  const pickaxe = me.upgradeCost[Upgrade.Pickaxe];
  const instinct = me.upgradeCost[Upgrade.Instinct];
  return [
    {
      key: "pickaxe",
      art: "gem",
      name: `Better pickaxe (${me.upgrades[Upgrade.Pickaxe]})`,
      what: `Per tap: ${gems(me.clickGain, 1)} → ${gems(me.clickGainAfter[Upgrade.Pickaxe], 1)} gems`,
      help: `Every tap on the crystal mines more: ${gems(me.clickGain, 1)} → ${gems(me.clickGainAfter[Upgrade.Pickaxe], 1)} gems per tap. Worth it if you tap a lot. Each level costs more than the last.`,
      buttons: [{ label: `Buy · ${gems(pickaxe)}`, why: closedBit(me, OpenPickaxe) ?? cant(pickaxe), run: () => client.upgrade(view.id, Upgrade.Pickaxe) }],
    },
    {
      key: "instinct",
      art: "sprite-swarm",
      name: `Miner's instinct (${me.upgrades[Upgrade.Instinct]})`,
      // It shares what the buildings mine: without buildings, it gives nothing yet, and says so.
      what:
        me.clickGainAfter[Upgrade.Instinct] > me.clickGain
          ? `Per tap: ${gems(me.clickGain, 1)} → ${gems(me.clickGainAfter[Upgrade.Instinct], 1)} gems · grows with your buildings`
          : "Nothing yet: it shares what your buildings mine. Build first",
      help: `Every tap also mines a share of what your buildings mine each second, so tapping stays worth it as your mine grows: ${gems(me.clickGain, 1)} → ${gems(me.clickGainAfter[Upgrade.Instinct], 1)} gems per tap now. Each level costs more than the last.`,
      buttons: [{ label: `Buy · ${gems(instinct)}`, why: closedBit(me, OpenInstinct) ?? cant(instinct), run: () => client.upgrade(view.id, Upgrade.Instinct) }],
    },
  ];
}

function shake(el: HTMLElement) {
  el.classList.remove("shake");
  void el.offsetWidth;
  el.classList.add("shake");
}

function Buttons({ buttons, act }: { buttons: ActionButton[]; act: Act }) {
  return (
    <span className="arow-buttons">
      {buttons.map((b) => (
        <button
          key={b.label}
          className={`buy ${b.why ? "off" : b.primary ? "primary" : ""}`}
          aria-disabled={b.why !== null}
          title={b.why ? `${b.label}: ${b.why}` : undefined}
          onClick={(e) => {
            if (!b.run) return;
            if (b.why) return shake(e.currentTarget);
            act(b.run);
          }}
        >
          {b.label}
          {b.why && <small className="buy-why">({b.why})</small>}
        </button>
      ))}
    </span>
  );
}

/** The "?" next to an action: unfolds what it does. */
function HelpButton({ name, open, onToggle }: { name: string; open: boolean; onToggle: () => void }) {
  return (
    <button className={`help-btn ${open ? "on" : ""}`} aria-expanded={open} aria-label={`What does ${name} do?`} onClick={onToggle}>
      ?
    </button>
  );
}

/** The attacks coming at me, as red bars that say what to do (green once I am safe). */
export function Threats(props: ActionProps) {
  const [help, setHelp] = useState<string | null>(null);
  const threats = threatsOf(props);
  if (threats.length === 0) return null;
  return (
    <section className="threats" aria-label="Under attack">
      {threats.map((x) => (
        <div key={x.key} className={`threat-bar ${x.tone}`}>
          <Art name={x.art} size={34} />
          <span className="threat-text">
            <b>
              {x.text}
              {x.help && <HelpButton name={x.button?.label ?? x.text} open={help === x.key} onToggle={() => setHelp(help === x.key ? null : x.key)} />}
            </b>
            {x.detail && <small>{x.detail}</small>}
          </span>
          {x.button && <Buttons buttons={[x.button]} act={props.act} />}
          {x.help && help === x.key && <p className="action-help">{x.help}</p>}
        </div>
      ))}
    </section>
  );
}

export type DockKey = "build" | "heroes" | "attack" | "click";
const dockItems: Array<{ key: DockKey; label: string; art: ArtName }> = [
  { key: "build", label: "Build", art: "prospector" },
  { key: "heroes", label: "Heroes", art: "hero-foreman" },
  { key: "attack", label: "Attack", art: "raid" },
  { key: "click", label: "Click", art: "gem" },
];

/** A section of a sheet: its title, when it has rows. */
const titled = (title: string, rows: SheetItem[]): SheetItem[] => (rows.length ? [{ title }, ...rows] : []);

const usable = (rows: SheetItem[]) =>
  rows.filter((r): r is ActionRow => "buttons" in r).reduce((n, r) => n + r.buttons.filter((b) => b.why === null && b.run).length, 0);

/** The four families of actions, with how many can be done now in each. */
function actionSheets(props: ActionProps, trap: TrapChoice) {
  const cant = makeCant(props);
  const sheets: Record<DockKey, SheetItem[]> = {
    build: [...pathRows(props, "Build"), ...buildRows(props, cant)],
    heroes: heroRows(props, cant),
    attack: [...titled("Attack", attackRows(props, cant, trap)), ...defendRows(props, cant), ...teamRows(props, cant)],
    click: [...pathRows(props, "Click"), ...clickRows(props, cant)],
  };
  const counts: Record<DockKey, number> = {
    build: usable(sheets.build),
    heroes: heroActionsReady(props, cant),
    attack: usable(sheets.attack),
    click: usable(sheets.click),
  };
  const hired = props.me.heroes.filter((h) => h.level > 0).length;
  const title = (key: DockKey) => {
    const label = dockItems.find((d) => d.key === key)!.label;
    return key === "heroes" ? `${label} ${hired}/${props.view.maxHeroes}` : label;
  };
  return { sheets, counts, title };
}

const noTarget = <p className="hint center">Nobody to attack right now.</p>;

const TRAP_KEY = "cw.trapSetting";
function loadTrapSetting(): number {
  try {
    const n = Number(localStorage.getItem(TRAP_KEY));
    return Number.isInteger(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

/** The options of a row's setting, as a row of buttons with their meters. */
function SettingPicker({ setting }: { setting: RowSetting }) {
  return (
    <div className="setting" role="radiogroup" aria-label={setting.label}>
      {setting.options.map((o, i) => (
        <button key={o.name} role="radio" aria-checked={i === setting.chosen} className={i === setting.chosen ? "on" : ""} onClick={() => setting.pick(i)}>
          <b>{o.name}</b>
          {o.lines.map((l) => (
            <small key={l.tone}>
              {l.text}
              {l.meter > 0 && (
                <span className={`meter ${l.tone}`} aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <i key={n} className={n <= l.meter ? "on" : ""} />
                  ))}
                </span>
              )}
            </small>
          ))}
        </button>
      ))}
    </div>
  );
}

const boostButtons: Array<{ boost: Boost; name: string; art: ArtName; what: (lasts: number) => string }> = [
  { boost: Boost.GemFever, name: "Gem Fever", art: "gem", what: (s) => `Your taps mine twice as much for ${s} s` },
  { boost: Boost.Overdrive, name: "Overdrive", art: "crystal-forge", what: (s) => `Your buildings mine twice as much for ${s} s` },
  { boost: Boost.CrystalShield, name: "Crystal Shield", art: "hide", what: (s) => `Attacks that land in the next ${s} s bounce off` },
];

/**
 * The workshop's boosts, one tap away above the dock in matches of 5
 * minutes and more: each shows its price, a ring while it recharges, and
 * glows while it works.
 */
function QuickBar({ view, me, t, stock, session, act }: ActionProps) {
  const running = view.status === "running";
  return (
    <div className="quick-bar" role="group" aria-label="Boosts">
      {boostButtons.map((b) => {
        const x = me.boosts[b.boost];
        if (!x) return null;
        const on = x.until > t;
        const left = x.readyAt > t ? x.readyAt - t : 0;
        // Overdrive does not add up with the Foreman's Overtime: one doubles the buildings at a time.
        const overtime = b.boost === Boost.Overdrive && (me.heroes[Hero.Foreman]?.until ?? 0) > t;
        const idle = b.boost === Boost.Overdrive && (me.boostGain[Boost.Overdrive] ?? 0) === 0;
        const why = !running ? "Not now" : on ? "Working" : left > 0 ? `Ready in ${seconds(left)}` : overtime ? "Overtime on" : idle ? "Build first" : stock < x.cost ? `Need ${gems(x.cost - stock)}` : null;
        return (
          <button
            key={b.boost}
            className={`quick ${on ? "on" : why ? "off" : "ready"}`}
            aria-disabled={why !== null}
            title={`${b.name}: ${b.what(x.lasts)}${why ? ` (${why})` : ""}`}
            aria-label={`${b.name}, ${gems(x.cost)} gems: ${b.what(x.lasts)}${why ? `. ${why}` : ""}`}
            onClick={() => {
              if (why) return;
              act(() => session.client.boost(view.id, b.boost));
            }}
          >
            <Art name={b.art} size={30} />
            {left > 0 && !on && <span className="quick-ring" style={{ ["--left" as string]: `${Math.round((100 * left) / Math.max(1, x.cooldown))}%` }} />}
            <small>
              {b.name}
              <br />
              {on ? `${seconds(x.until - t)}` : gems(x.cost)}
            </small>
          </button>
        );
      })}
    </div>
  );
}

/** The dock at the bottom of the screen, and the sheet it opens. */
/** The dock of the match; `glow` makes one button pulse, pointed at by the story guide. */
export function ActionDock({ glow, ...props }: ActionProps & { glow?: DockKey }) {
  const [open, setOpen] = useState<DockKey | null>(null);
  const [help, setHelp] = useState<string | null>(null);
  const [trapSetting, setTrapSetting] = useState(loadTrapSetting);
  const pickTrap = (i: number) => {
    setTrapSetting(i);
    try {
      localStorage.setItem(TRAP_KEY, String(i));
    } catch {
      // The setting is only kept for this match.
    }
  };
  const { sheets, counts, title } = actionSheets(props, { chosen: trapSetting, pick: pickTrap });

  return (
    <>
      {!open && props.me.workshop && <QuickBar {...props} />}
      {open && <div className="sheet-backdrop" onClick={() => setOpen(null)} />}
      <section className={`sheet ${open ? "open" : ""}`} aria-hidden={!open} aria-label={open ? title(open) : undefined}>
        {open && (
          <>
            <div className="sheet-head">
              <b>{title(open)}</b>
              <button className="btn small" onClick={() => setOpen(null)} aria-label="Close">
                ✕
              </button>
            </div>
            <div className="arows">
              {sheets[open].length === 0 && noTarget}
              {sheets[open].map((r, i) =>
                "title" in r ? (
                  <h4 key={`title-${i}`} className="arows-title">
                    {r.title}
                  </h4>
                ) : (
                  <div key={r.key} className={`arow ${r.best ? "best" : ""}`}>
                    <Art name={r.art} size={40} />
                    <span className="arow-text">
                      <b>
                        {r.name}
                        {r.badge && <small className="badge">{r.badge}</small>}
                        <HelpButton name={r.name} open={help === r.key} onToggle={() => setHelp(help === r.key ? null : r.key)} />
                      </b>
                      <small>{r.what}</small>
                    </span>
                    <Buttons buttons={r.buttons} act={props.act} />
                    {r.setting && <SettingPicker setting={r.setting} />}
                    {help === r.key && <p className="action-help">{r.help}</p>}
                  </div>
                ),
              )}
            </div>
          </>
        )}
      </section>
      <nav className="dock" aria-label="Actions">
        <div className="dock-inner">
          {dockItems.map((d) => (
            <button
              key={d.key}
              className={`${open === d.key ? "on" : ""} ${glow === d.key && open !== d.key ? "glow" : ""}`}
              aria-expanded={open === d.key}
              aria-label={`${title(d.key)}${counts[d.key] ? `, ${counts[d.key]} available` : ""}`}
              onClick={() => setOpen(open === d.key ? null : d.key)}
            >
              <Art name={d.art} size={30} />
              <span>{title(d.key)}</span>
              {counts[d.key] > 0 && <b className="ready">{counts[d.key]}</b>}
            </button>
          ))}
        </div>
      </nav>
    </>
  );
}
