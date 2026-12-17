// What threatens the player, as the red bars over the dock (green once they
// are safe): the intruders in their mine, what the last attacks did, the
// troll, and every attack on its way to them.
import {
  AttackKind,
  Boost,
  Building,
  Hero,
  intrusionsIn,
  nextToChase,
  tapsToClear,
  trollAt,
  type ArtName,
  type IncomingAttack,
  type IntrusionView,
  type MatchView,
  type SeatView,
} from "@kingofthemine/core";
import { attackNames, countWord, gems, howOftenText, perSecond, percent, seconds, trapNames } from "../../lib/names.ts";
import { needText, notInLevel, plural, seatName, type ActionButton, type ActionProps } from "./rows.ts";

export interface Threat {
  key: string;
  tone: "threat" | "safe";
  art: ArtName;
  text: string;
  detail?: string;
  /** What the parade does, unfolded by the alert's "?". */
  help?: string;
  button?: ActionButton;
}

/** How long the result of an attack stays on screen once it is over, in seconds. */
const resultSeconds = 6;
/** How long before a troll comes out it is announced, in seconds. */
const trollNotice = 20;

/** The intruders of an attack, in a word and its plural. */
function intruderWords(kind: AttackKind): [string, string] {
  switch (kind) {
    case AttackKind.Rats:
      return ["rat", "rats"];
    case AttackKind.Raid:
      return ["thief", "thieves"];
    case AttackKind.Quake:
      return ["tremor", "tremors"];
    default:
      return ["rock", "rocks"];
  }
}

/** The picture of an attack's result. */
function resultArt(kind: AttackKind): ArtName {
  if (kind === AttackKind.Rats) return "rats";
  if (kind === AttackKind.Raid) return "raid";
  return "cave-in";
}

/** What became of a trap, for the player whose mine it was in (`defended`) or the one who set it. */
function trapResultText(defended: boolean, chased: number, who: string, name: string): string {
  if (defended) return chased ? `You cleared ${who}'s ${name}` : `${who}'s ${name} wore off`;
  return chased ? `${who} cleared your ${name}` : `Your ${name} wore off`;
}

/** What became of the intruders, for the player whose mine they were in (`defended`) or the one who sent them. */
function chaseResultText(defended: boolean, chased: number, count: number, who: string, kind: AttackKind): string {
  const [one, many] = intruderWords(kind);
  if (!defended) return `${who} chased ${chased} of your ${plural(count, one, many)}`;
  if (chased === count) return `You chased all ${count} ${many}`;
  if (chased === 0) return `${who}'s ${many} got through`;
  return `You chased ${chased} of ${count} ${many}`;
}

/** What an attack's intruders did, once they are gone: for the defender (`defended`), or for the attacker. */
export function resultOf(view: MatchView, intrusion: IntrusionView, defended: boolean): Threat {
  const count = intrusion.health.length;
  const chased = intrusion.chasedAt.filter((at) => at > 0).length;
  const who = seatName(view, defended ? intrusion.from : intrusion.to);
  const payer = defended ? "you" : "them";
  if (intrusion.kind === AttackKind.Trap) {
    const name = (trapNames[intrusion.setting ?? 0] ?? "trap").toLowerCase();
    // Green when it went well for the reader: cleared in their mine, or left to run in the other.
    const wentWell = defended ? chased > 0 : chased === 0;
    return {
      key: `r${intrusion.id}`,
      tone: wentWell ? "safe" : "threat",
      art: "traps",
      text: trapResultText(defended, chased, who, name),
      detail: `It cost ${payer} ${gems(intrusion.taken)} gems; left alone, ${gems(intrusion.potential)}`,
    };
  }
  const costly = intrusion.kind === AttackKind.CaveIn || intrusion.kind === AttackKind.Quake;
  const took = costly
    ? `It cost ${payer} ${gems(intrusion.taken)} gems`
    : `${defended ? "They took" : "You took"} ${gems(intrusion.taken)} gems`;
  // Green when it went well for the reader: most intruders chased from their mine, or most of theirs left in the other mine.
  const wentWell = defended ? chased > count / 2 : chased <= count / 2;
  return {
    key: `r${intrusion.id}`,
    tone: wentWell ? "safe" : "threat",
    art: resultArt(intrusion.kind),
    text: chaseResultText(defended, chased, count, who, intrusion.kind),
    detail: `${took}; left alone, ${gems(intrusion.potential)}`,
  };
}

