// In 2v2, the Attack tab's last section: sending gems to the teammate, at
// once or by convoy, and the fake convoy.
import { keptAfter } from "@kingofthemine/core";
import { gems, percent, seconds, wholePercent } from "../../lib/names.ts";
import { seatName, type ActionButton, type ActionProps, type WhyNotSpend, type SheetItem } from "./rows.ts";

export function teamRows(props: ActionProps, whyNotSpend: WhyNotSpend): SheetItem[] {
  const { view, me, serverTime } = props;
  const { client } = props.session;
  const mate = (view.players ?? []).find((seat) => seat.team === me.team && seat.seat !== me.seat);
  if (!mate) return [];
  // What reaches the teammate of an amount, once the view's fee is lost on the way.
  const keep = (amount: number) => keptAfter(amount, view.sendFeeBP);
  const carry = (amount: number) => keptAfter(amount, view.convoyFeeBP);
  const part = (share: number) => Math.floor((props.stock * share) / 1000) * 1000; // whole gems
  const quarter = part(0.25);
  const half = part(0.5);
  const name = seatName(view, mate.seat);
  const tooLate = serverTime + view.convoyTravel >= view.endAt;
  // The fake convoy is cheaper than the interception it baits only when every opponent's price shows it.
  const baitCosts = (view.players ?? []).filter((seat) => seat.team !== me.team).map((seat) => seat.interceptCost);
  const cheaperThanBait = baitCosts.length > 0 && baitCosts.every((cost) => me.decoyCost < cost);
  /** Why a convoy of `amount` cannot leave, besides its price and recharge. */
  const convoyWhy = (amount: number) => {
    if (amount < view.minSend) return "Too few";
    return tooLate ? "Too late" : null;
  };
  const sendButton = (amount: number, label: string): ActionButton => ({
    label: `${label} · ${gems(amount)}`,
    why: whyNotSpend(amount, me.sendReadyAt) ?? (amount < view.minSend ? "Too few" : null),
    run: () => client.send(view.id, mate.seat, amount),
  });
  const convoyButton = (amount: number, label: string): ActionButton => ({
    label: `${label} · ${gems(amount)}`,
    why: whyNotSpend(amount, me.sendReadyAt) ?? convoyWhy(amount),
    run: () => client.send(view.id, mate.seat, amount, true),
  });
  return [
    { title: "Your teammate" },
    {
      key: "send",
      art: "gem",
      name: `Send gems to ${name}`,
      what: `They get ${gems(keep(quarter))} or ${gems(keep(half))} at once · ${wholePercent(view.sendFeeBP)} is lost on the way`,
      help:
        `Gems you send reach ${name} at once, but ${wholePercent(view.sendFeeBP)} of them are lost on the way. Your team's score is your two hoards added up, so sending scores nothing: ` +
        "it puts gems where they do the most. A Crystal Grower builds more with them, a Rock Golem keeps them safer from raids, and your teammate can pay for an attack. Then sending recharges.",
      buttons: [sendButton(quarter, "¼"), sendButton(half, "½")],
    },
    {
      key: "convoy",
      art: "gem",
      name: `Send a convoy to ${name}`,
      what: `They get ${gems(carry(half))} in ${seconds(view.convoyTravel)} · ${wholePercent(view.convoyFeeBP)} lost · the other team can intercept it`,
      help:
        `A convoy loses only ${wholePercent(view.convoyFeeBP)} on the way, but it takes ${seconds(view.convoyTravel)}, everyone sees it, and the other team can send an interception that steals ${percent(view.interceptShareBP)} of it. ` +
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
        `It costs ${gems(me.decoyCost)}${cheaperThanBait ? ", less than the interception it baits" : ""}: if they go for it, they pay for nothing. It recharges apart from the sends, so a real convoy can leave with it. ` +
        `${name} sees it as a real convoy too, until it arrives empty.`,
      buttons: [
        {
          label: `Fake ½ · ${gems(me.decoyCost)}`,
          why: whyNotSpend(me.decoyCost, me.decoyReadyAt) ?? convoyWhy(half),
          run: () => client.decoy(view.id, mate.seat, half),
        },
      ],
    },
  ];
}
