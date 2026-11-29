import { useState } from "react";
import { AttackKind, Building, Hero, Upgrade, type ArtName, type MatchView, type SeatView } from "@clickerwars/core";
import { Art } from "./Art.tsx";
import { heroActionsReady, heroRows } from "./HeroTiles.tsx";
import { attackNames, gems, perSecond, seconds } from "./names.ts";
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
    if (t < me.hideUntil) return `Hidden ${seconds(me.hideUntil - t)}`;
    if (t < readyAt) return `Ready in ${seconds(readyAt - t)}`;
    if (stock < cost) return `Need ${gems(cost - stock)}`;
    return null;
  };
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

function threatsOf(props: ActionProps, cant: Cant): Threat[] {
  const { view, me, t } = props;
  const { client } = props.session;
  const running = view.status === "running";
  const threats: Threat[] = [];
  const sentinel = me.heroes[Hero.Sentinel];
  const breeder = me.heroes[Hero.FerretBreeder];
  if (running && breeder && breeder.level > 0 && breeder.value > 0) {
    threats.push({
      key: "hunt",
      tone: "threat",
      art: "ferret",
      text: `Rats eat ${perSecond(breeder.value)} of your mining`,
      help: "Hunt, your Ferret Breeder's button: it drives the rats out of your mine right away, so your mining comes back. Then it recharges.",
      button: { label: "Hunt", why: breeder.readyAt > t ? `In ${seconds(breeder.readyAt - t)}` : null, run: () => client.useHero(view.id, Hero.FerretBreeder) },
    });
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
        button: { label: "Hit ×3", why: running ? null : "Match over", run: () => client.hitTroll(view.id, 3) },
      });
    }
  }
  for (const e of me.effects) {
    if (e.building === undefined || e.start > t || t >= e.end) continue;
    threats.push({
      key: `c${e.source}`,
      tone: "threat",
      art: "cave-in",
      text: `A cave-in shut one ${buildingNames[e.building] ?? "building"}`,
      detail: `−${perSecond(-e.delta)} for ${seconds(e.end - t)}`,
      help: "Rocks block one of your buildings: it mines nothing until they are cleared, on their own. Traps in your mine stop the next cave-in before it falls.",
    });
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
      threats.push(
        me.traps > 0
          ? { key: `a${a.id}`, tone: "safe", art: "traps", text: `Interception in ${left}: your traps stop it` }
          : {
              key: `a${a.id}`,
              tone: "threat",
              art: "raid",
              text: `${from} goes for your convoy in ${left}`,
              detail: `They would steal half: ${gems(Math.floor((sender?.gems ?? 0) / 2))} gems`,
              help: `${from} sent an interception at the convoy coming to you: if it gets there first, it steals half of it. Traps in your mine stop it.`,
              button: { label: `Traps · ${gems(me.trapsCost)}`, why: cant(me.trapsCost), run: () => client.buyTraps(view.id) },
            },
      );
      continue;
    }
    const kind = a.kind === -1 ? "Masked attack" : attackNames[a.kind];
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
    if (a.kind === -1) {
      const early = a.arriveAt - t > view.hideDuration;
      const why = t < me.hideReadyAt ? `In ${seconds(me.hideReadyAt - t)}` : early ? "Wait" : running ? null : "Match over";
      threats.push({
        key: `a${a.id}`,
        tone: "threat",
        art: "hide",
        text: `Masked attack from ${from} in ${left}`,
        detail: "Rats, a raid or a cave-in: you will know when it lands",
        help: `${from} hides which attack is coming. Hiding keeps your gems safe if it is a raid; a ferret (against rats) or traps (against a cave-in) wait in your mine: buy them from the Attack menu, under Defend. Pick what would hurt you most.`,
        button: { label: "Hide", why, run: () => client.hide(view.id) },
      });
      continue;
    }
    if (a.kind === AttackKind.Rats) {
      if (me.ferrets > 0) {
        threats.push({ key: `a${a.id}`, tone: "safe", art: "ferret", text: `Rats in ${left}: your ferret catches them` });
      } else {
        const loss = view.players?.[a.from]?.ratsLoss[me.seat] ?? 0;
        threats.push({
          key: `a${a.id}`,
          tone: "threat",
          art: "rats",
          text: `Rats from ${from} in ${left}`,
          detail: `−${perSecond(loss)} for ${seconds(view.ratsDuration)}`,
          help: `When the rats land, they eat ${perSecond(loss)} of your mining for ${seconds(view.ratsDuration)} and bring it to ${from}. A ferret waits in your mine and catches the next wave of rats, then it is gone: buy it before they arrive. Worth it when it costs less than what the rats would eat.`,
          button: { label: `Ferret · ${gems(me.ferretCost)}`, why: cant(me.ferretCost), run: () => client.buyFerret(view.id) },
        });
      }
      continue;
    }
    if (a.kind === AttackKind.CaveIn) {
      const loss = view.players?.[a.from]?.caveInLoss[me.seat] ?? 0;
      if (me.traps > 0) {
        threats.push({ key: `a${a.id}`, tone: "safe", art: "traps", text: `Cave-in in ${left}: your traps catch it` });
      } else if (loss === 0) {
        threats.push({ key: `a${a.id}`, tone: "safe", art: "cave-in", text: `Cave-in in ${left}: you have no mine for it to hit` });
      } else {
        threats.push({
          key: `a${a.id}`,
          tone: "threat",
          art: "cave-in",
          text: `Cave-in from ${from} in ${left}`,
          detail: `−${perSecond(loss)} for ${seconds(view.caveInDuration)}`,
          help: `When the rocks fall, your best building stops mining for ${seconds(view.caveInDuration)}: −${perSecond(loss)}. Traps wait in your mine and stop the next cave-in; then ${from} pays you half of what it cost (a Dwarf takes all of it). Buy them before it lands.`,
          button: { label: `Traps · ${gems(me.trapsCost)}`, why: cant(me.trapsCost), run: () => client.buyTraps(view.id) },
        });
      }
      continue;
    }
    const atRisk = view.players?.[a.from]?.raidLoot[me.seat] ?? 0;
    if (a.arriveAt < me.hideUntil) {
      threats.push({ key: `a${a.id}`, tone: "safe", art: "hide", text: `Raid in ${left}: you are hidden` });
    } else if (a.arriveAt < me.raidShieldUntil) {
      threats.push({ key: `a${a.id}`, tone: "safe", art: "hide", text: "The raid bounces off your raid shield" });
    } else {
      const early = a.arriveAt - t > view.hideDuration;
      const why = t < me.hideReadyAt ? `In ${seconds(me.hideReadyAt - t)}` : early ? "Wait" : running ? null : "Match over";
      threats.push({
        key: `a${a.id}`,
        tone: "threat",
        art: "raid",
        text: `Raid from ${from} in ${left}`,
        detail: `≈ ${gems(atRisk)} gems at risk${early ? ` · hide when it is ${seconds(view.hideDuration)} away` : ""}`,
        help: `When the raid lands, ${from} steals about ${gems(atRisk)} of your gems. Hiding keeps all your gems safe from raids for ${seconds(view.hideDuration)}: hide when the raid is less than that away. While hidden you cannot spend, but tapping and hero buttons still work. Hiding does not stop rats, and it takes a while to recharge.`,
        button: { label: "Hide", why, run: () => client.hide(view.id) },
      });
    }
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
  ];
  const payback = (b: Building) => (me.nextCost[b] ?? 0) / Math.max(1, me.buildingGain[b] ?? 0);
  const best = [...mines].sort((x, y) => payback(x.building) - payback(y.building))[0]?.building;
  const rows: ActionRow[] = mines.map((m) => {
    const cost = me.nextCost[m.building] ?? 0;
    const owned = me.buildings[m.building] ?? 0;
    const milestone = me.nextMilestone[m.building] ?? 0;
    const boost = milestone === owned + 1 ? " · doubles them all!" : milestone > 0 ? ` · ${milestone - owned} more → ×2` : "";
    return {
      key: `b${m.building}`,
      art: m.art,
      name: owned ? `${m.name} (${owned})` : m.name,
      badge: m.building === best ? "Best" : undefined,
      best: m.building === best,
      what: `+${gems(me.buildingGain[m.building] ?? 0, 2)} / s · back in ${seconds(payback(m.building))}${boost}`,
      help:
        `${m.about} The next one mines ${perSecond(me.buildingGain[m.building] ?? 0)} for you until the end, and pays itself back in ${seconds(payback(m.building))}. ` +
        `Each one costs more than the last.${milestone > 0 ? ` At ${milestone} ${m.plural}, they all mine twice as much.` : ""} ` +
        "Spent gems leave your score: buy what pays itself back well before the end.",
      buttons: [{ label: `Buy · ${gems(cost)}`, why: cant(cost), run: () => client.build(view.id, m.building) }],
    };
  });
  return rows;
}