/** The intruders still in a mine, by kind. */
interface Intruders {
  rats: number;
  thieves: number;
  rocks: number;
  traps: number;
  tremors: number;
}

/** The picture of an attack's intruders: rats, thieves, a trap, or the rocks and tremors that shake a mine. */
function intrudersArt(kind: AttackKind): ArtName {
  if (kind === AttackKind.Raid) return "raid";
  if (kind === AttackKind.Trap) return "traps";
  if (kind === AttackKind.CaveIn || kind === AttackKind.Quake) return "cave-in";
  return "rats";
}

/** Who chases the intruders: the player's taps, their Guard posts, or both. */
function chaseHint(canChase: boolean, guards: number): string {
  if (!canChase) {
    if (!guards) return "only Guard posts chase here";
    return `your Guard post${guards > 1 ? "s chase" : " chases"} them`;
  }
  if (!guards) return "tap them!";
  return `tap them, your Guard post${guards > 1 ? "s help" : " helps"}`;
}

/** The intruders in my mine: tap them in the arena; the button taps the most urgent one, or the Hunt chases them all. */
function intrudersThreat({ view, me, serverTime, session }: ActionProps): Threat | null {
  const { client } = session;
  const inMine = intrusionsIn(view, me.seat, serverTime);
  const first = inMine[0];
  if (view.status !== "running" || !first) return null;
  const alive = (kind: AttackKind) =>
    inMine
      .filter((intrusion) => intrusion.kind === kind)
      .reduce((sum, intrusion) => sum + intrusion.health.filter((health) => health > 0).length, 0);
  const intruders: Intruders = {
    rats: alive(AttackKind.Rats),
    thieves: alive(AttackKind.Raid),
    rocks: alive(AttackKind.CaveIn),
    traps: alive(AttackKind.Trap),
    tremors: alive(AttackKind.Quake),
  };
  const { rats, thieves, rocks, traps, tremors } = intruders;
  const names = [
    thieves && plural(thieves, "thief", "thieves"),
    traps && plural(traps, "trap", "traps"),
    tremors && plural(tremors, "tremor", "tremors"),
    rats && plural(rats, "rat", "rats"),
    rocks && plural(rocks, "rock", "rocks"),
  ].filter(Boolean);
  const guards = me.buildings[Building.GuardPost] ?? 0;
  const breeder = me.heroes[Hero.FerretBreeder];
  const hasBreeder = !!breeder && breeder.level > 0;
  let eat = 0;
  let onTheRun = 0;
  for (const intrusion of inMine) {
    intrusion.health.forEach((health, intruder) => {
      if (health <= 0) return;
      const { kind } = intrusion;
      if (kind === AttackKind.Rats || kind === AttackKind.Trap || kind === AttackKind.Quake)
        eat += intrusion.share[intruder] ?? 0;
      if (kind === AttackKind.Raid) onTheRun += intrusion.share[intruder] ?? 0;
    });
    if (intrusion.kind === AttackKind.CaveIn) eat += intrusion.loss ?? 0;
  }
  const urgent = nextToChase(view, me.seat, serverTime);
  // At most a second of taps at once.
  const hits = urgent
    ? Math.min(view.maxTapsPerSecond, tapsToClear(urgent.intrusion.health[urgent.intruder] ?? 0, me.tapPower))
    : 0;
  const huntable = hasBreeder ? breeder.value : 0; // the intruders a Hunt would chase, as the server counts them
  let button: ActionButton | undefined;
  if (hasBreeder && huntable > 0 && breeder.readyAt <= serverTime) {
    button = { label: `Hunt · ${huntable}`, why: null, run: () => client.activateHero(view.id, Hero.FerretBreeder) };
  } else if (urgent) {
    button = {
      label: `Chase ×${hits}`,
      why: me.allowed?.chase === false ? notInLevel : null,
      run: () =>
        client.chase(view.id, [{ attack: urgent.intrusion.id, intruder: urgent.intruder, hits }], view.maxMoves),
    };
  }
  return {
    key: "intruders",
    tone: "threat",
    art: intrudersArt(urgent?.intrusion.kind ?? first.kind),
    text: `In your mine: ${names.join(", ")}`,
    detail: [
      eat && `−${perSecond(eat)}`,
      onTheRun && `${gems(onTheRun)} gems running to the bridge`,
      chaseHint(me.allowed?.chase !== false, guards),
    ]
      .filter(Boolean)
      .join(" · "),
    help:
      "Tap each intruder in your mine to chase it; its dots are the taps it still takes. A rat eats part of your mining and gives it to the attacker; a thief carries gems to the bridge, and drops them when you catch it; " +
      `a trap cuts your mining while it stays; tremors cut what your buildings mine; rocks stop a building until the last one is gone. Taps on intruders come from the same ${view.maxTapsPerSecond} taps a second as the crystal: chasing costs mining, so chase what is worth it. ` +
      (guards
        ? `Your Guard post${guards > 1 ? "s tap" : " taps"} the most urgent one ${howOftenText(view.guardTapEvery)}${guards > 1 ? " each" : ""}, without taking your taps. `
        : "") +
      (hasBreeder
        ? "Your Ferret Breeder's Hunt chases every rat, thief, trap and tremor at once."
        : "The Chase button taps the most urgent one."),
    button,
  };
}

