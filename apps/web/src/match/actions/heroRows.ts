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
import { gems, perSecond, seconds, wholePercent } from "../../lib/names.ts";
import { closedBit, type ActionProps, type ActionRow, type Cant, type SheetItem } from "./rows.ts";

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

/** What a hero's active does, in a few words. */
export function activeText(hero: Hero, state: HeroView): string {
  switch (hero) {
    case Hero.Foreman:
      return `buildings ×2 for ${seconds(state.duration)}`;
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

/** What a hero's active does, as a phrase for its help. */
function activeHelp(hero: Hero, state: HeroView): string {
  switch (hero) {
    case Hero.Foreman:
      return `your buildings mine twice as much for ${seconds(state.duration)}`;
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
export function activeWhy({ view, me, target, t }: ActionProps, hero: Hero, state: HeroView): string | null {
  if (view.status !== "running") return view.status === "ended" ? "Match over" : "Wait";
  if (state.until > t) return `On · ${seconds(state.until - t)}`;
  if (state.readyAt > t) return seconds(state.readyAt - t);
  switch (hero) {
    case Hero.Foreman:
      // Overtime and the workshop's Overdrive do not add up: the server says until when the boost holds it back.
      if (state.blockedUntil > t) return "Overdrive on";
      return state.value > 0 ? null : "Build first";
    case Hero.RatTamer:
      if (!target || target.surrendered) return "No target";
      if (me.inFlight >= view.maxInFlight) return `${view.maxInFlight} on the way`;
      if (t + me.attackTravel[AttackKind.Rats] >= view.endAt) return "Too late";
      return null;
    case Hero.Pilferer:
      return me.wallwalk ? "Armed" : null;
    case Hero.FerretBreeder:
      return state.value > 0 ? null : "No intruders";
  }
  return null;
}

/** The heroes a seat hired, in the order of the tavern. */
export const hiredHeroes = (me: SeatView) => heroes.filter((hero) => (me.heroes[hero]?.level ?? 0) > 0);

/** Fires a hero's active: the Rat Tamer's rats go to the opponent shown. */
export function fireActive(props: ActionProps, hero: Hero) {
  // biome-ignore lint/correctness/useHookAtTopLevel: GameClient.useHero is the move that fires a hero's active, not a React hook
  return props.session.client.useHero(
    props.view.id,
    hero,
    hero === Hero.RatTamer && props.target ? props.target.seat : -1,
  );
}

/** The Heroes sheet: your heroes with their active and their next level, then the tavern. */
export function heroRows(props: ActionProps, cant: Cant): SheetItem[] {
  const { view, me } = props;
  const { client } = props.session;
  const hired = hiredHeroes(me);
  const items: SheetItem[] = hired.map((hero): ActionRow => {
    const state = me.heroes[hero]!;
    const max = state.levelCost <= 0;
    return {
      key: `hero${hero}`,
      art: heroArt[hero],
      name: `${heroName[hero]} · Lv ${state.level}`,
      what: `${passiveText(hero, state.passive)}${max ? "" : ` (next: ${wholePercent(state.passiveNext)})`} · ${heroActive[hero]}: ${activeText(hero, state)}`,
      help:
        `Always on: ${passiveHelp(hero, state.passive)}. ${heroActive[hero]}, its round button under the crystal: ${activeHelp(hero, state)}. It is free, then ready again ${seconds(state.cooldown)} later. ` +
        `Level ${state.level} of ${view.maxHeroLevel}: ${max ? "the highest." : `the next level makes both stronger (${wholePercent(state.passiveNext)}).`}`,
      buttons: [
        {
          label: heroActive[hero],
          why: activeWhy(props, hero, state),
          run: () => fireActive(props, hero),
          primary: true,
        },
        {
          label: `Lv up · ${gems(state.levelCost)}`,
          why: max ? "Max" : cant(state.levelCost),
          run: () => client.levelUpHero(view.id, hero),
        },
      ],
    };
  });
  if (hired.length < view.maxHeroes) {
    items.push({ title: `Tavern · hire up to ${view.maxHeroes} heroes` });
    for (const hero of heroes) {
      if (hired.includes(hero)) continue;
      const state = me.heroes[hero]!;
      items.push({
        key: `t${hero}`,
        art: heroArt[hero],
        name: heroName[hero],
        badge: styleName[heroStyle[hero]],
        what: `${passiveText(hero, state.passive)} · ${heroActive[hero]}: ${activeText(hero, state)}, every ${seconds(state.cooldown)}`,
        help:
          `${styleName[heroStyle[hero]]} hero. Always on: ${passiveHelp(hero, state.passive)}. Its button, ${heroActive[hero]}: ${activeHelp(hero, state)}, free every ${seconds(state.cooldown)}. ` +
          `You can hire ${view.maxHeroes} heroes for the match, each one dearer than the last, and level them up with gems.` +
          ((me.heroLocks[hero] ?? 0) > 0
            ? ` You unlock this hero at level ${me.heroLocks[hero]}: play matches to gain experience.`
            : ""),
        buttons: [
          {
            label: `Hire · ${gems(me.hireCost)}`,
            why:
              closedBit(me, OpenHeroes) ??
              ((me.heroLocks[hero] ?? 0) > 0 ? `🔒 Level ${me.heroLocks[hero]}` : cant(me.hireCost)),
            run: () => client.hireHero(view.id, hero),
          },
        ],
      });
    }
  }
  return items;
}

/** How many hero actions can be done now: actives ready, levels affordable, and one hire if affordable. */
export function heroActionsReady(props: ActionProps, cant: Cant): number {
  const { view, me } = props;
  const hired = hiredHeroes(me);
  let ready = 0;
  for (const hero of hired) {
    const state = me.heroes[hero]!;
    if (activeWhy(props, hero, state) === null) ready++;
    if (state.levelCost > 0 && cant(state.levelCost) === null) ready++;
  }
  const hireable = heroes.some((hero) => !hired.includes(hero) && !((me.heroLocks[hero] ?? 0) > 0));
  if (hired.length < view.maxHeroes && hireable && cant(me.hireCost) === null) ready++;
  return ready;
}
