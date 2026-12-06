// The Heroes sheet: your heroes with their active
// and their next level, then the tavern; and why an active cannot fire now,
// for the sheet, the quick buttons (HeroQuick.tsx) and the arena's heroes.
// Every number comes from the server, in SeatView.heroes.
import {
  AttackKind,
  Hero,
  OpenHeroes,
  heroActive,
  heroArt,
  heroName,
  heroStyle,
  heroes,
  type HeroView,
  type SeatView,
} from "@kingofthemine/core";
import { asMuchText, gems, perSecond, seconds, timesText, wholePercent } from "../../lib/names.ts";
import {
  closedBit,
  usableButtons,
  type ActionProps,
  type ActionRow,
  type SheetItem,
  type WhyNotSpend,
} from "./rows.ts";

/** What a hero's passive does, at the value given in basis points. */
function passiveText(hero: Hero, bp: number): string {
  switch (hero) {
    case Hero.Foreman:
      return `Buildings +${wholePercent(bp)}`;
    case Hero.Engineer:
      return `Buildings −${wholePercent(bp)} price`;
    case Hero.RatTamer:
      return `Your rats take ${wholePercent(bp)}`;
    case Hero.Pilferer:
      return `Raids steal +${wholePercent(bp)}`;
    case Hero.Sentinel:
      return `Thieves run ${wholePercent(bp)} longer`;
    case Hero.FerretBreeder:
      return `Taps on intruders +${wholePercent(bp)}`;
  }
}

/** What a hero's active does, in a few words; `overtimeBP` is MatchView.overtimeBP. */
export function activeText(hero: Hero, state: HeroView, overtimeBP: number): string {
  switch (hero) {
    case Hero.Foreman:
      return `buildings ${timesText(overtimeBP)} for ${seconds(state.duration)}`;
    case Hero.Engineer:
      return `+${perSecond(state.value)} for ${seconds(state.duration)}`;
    case Hero.RatTamer:
      return "free rats";
    case Hero.Pilferer:
      return "next raid free, past strongboxes";
    case Hero.Sentinel:
      return "sends the next attack back";
    case Hero.FerretBreeder:
      return "chases rats, thieves, traps and tremors out";
  }
}

/** What a hero's passive does, as a phrase for its help. */
function passiveHelp(hero: Hero, bp: number): string {
  switch (hero) {
    case Hero.Foreman:
      return `your buildings mine ${wholePercent(bp)} more`;
    case Hero.Engineer:
      return `buildings and strongboxes cost ${wholePercent(bp)} less`;
    case Hero.RatTamer:
      return `your rats take ${wholePercent(bp)} of the target's mining`;
    case Hero.Pilferer:
      return `your raids steal ${wholePercent(bp)} more`;
    case Hero.Sentinel:
      return `thieves take ${wholePercent(bp)} longer to reach the bridge`;
    case Hero.FerretBreeder:
      return `your taps on intruders count ${wholePercent(bp)} more`;
  }
}

/** What a hero's active does, as a phrase for its help; Overtime's gain now is HeroView.value. */
function activeHelp(hero: Hero, state: HeroView, overtimeBP: number): string {
  switch (hero) {
    case Hero.Foreman:
      return `your buildings mine ${asMuchText(overtimeBP)} for ${seconds(state.duration)}${state.value > 0 ? `, +${perSecond(state.value)} now` : ""}`;
    case Hero.Engineer:
      return `a machine taps the crystal for you, +${perSecond(state.value)} for ${seconds(state.duration)}`;
    case Hero.RatTamer:
      return "sends a free wave of rats at your opponent, even while your rats recharge";
    case Hero.Pilferer:
      return "your next raid costs nothing and walks through strongboxes";
    case Hero.Sentinel:
      return `the next attack that lands on you in the next ${seconds(state.duration)} hits its sender instead`;
    case Hero.FerretBreeder:
      return "chases every rat, thief, trap and tremor in your mine at once";
  }
}

const styleName = { economy: "Economy", attack: "Attack", defense: "Defense" } as const;

/** Why the active of `hero` cannot be fired now, or null. Actives are free. */
export function activeWhy({ view, me, target, serverTime }: ActionProps, hero: Hero, state: HeroView): string | null {
  if (view.status !== "running") return view.status === "ended" ? "Match over" : "Wait";
  if (state.until > serverTime) return `On · ${seconds(state.until - serverTime)}`;
  if (state.readyAt > serverTime) return seconds(state.readyAt - serverTime);
  switch (hero) {
    case Hero.Foreman:
      // Overtime and the workshop's Overdrive do not add up: the server says until when the boost holds it back.
      if (state.blockedUntil > serverTime) return "Overdrive on";
      return state.value > 0 ? null : "Build first";
    case Hero.RatTamer:
      if (!target || target.surrendered) return "No target";
      if (me.inFlight >= view.maxInFlight) return `${view.maxInFlight} on the way`;
      if (serverTime + me.attackTravel[AttackKind.Rats] >= view.endAt) return "Too late";
      return null;
    case Hero.Pilferer:
      return me.wallwalk ? "Armed" : null;
    case Hero.FerretBreeder:
      return state.value > 0 ? null : "No intruders";
  }
  return null;
}