/** What the last attacks did, to me or from me, for a few seconds once they are over. */
function attackResults(view: MatchView, me: SeatView, serverTime: number): Threat[] {
  const results: Threat[] = [];
  for (const intrusion of view.intrusions ?? []) {
    if (intrusion.overAt === 0 || serverTime - intrusion.overAt > resultSeconds) continue;
    if (intrusion.to === me.seat) results.push(resultOf(view, intrusion, true));
    else if (intrusion.from === me.seat) results.push(resultOf(view, intrusion, false));
  }
  return results;
}

/** The tunnel troll: announced, then standing (core's trollAt). */
function trollThreats({ view, me, serverTime, session }: ActionProps): Threat[] {
  const announced: Threat[] = (view.trolls ?? [])
    .filter((troll) => !troll.over && troll.at > serverTime && troll.at - serverTime <= trollNotice)
    .map((troll) => ({
      key: `troll${troll.at}`,
      tone: "safe",
      art: "troll",
      text: `A troll comes out in ${seconds(troll.at - serverTime)}`,
      help: "A troll will block the tunnel for a while. Tap it to knock it out: its chest is shared by the hits. If it is still standing when it leaves, it robs whoever hit it least.",
    }));
  const standing = trollAt(view, serverTime);
  if (!standing) return announced;
  return [
    ...announced,
    {
      key: `troll${standing.at}`,
      tone: "threat",
      art: "troll",
      text: `A troll blocks the tunnel: ${standing.hp}/${standing.maxHp}`,
      detail: `${seconds(standing.until - serverTime)} left · chest ${gems(standing.chest)} · your hits ${standing.damage[me.seat] ?? 0}`,
      help: `Tap the troll (or this button) to hit it: taps on it do not mine. When it falls, its chest of ${gems(standing.chest)} gems is shared by the hits. If it is still standing when it leaves, it takes ${percent(view.trollLootBP)} of the unprotected gems of whoever hit it least.`,
      button: {
        label: `Hit ×${view.maxTapsPerSecond}`,
        why: view.status === "running" ? null : "Match over",
        run: () => session.client.hitTroll(view.id, view.maxTapsPerSecond),
      },
    },
  ];
}

