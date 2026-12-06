import { useRef } from "react";
import {
  AttackKind,
  Boost,
  Hero,
  OpenHeroes,
  artDataUrl,
  heroActive,
  heroArt,
  heroName,
  heroStyle,
  heroes,
  type HeroView,
  type SeatView,
} from "@kingofthemine/core";
import {
  closedBit,
  wholePercent,
  type ActionProps,
  type ActionRow,
  type Cant,
  type SheetItem,
} from "./actions/rows.ts";
import { gems, perSecond, seconds } from "../lib/names.ts";

// The heroes: the rows of the Heroes sheet (your
// heroes, then the tavern) and the quick buttons under the crystal that fire
// their actives. Every number comes from the server, in SeatView.heroes.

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
function activeText(hero: Hero, state: HeroView): string {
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
      // Overtime and the workshop's Overdrive do not add up.
      if ((me.boosts?.[Boost.Overdrive]?.until ?? 0) > t) return "Overdrive on";
      return state.value > 0 ? null : "Build first";
    case Hero.RatTamer:
      if (!target || target.surrendered) return "No target";
      if (me.inFlight >= 2) return "2 on the way";
      if (t + me.attackTravel[AttackKind.Rats] >= view.endAt) return "Too late";
      return null;
    case Hero.Pilferer:
      return me.wallwalk ? "Armed" : null;
    case Hero.FerretBreeder:
      return state.value > 0 ? null : "No intruders";
  }
  return null;
}

const hiredHeroes = (me: SeatView) => heroes.filter((hero) => (me.heroes[hero]?.level ?? 0) > 0);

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

/** Your hired heroes as round buttons under the crystal: tap one to fire its active. */
/** A hero's quick button: its active running, waiting for a reason, or ready to fire. */
function quickState(running: boolean, why: string | null): "running" | "waiting" | "ready" {
  if (running) return "running";
  return why ? "waiting" : "ready";
}

export function HeroQuick(props: ActionProps) {
  const { me, t, act } = props;
  const refs = useRef<Record<number, HTMLButtonElement | null>>({});
  const hired = hiredHeroes(me);
  if (hired.length === 0) return null;
  return (
    <div className="hero-quick">
      {hired.map((hero) => {
        const state = me.heroes[hero]!;
        const why = activeWhy(props, hero, state);
        const running = state.until > t;
        const wait = Math.max(0, state.readyAt - t);
        const share = state.cooldown > 0 ? 1 - Math.min(1, wait / state.cooldown) : 1;
        return (
          <button
            type="button"
            key={hero}
            ref={(el) => {
              refs.current[hero] = el;
            }}
            className={`hero-quick-btn ${quickState(running, why)}`}
            style={{ ["--share" as string]: `${Math.round(share * 100)}%` }}
            aria-disabled={why !== null}
            title={`${heroName[hero]}, level ${state.level}: ${heroActive[hero]}, ${activeText(hero, state)}`}
            onClick={() => {
              const el = refs.current[hero];
              if (why) {
                if (el) {
                  el.classList.remove("shake");
                  void el.offsetWidth;
                  el.classList.add("shake");
                }
                return;
              }
              act(() => fireActive(props, hero));
            }}
          >
            <span className="hero-quick-ring">
              <img src={artDataUrl(heroArt[hero])} alt="" />
              <span className="lv">{state.level}</span>
            </span>
            <span className="hero-quick-label">{heroActive[hero]}</span>
            <small>{why ?? "Ready"}</small>
          </button>
        );
      })}
    </div>
  );
}