/** The defenses, in the Attack tab next to the attacks: the Strongbox, and what waits in the mine for the next attack. */
function defendRows(props: ActionProps, cant: Cant): SheetItem[] {
  const { view, me } = props;
  const { client } = props.session;
  const box = me.nextCost[Building.Strongbox] ?? 0;
  return [
    { title: "Defend" },
    {
      key: "strongbox",
      art: "strongbox",
      name: "Strongbox",
      what: `Safe from raids: ${pct(me.protection)} → ${pct(me.protectionNext)}`,
      help: `Keeps part of your gems out of reach of raids, for the whole match: ${pct(me.protection)} now, ${pct(me.protectionNext)} with one more. Each one adds less, up to a limit. It does nothing against rats.`,
      buttons: [{ label: `Buy · ${gems(box)}`, why: me.protectionNext <= me.protection ? "Max" : cant(box), run: () => client.build(view.id, Building.Strongbox) }],
    },
    {
      key: "ferret",
      art: "ferret",
      name: me.ferrets ? `Ferret (${me.ferrets})` : "Ferret",
      what: "Catches the next wave of rats, then it is gone",
      help: "A ferret waits in your mine and catches the next rats that land, whoever sent them. Handy before a masked attack, or when rats come often.",
      buttons: [{ label: `Buy · ${gems(me.ferretCost)}`, why: cant(me.ferretCost), run: () => client.buyFerret(view.id) }],
    },
    {
      key: "traps",
      art: "traps",
      name: me.traps ? `Traps (${me.traps})` : "Traps",
      what: "Stop the next cave-in, and its sender pays you",
      help: "Traps wait in your mine and stop the next cave-in: its sender pays you half of what it cost (a Dwarf takes all of it). Worth it when one big building makes most of your gems.",
      buttons: [{ label: `Buy · ${gems(me.trapsCost)}`, why: cant(me.trapsCost), run: () => client.buyTraps(view.id) }],
    },
  ];
}