/** A hero of the tavern and its state in a seat's view. */
export interface HeroOfSeat {
  hero: Hero;
  state: HeroView;
}

/** Every hero of the tavern with its state in the seat's view, in the order of the Hero enum. */
export const heroesOf = (seat: SeatView): HeroOfSeat[] =>
  heroes.flatMap((hero) => {
    const state = seat.heroes[hero];
    return state ? [{ hero, state }] : [];
  });

/** The heroes a seat hired, in the order of the tavern. */
export const hiredHeroes = (seat: SeatView): HeroOfSeat[] => heroesOf(seat).filter(({ state }) => state.level > 0);

/** Fires a hero's active: the Rat Tamer's rats go to the opponent shown. */
export function fireActive(props: ActionProps, hero: Hero) {
  return props.session.client.activateHero(
    props.view.id,
    hero,
    hero === Hero.RatTamer && props.target ? props.target.seat : -1,
  );
}

/** My hired heroes: their active, and their next level. */
function hiredRows(props: ActionProps, whyNotSpend: WhyNotSpend): ActionRow[] {
  const { view, me } = props;
  const { client } = props.session;
  return hiredHeroes(me).map(({ hero, state }): ActionRow => {
    const atMax = state.levelCost <= 0;
    return {
      key: `hero${hero}`,
      art: heroArt[hero],
      name: `${heroName[hero]} · Lv ${state.level}`,
      what: `${passiveText(hero, state.passive)}${atMax ? "" : ` (next: ${wholePercent(state.passiveNext)})`} · ${heroActive[hero]}: ${activeText(hero, state, view.overtimeBP)}`,
      help:
        `Always on: ${passiveHelp(hero, state.passive)}. ${heroActive[hero]}, its round button under the crystal: ${activeHelp(hero, state, view.overtimeBP)}. It is free, then ready again ${seconds(state.cooldown)} later. ` +
        `Level ${state.level} of ${view.maxHeroLevel}: ${atMax ? "the highest." : `the next level makes both stronger (${wholePercent(state.passiveNext)}).`}`,
      buttons: [
        {
          label: heroActive[hero],
          why: activeWhy(props, hero, state),
          run: () => fireActive(props, hero),
          primary: true,
        },
        {
          label: `Lv up · ${gems(state.levelCost)}`,
          why: atMax ? "Max" : whyNotSpend(state.levelCost),
          run: () => client.levelUpHero(view.id, hero),
        },
      ],
    };
  });
}

/** The tavern: the heroes not hired yet, while the seat may hire more. */
function tavernRows(props: ActionProps, whyNotSpend: WhyNotSpend): ActionRow[] {
  const { view, me } = props;
  const { client } = props.session;
  if (hiredHeroes(me).length >= view.maxHeroes) return [];
  return heroesOf(me)
    .filter(({ state }) => state.level === 0)
    .map(({ hero, state }): ActionRow => {
      const lockLevel = me.heroLocks[hero] ?? 0;
      return {
        key: `t${hero}`,
        art: heroArt[hero],
        name: heroName[hero],
        badge: styleName[heroStyle[hero]],
        what: `${passiveText(hero, state.passive)} · ${heroActive[hero]}: ${activeText(hero, state, view.overtimeBP)}, every ${seconds(state.cooldown)}`,
        help:
          `${styleName[heroStyle[hero]]} hero. Always on: ${passiveHelp(hero, state.passive)}. Its button, ${heroActive[hero]}: ${activeHelp(hero, state, view.overtimeBP)}, free every ${seconds(state.cooldown)}. ` +
          `You can hire ${view.maxHeroes} heroes for the match, each one dearer than the last, and level them up with gems.` +
          (lockLevel > 0 ? ` You unlock this hero at level ${lockLevel}: play matches to gain experience.` : ""),
        buttons: [
          {
            label: `Hire · ${gems(me.hireCost)}`,
            why: closedBit(me, OpenHeroes) ?? (lockLevel > 0 ? `🔒 Level ${lockLevel}` : whyNotSpend(me.hireCost)),
            run: () => client.hireHero(view.id, hero),
          },
        ],
      };
    });
}

/** The Heroes sheet: your heroes with their active and their next level, then the tavern. */
export function heroRows(props: ActionProps, whyNotSpend: WhyNotSpend): SheetItem[] {
  const tavern = tavernRows(props, whyNotSpend);
  const tavernTitle = { title: `Tavern · hire up to ${props.view.maxHeroes} heroes` };
  return [...hiredRows(props, whyNotSpend), ...(tavern.length ? [tavernTitle, ...tavern] : [])];
}

/**
 * How many hero actions can be done now: the actives ready and the levels
 * affordable, from the rows themselves, and one hire when any Hire button
 * can be used (a story level that does not open the heroes has none).
 */
export function heroActionsReady(props: ActionProps, whyNotSpend: WhyNotSpend): number {
  const hireable = usableButtons(tavernRows(props, whyNotSpend)) > 0 ? 1 : 0;
  return usableButtons(hiredRows(props, whyNotSpend)) + hireable;
}
