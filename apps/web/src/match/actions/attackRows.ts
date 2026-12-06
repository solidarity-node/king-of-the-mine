// The Attack tab's attacks on the opponent shown: the interceptions of their
// convoys, rats, the raid, the trap and its setting, the cave-in, and the
// workshop's quake.
import { AttackKind, type SeatView } from "@kingofthemine/core";
import { countWord, gems, perSecond, percent, seconds, trapNames } from "../../lib/names.ts";
import {
  closedAttack,
  seatName,
  type ActionButton,
  type ActionProps,
  type ActionRow,
  type WhyNotSpend,
  type TrapChoice,
} from "./rows.ts";

/** Why a raid cannot be sent besides its price: the target's raid shield, or thieves that cannot cross before the end. */
function raidBlocked(arrive: number, target: SeatView, endAt: number): string | null {
  if (arrive < target.raidShieldUntil) return "Raid shield";
  if (arrive + target.thievesRun >= endAt) return "Too late";
  return null;
}

const capitalized = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** What is left of an effect that lasts `lasts` seconds once it lands at `arrive`, cut by the end of the match. */
const timeLeftFrom = (lasts: number, arrive: number, endAt: number) => Math.max(0, Math.min(lasts, endAt - arrive));

export function attackRows(props: ActionProps, whyNotSpend: WhyNotSpend, trap: TrapChoice): ActionRow[] {
  const { view, me, target, serverTime } = props;
  const { client } = props.session;
  if (!target || target.team === me.team || target.surrendered) return [];
  const busy = me.inFlight >= view.maxInFlight ? `${view.maxInFlight} on the way` : null;
  /** How many intruders an attack of `kind` brings, in words for a sentence's start: "Six". */
  const intruders = (kind: AttackKind) => capitalized(countWord(view.intruders[kind] ?? 0));
  const refund = percent(view.caveInRefundBP);
  const targetName = seatName(view, target.seat);
  /** The button of an attack, with why it cannot leave now. */
  const launch = (
    kind: AttackKind.Rats | AttackKind.Raid | AttackKind.CaveIn,
    label: string,
    cost: number,
    arrive: number,
    blocked: string | null,
  ): ActionButton => ({
    label: cost > 0 ? `${label} · ${gems(cost)}` : `${label} · free`,
    why:
      closedAttack(me, kind) ??
      whyNotSpend(cost, me.attackReadyAt[kind]) ??
      busy ??
      (arrive >= view.endAt ? "Too late" : blocked),
    run: () => client.attack(view.id, target.seat, kind),
  });
  const ratsArrive = serverTime + me.attackTravel[AttackKind.Rats];
  const ratsLasts = timeLeftFrom(view.ratsDuration, ratsArrive, view.endAt);
  const drain = me.ratsLoss[target.seat] ?? 0;
  const raidArrive = serverTime + me.attackTravel[AttackKind.Raid];
  const caveArrive = serverTime + me.attackTravel[AttackKind.CaveIn];
  const caveLasts = timeLeftFrom(view.caveInDuration, caveArrive, view.endAt);
  const shut = me.caveInLoss[target.seat] ?? 0;
  const trapRow = trapRowOf(props, target, whyNotSpend, busy, trap);
  const caveIn: ActionRow = {
    key: "cavein",
    art: "cave-in",
    name: "Cave-in",
    what: shut
      ? `−${perSecond(shut)} for them for ${seconds(caveLasts)} · lands in ${seconds(me.attackTravel[AttackKind.CaveIn])}`
      : `They have no mine to hit: ${refund} of your gems come back`,
    help:
      `Rocks fall on ${targetName}'s best building and land in ${seconds(me.attackTravel[AttackKind.CaveIn])}: it stops mining for ${seconds(view.caveInDuration)}, ${perSecond(shut)} less for them. ` +
      `It brings you nothing, but in a race for the biggest hoard, what they lose counts too. They clear the rocks by tapping, and every tap is one they do not mine. With no mine to hit, ${refund} of your gems come back.`,
    buttons: [launch(AttackKind.CaveIn, "Cave-in", me.attackCost[AttackKind.CaveIn], caveArrive, null)],
  };
  const interceptions: ActionRow[] = (view.incoming ?? [])
    .filter((convoy) => convoy.kind === AttackKind.Convoy && view.players?.[convoy.to]?.team !== me.team)
    .map((convoy) => {
      const arrive = serverTime + me.interceptTravel;
      return {
        key: `intercept${convoy.id}`,
        art: "raid",
        name: `Intercept ${seatName(view, convoy.from)}'s convoy`,
        what: `Steal ${percent(view.interceptShareBP)}: ${gems(convoy.interceptGems ?? 0)} gems · lands in ${seconds(me.interceptTravel)}, the convoy in ${seconds(convoy.arriveAt - serverTime)}`,
        help: `${seatName(view, convoy.from)} is sending ${gems(convoy.gems ?? 0)} gems to ${seatName(view, convoy.to)}. An interception that gets there first steals ${percent(view.interceptShareBP)} of them.`,
        buttons: [
          {
            label: `Intercept · ${gems(me.interceptCost)}`,
            why:
              closedAttack(me, AttackKind.Intercept) ??
              whyNotSpend(me.interceptCost, me.interceptReadyAt) ??
              busy ??
              (arrive >= convoy.arriveAt ? "Too late" : null),
            run: () => client.intercept(view.id, convoy.id),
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
        `${intruders(AttackKind.Rats)} rats run to ${targetName} and land in ${seconds(me.attackTravel[AttackKind.Rats])}. Then, for up to ${seconds(view.ratsDuration)}, they eat ${perSecond(drain)} of their mining and bring it to you. ` +
        `They see the rats coming and chase them by tapping: each rat chased stops eating, and every tap is one they do not mine. You can have ${view.maxInFlight} attacks on the way at once.`,
      buttons: [launch(AttackKind.Rats, "Send", me.attackCost[AttackKind.Rats], ratsArrive, null)],
    },
    {
      key: "raid",
      art: "raid",
      name: "Raid",
      what: `Steal ≈ ${gems(me.raidLoot[target.seat] ?? 0)} gems · ${me.wallwalk ? "Wallwalk armed" : `lands in ${seconds(me.attackTravel[AttackKind.Raid])}`}`,
      help:
        `${intruders(AttackKind.Raid)} thieves run to ${targetName} and land in ${seconds(me.attackTravel[AttackKind.Raid])}. They grab part of the gems there, about ${gems(me.raidLoot[target.seat] ?? 0)} now, and run back over the bridge: what gets across is yours. ` +
        `${targetName} catches thieves by tapping them, and their strongboxes keep part of their gems safe. Thieves must cross before the end. After a raid lands, they cannot be raided for ${seconds(view.raidShieldDuration)}.`,
      buttons: [
        launch(
          AttackKind.Raid,
          "Raid",
          me.attackCost[AttackKind.Raid],
          raidArrive,
          raidBlocked(raidArrive, target, view.endAt),
        ),
      ],
    },
    ...(trapRow ? [trapRow] : []),
    caveIn,
    ...(me.workshop ? [quakeRow(props, whyNotSpend, busy)] : []),
  ];
}

/** The trap: its row, and the setting to pick before it leaves; null when the match has no trap settings. */
function trapRowOf(
  props: ActionProps,
  target: SeatView,
  whyNotSpend: WhyNotSpend,
  busy: string | null,
  trap: TrapChoice,
): ActionRow | null {
  const { view, me, serverTime } = props;
  const { client } = props.session;
  const settings = view.trapSettings ?? [];
  const chosen = Math.min(trap.chosen, Math.max(0, settings.length - 1));
  const setting = settings[chosen];
  if (!setting) return null;
  const taps = me.trapTaps?.[target.seat] ?? [];
  const most = Math.max(1, ...taps);
  const arrive = serverTime + me.trapTravel;
  const lasts = timeLeftFrom(setting.lasts, arrive, view.endAt);
  const cut = me.trapLoss[target.seat]?.[chosen] ?? 0;
  // Said only when the prices show it.
  const cheaperThanRats = me.trapCost < (me.attackCost[AttackKind.Rats] ?? 0);
  const settingList = settings
    .map(
      (option, i) =>
        `${trapNames[i]}, −${percent(option.cutBP)} for ${seconds(option.lasts)}${taps[i] ? ` and ${taps[i]} taps to clear` : ""}`,
    )
    .join("; ");
  return {
    key: "trap",
    art: "traps",
    name: "Set a trap",
    what: `${trapNames[chosen]}: ≈ −${perSecond(cut)} for them for ${seconds(lasts)} · lands in ${seconds(me.trapTravel)}`,
    help:
      `A trap lands in ${seatName(view, target.seat)}'s mine in ${seconds(me.trapTravel)} and cuts their mining while it stays. It brings you nothing${cheaperThanRats ? ", but it costs less than rats" : ""}. ` +
      `Pick its setting: ${settingList}. ` +
      "Left alone, they all do about the same harm: a strong trap pays against a player who looks away, a long one against a player who leaves it. Their Guard posts tap it too.",
    buttons: [
      {
        label: `Set · ${gems(me.trapCost)}`,
        why:
          closedAttack(me, AttackKind.Trap) ??
          whyNotSpend(me.trapCost, me.trapReadyAt) ??
          busy ??
          (arrive >= view.endAt ? "Too late" : null),
        run: () => client.attack(view.id, target.seat, AttackKind.Trap, chosen),
      },
    ],
    setting: {
      label: "Trap setting",
      chosen,
      pick: trap.pick,
      options: settings.map((option, i) => {
        const clearTaps = taps[i] ?? 0;
        return {
          name: trapNames[i] ?? `Trap ${i + 1}`,
          lines: [
            {
              text: `−${percent(option.cutBP)} · ${seconds(option.lasts)}`,
              meter: Math.max(1, Math.round(option.cutBP / 1000)),
              tone: "cut" as const,
            },
            {
              text: clearTaps ? `${clearTaps} taps` : "taps",
              meter: clearTaps ? Math.max(1, Math.round((5 * clearTaps) / most)) : 0,
              tone: "taps" as const,
            },
          ],
        };
      }),
    },
  };
}

/** What stops a quake besides its price: the end of the match, or a target whose buildings mine nothing. */
function quakeBlocked(arrive: number, endAt: number, cut: number): string | null {
  if (arrive >= endAt) return "Too late";
  return cut === 0 ? "No mine" : null;
}

/** The workshop's attack: tremors cut part of what the target's buildings mine while they stay. */
function quakeRow(props: ActionProps, whyNotSpend: WhyNotSpend, busy: string | null): ActionRow {
  const { view, me, target, serverTime } = props;
  const { client } = props.session;
  const arrive = serverTime + me.quakeTravel;
  const lasts = timeLeftFrom(me.quakeLasts, arrive, view.endAt);
  const cut = target ? (me.quakeLoss[target.seat] ?? 0) : 0;
  return {
    key: "quake",
    art: "cave-in",
    name: "Quake",
    what: cut
      ? `−${perSecond(cut)} for them for ${seconds(lasts)} · lands in ${seconds(me.quakeTravel)}`
      : "Their buildings mine nothing yet",
    help:
      `The ground shakes under ${target ? seatName(view, target.seat) : "them"}'s mine: ${countWord(view.intruders[AttackKind.Quake] ?? 0)} tremors land in ${seconds(me.quakeTravel)} and cut ${perSecond(cut)} of what their buildings mine, for up to ${seconds(me.quakeLasts)}. ` +
      "It brings you nothing, but what they lose counts in the race for the biggest hoard. They chase the tremors by tapping.",
    buttons: [
      {
        label: `Quake · ${gems(me.quakeCost)}`,
        why:
          closedAttack(me, AttackKind.Quake) ??
          whyNotSpend(me.quakeCost, me.quakeReadyAt) ??
          busy ??
          quakeBlocked(arrive, view.endAt, cut),
        run: () => (target ? client.attack(view.id, target.seat, AttackKind.Quake) : Promise.resolve([])),
      },
    ],
  };
}