function attackRows(props: ActionProps, cant: Cant, masked: boolean, toggleMasked: () => void): ActionRow[] {
  const { view, me, target, t } = props;
  const { client } = props.session;
  if (!target || target.team === me.team || target.surrendered) return [];
  const busy = me.inFlight >= 2 ? "2 on the way" : null;
  const maskedArrive = t + me.attackTravel[AttackKind.CaveIn];
  /** The button of an attack: its own price, or the price of a masked attack. */
  const launch = (kind: AttackKind.Rats | AttackKind.Raid | AttackKind.CaveIn, label: string, cost: number, arrive: number, blocked: string | null) =>
    masked
      ? {
          label: `Masked · ${gems(me.maskedCost)}`,
          why: cant(me.maskedCost, Math.max(me.attackReadyAt[kind], me.maskedReadyAt)) ?? busy ?? (maskedArrive >= view.endAt ? "Too late" : blocked),
          run: () => client.attack(view.id, target.seat, kind, true),
        }
      : {
          label: `${label} · ${gems(cost)}`,
          why: cant(cost, me.attackReadyAt[kind]) ?? busy ?? (arrive >= view.endAt ? "Too late" : blocked),
          run: () => client.attack(view.id, target.seat, kind),
        };
  const maskRow: ActionRow = {
    key: "masked",
    art: "hide",
    name: masked ? "Masked attacks: on" : "Masked attacks: off",
    what: `They will not know which attack comes · ${gems(me.maskedCost)} each, part of it back when it lands`,
    help:
      `A masked attack hides its kind until it lands, so they cannot pick the right defense. It travels as long as a cave-in, and costs ${gems(me.maskedCost)} at launch whatever it is, so your stock says nothing; ` +
      "when it lands you get back what it did not cost (it costs half as much again as usual). One masked attack at a time, then it recharges.",
    buttons: [{ label: masked ? "Turn off" : "Turn on", why: null, run: async () => toggleMasked() }],
  };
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
  const caveIn: ActionRow = {
    key: "cavein",
    art: "cave-in",
    name: "Cave-in",
    what: shut
      ? `−${perSecond(shut)} for them for ${seconds(caveLasts)} · lands in ${seconds(me.attackTravel[AttackKind.CaveIn])}`
      : "They have no mine to hit: half your gems come back",
    help:
      `Rocks fall on ${nameOf(view, target.seat)}'s best building and land in ${seconds(me.attackTravel[AttackKind.CaveIn])}: it stops mining for ${seconds(view.caveInDuration)}, ${perSecond(shut)} less for them. ` +
      "It brings you nothing, but in a race for the biggest hoard, what they lose counts too. Traps in their mine stop it, and they take half of what it cost you. With no mine to hit, half your gems come back.",
    buttons: [launch(AttackKind.CaveIn, "Cave-in", caveCost, caveArrive, target.traps > 0 ? "Traps" : null)],
  };
  const interceptions: ActionRow[] = (view.incoming ?? [])
    .filter((c) => c.kind === AttackKind.Convoy && view.players?.[c.to]?.team !== me.team)
    .map((c) => {
      const to = view.players![c.to]!;
      const arrive = t + me.interceptTravel;
      return {
        key: `intercept${c.id}`,
        art: "raid" as ArtName,
        name: `Intercept ${nameOf(view, c.from)}'s convoy`,
        what: `Steal half: ${gems(Math.floor((c.gems ?? 0) / 2))} gems · lands in ${seconds(me.interceptTravel)}, the convoy in ${seconds(c.arriveAt - t)}`,
        help: `${nameOf(view, c.from)} is sending ${gems(c.gems ?? 0)} gems to ${nameOf(view, c.to)}. An interception that gets there first steals half of them. Traps in ${nameOf(view, c.to)}'s mine stop it.`,
        buttons: [
          {
            label: `Intercept · ${gems(me.interceptCost)}`,
            why: cant(me.interceptCost, me.interceptReadyAt) ?? busy ?? (arrive >= c.arriveAt ? "Too late" : to.traps > 0 ? "Traps" : null),
            run: () => client.intercept(view.id, c.id),
          },
        ],
      };
    });
  return [
    ...interceptions,
    maskRow,
    {
      key: "rats",
      art: "rats",
      name: "Send rats",
      what: `−${perSecond(drain)} for them, ≈ ${gems(drain * ratsLasts)} for you · lands in ${seconds(me.attackTravel[AttackKind.Rats])}`,
      help:
        `Rats run to ${nameOf(view, target.seat)} and land in ${seconds(me.attackTravel[AttackKind.Rats])}. Then, for ${seconds(view.ratsDuration)}, they eat ${perSecond(drain)} of their mining and bring it to you. ` +
        "A ferret in their mine catches them. They see the rats coming, and you can have 2 attacks on the way at once.",
      buttons: [
        launch(AttackKind.Rats, "Send", ratsCost, ratsArrive, target.ferrets > 0 ? "Ferret" : null),
      ],
    },
    {
      key: "raid",
      art: "raid",
      name: "Raid",
      what: `Steal ≈ ${gems(me.raidLoot[target.seat] ?? 0)} gems · ${me.wallwalk ? "Wallwalk armed" : `lands in ${seconds(me.attackTravel[AttackKind.Raid])}`}`,
      help:
        `Raiders run to ${nameOf(view, target.seat)} and land in ${seconds(me.attackTravel[AttackKind.Raid])}. They steal part of the gems they hold: about ${gems(me.raidLoot[target.seat] ?? 0)} now. ` +
        `Their strongboxes keep part of their gems safe, and if they hide when it lands, the raid finds nothing. After a raid lands, they cannot be raided for ${seconds(view.raidShieldDuration)}.`,
      buttons: [
        launch(
          AttackKind.Raid,
          "Raid",
          raidCost,
          raidArrive,
          raidArrive < target.hideUntil ? "Hiding" : raidArrive < target.raidShieldUntil ? "Shield" : null,
        ),
      ],
    },
    caveIn,
  ];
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
        "it puts gems where they do the most. A Gnome builds more with them, a Dwarf keeps them safer from raids, and your teammate can pay for an attack. Then sending recharges.",
      buttons: [button(quarter, "¼"), button(half, "½")],
    },
    {
      key: "convoy",
      art: "gem",
      name: `Send a convoy to ${name}`,
      what: `They get ${gems(carry(half))} in ${seconds(view.convoyTravel)} · ${pct(view.convoyFeeBP)} lost · the other team can intercept it`,
      help:
        `A convoy loses only ${pct(view.convoyFeeBP)} on the way, but it takes ${seconds(view.convoyTravel)}, everyone sees it, and the other team can send an interception that steals half of it. ` +
        `Traps in ${name}'s mine stop an interception. It shares its recharge with the express send.`,
      buttons: [convoyButton(half, "½")],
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
      buttons: [{ label: `Buy · ${gems(pickaxe)}`, why: cant(pickaxe), run: () => client.upgrade(view.id, Upgrade.Pickaxe) }],
    },
    {
      key: "instinct",
      art: "sprite-swarm",
      name: `Miner's instinct (${me.upgrades[Upgrade.Instinct]})`,
      what: `Per tap: ${gems(me.clickGain, 1)} → ${gems(me.clickGainAfter[Upgrade.Instinct], 1)} gems · grows with your mining`,
      help: `Every tap also mines a share of what your buildings mine each second, so tapping stays worth it as your mine grows: ${gems(me.clickGain, 1)} → ${gems(me.clickGainAfter[Upgrade.Instinct], 1)} gems per tap now. Each level costs more than the last.`,
      buttons: [{ label: `Buy · ${gems(instinct)}`, why: cant(instinct), run: () => client.upgrade(view.id, Upgrade.Instinct) }],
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
  const threats = threatsOf(props, makeCant(props));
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

type DockKey = "build" | "heroes" | "attack" | "click";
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
function actionSheets(props: ActionProps, masked = false, toggleMasked: () => void = () => undefined) {
  const cant = makeCant(props);
  const sheets: Record<DockKey, SheetItem[]> = {
    build: buildRows(props, cant),
    heroes: heroRows(props, cant),
    attack: [...titled("Attack", attackRows(props, cant, masked, toggleMasked)), ...defendRows(props, cant), ...teamRows(props, cant)],
    click: clickRows(props, cant),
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

/** The dock at the bottom of the screen, and the sheet it opens. */
export function ActionDock(props: ActionProps) {
  const [open, setOpen] = useState<DockKey | null>(null);
  const [help, setHelp] = useState<string | null>(null);
  const [masked, setMasked] = useState(false);
  const { sheets, counts, title } = actionSheets(props, masked, () => setMasked((x) => !x));

  return (
    <>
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
              className={open === d.key ? "on" : ""}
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