/** An attack on its way to me: what it will do, and the defense that can still meet it. */
function incomingThreat(props: ActionProps, attack: IncomingAttack): Threat {
  const { view, me, serverTime } = props;
  const { client } = props.session;
  const running = view.status === "running";
  const key = `a${attack.id}`;
  const left = seconds(attack.arriveAt - serverTime);
  const from = seatName(view, attack.from);
  const sender = view.players?.[attack.from];
  if (attack.kind === AttackKind.Convoy) {
    return { key, tone: "safe", art: "gem", text: `Convoy from ${from}: +${gems(attack.gems ?? 0)} in ${left}` };
  }
  if (attack.kind === AttackKind.Intercept) {
    const convoy = view.incoming?.find((flying) => flying.id === attack.convoy);
    return {
      key,
      tone: "threat",
      art: "raid",
      text: `${from} goes for your convoy in ${left}`,
      detail: `They would steal ${percent(view.interceptShareBP)}: ${gems(convoy?.interceptGems ?? 0)} gems`,
      help: `${from} sent an interception at the convoy coming to you: if it gets there first, it steals ${percent(view.interceptShareBP)} of it.`,
    };
  }
  const kind = attackNames[attack.kind];
  // A cave-in that finds no mine to hit does nothing: no shield, no Sentinel to spend on it.
  const caveInLoss = attack.kind === AttackKind.CaveIn ? (sender?.caveInLoss[me.seat] ?? 0) : 0;
  if (attack.kind === AttackKind.CaveIn && caveInLoss === 0)
    return { key, tone: "safe", art: "cave-in", text: `Cave-in in ${left}: you have no mine for it to hit` };
  // The Crystal Shield: what lands while it works bounces off.
  const shield = me.workshop ? me.boosts[Boost.CrystalShield] : undefined;
  if (shield && attack.arriveAt < shield.until) {
    return { key, tone: "safe", art: "hide", text: `${kind} in ${left}: it bounces off your Crystal Shield` };
  }
  const shieldButton =
    shield &&
    running &&
    shield.readyAt <= serverTime &&
    shield.until <= serverTime &&
    attack.arriveAt - serverTime < shield.lasts
      ? {
          label: `Shield · ${gems(shield.cost)}`,
          why: props.stock < shield.cost ? needText(shield.cost - props.stock) : null,
          run: () => client.boost(view.id, Boost.CrystalShield),
        }
      : undefined;
  if (attack.kind === AttackKind.Quake) {
    const loss = sender?.quakeLoss[me.seat] ?? 0;
    const lasts = sender?.quakeLasts ?? 0;
    return {
      key,
      tone: "threat",
      art: "cave-in",
      text: `Quake from ${from} in ${left}`,
      detail: `−${perSecond(loss)} until you chase the tremors · get ready to tap`,
      help: `When it lands, ${countWord(view.intruders[AttackKind.Quake] ?? 0)} tremors shake your mine: together they cut ${perSecond(loss)} of what your buildings mine, for up to ${seconds(lasts)}. Tap each tremor to chase it: it stops cutting at once. The Crystal Shield makes it bounce off.`,
      ...(shieldButton ? { button: shieldButton } : {}),
    };
  }
  const raidShielded = attack.kind === AttackKind.Raid && attack.arriveAt < me.raidShieldUntil;
  if (shield && shieldButton && !raidShielded) {
    return {
      key,
      tone: "threat",
      art: "hide",
      text: `${kind} from ${from} in ${left}`,
      detail: "Your Crystal Shield can make it bounce off",
      help: `The Crystal Shield, from the quick bar: everything that lands on you in the next ${seconds(shield.lasts)} bounces off. Then it recharges.`,
      button: shieldButton,
    };
  }
  const sentinel = me.heroes[Hero.Sentinel];
  if (sentinel && sentinel.level > 0) {
    if (attack.arriveAt < sentinel.until) {
      return { key, tone: "safe", art: "hero-sentinel", text: `${kind} in ${left}: it bounces back to ${from}` };
    }
    if (running && sentinel.readyAt <= serverTime && attack.arriveAt - serverTime < sentinel.duration) {
      return {
        key,
        tone: "threat",
        art: "hero-sentinel",
        text: `${kind} from ${from} in ${left}`,
        detail: "Your Sentinel can send it back",
        help: `Return to Sender, your Sentinel's button: the next attack that lands on you in the next ${seconds(sentinel.duration)} hits the player who sent it instead, with all its strength. Free, then it recharges.`,
        button: { label: "Send back", why: null, run: () => client.activateHero(view.id, Hero.Sentinel) },
      };
    }
  }
  if (attack.kind === AttackKind.Rats) {
    const loss = sender?.ratsLoss[me.seat] ?? 0;
    return {
      key,
      tone: "threat",
      art: "rats",
      text: `Rats from ${from} in ${left}`,
      detail: `−${perSecond(loss)} until you chase them · get ready to tap`,
      help: `When they land, ${countWord(view.intruders[AttackKind.Rats] ?? 0)} rats run into your mine. Together they eat ${perSecond(loss)} of your mining and bring it to ${from}, for up to ${seconds(view.ratsDuration)}. Tap each rat to chase it: a rat chased stops eating at once.`,
    };
  }
  if (attack.kind === AttackKind.Trap) {
    const setting = view.trapSettings[attack.setting ?? 0];
    const name = trapNames[attack.setting ?? 0] ?? "Trap";
    return {
      key,
      tone: "threat",
      art: "traps",
      text: `${name} from ${from} in ${left}`,
      detail: setting
        ? `−${percent(setting.cutBP)} of your mining for ${seconds(setting.lasts)} · get ready to tap`
        : "get ready to tap",
      help: `When it lands, the ${name.toLowerCase()} cuts ${setting ? percent(setting.cutBP) : "part"} of your mining while it stays, for up to ${setting ? seconds(setting.lasts) : "a while"}. Tap it to clear it: it stops cutting at once. Guard posts tap it for you.`,
    };
  }
  if (attack.kind === AttackKind.CaveIn) {
    return {
      key,
      tone: "threat",
      art: "cave-in",
      text: `Cave-in from ${from} in ${left}`,
      detail: `−${perSecond(caveInLoss)} until you clear the rocks · get ready to tap`,
      help: `When the rocks fall, your best building stops mining: −${perSecond(caveInLoss)}, for up to ${seconds(view.caveInDuration)}. Tap the rocks: the building runs again as soon as the last one is gone.`,
    };
  }
  if (attack.arriveAt < me.raidShieldUntil) {
    return { key, tone: "safe", art: "strongbox", text: "The raid bounces off your raid shield" };
  }
  const atRisk = sender?.raidLoot[me.seat] ?? 0;
  return {
    key,
    tone: "threat",
    art: "raid",
    text: `Raid from ${from} in ${left}`,
    detail: `≈ ${gems(atRisk)} gems at risk · catch the thieves before the bridge`,
    help: `When the raid lands, ${countWord(view.intruders[AttackKind.Raid] ?? 0)} thieves grab about ${gems(atRisk)} of your gems and run to the bridge: they need ${seconds(me.thievesRun)}. Tap each thief to catch it: it drops its sack in your mine. What reaches the bridge goes to ${from}. Strongboxes keep part of your gems out of their reach.`,
  };
}

/** Everything that threatens me now, in the order the bars show: my mine, the last results, the troll, what comes. */
export function threatsOf(props: ActionProps): Threat[] {
  const { view, me, serverTime } = props;
  const intruders = intrudersThreat(props);
  const incoming = (view.incoming ?? [])
    .filter((attack) => attack.to === me.seat && attack.arriveAt > serverTime)
    .map((attack) => incomingThreat(props, attack));
  return [
    ...(intruders ? [intruders] : []),
    ...attackResults(view, me, serverTime),
    ...trollThreats(props),
    ...incoming,
  ];
}
