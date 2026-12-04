import { useRef } from "react";
import { AttackKind, Boost, Hero, OpenHeroes, artDataUrl, heroActive, heroArt, heroName, heroStyle, heroes, type HeroView, type SeatView } from "@clickerwars/core";
import { closedBit, type ActionProps, type ActionRow, type Cant, type SheetItem } from "./ActionTiles.tsx";
import { gems, perSecond, seconds } from "./names.ts";

// The heroes: the rows of the Heroes sheet (your
// heroes, then the tavern) and the quick buttons under the crystal that fire
// their actives. Every number comes from the server, in SeatView.heroes.

const pct = (bp: number) => `${Math.round(bp / 100)} %`;

/** What a hero's passive does, at the value given in basis points. */
function passiveText(h: Hero, bp: number): string {
  switch (h) {
    case Hero.Foreman:
      return `Buildings +${pct(bp)}`;
    case Hero.Engineer:
      return `Buildings −${pct(bp)} price`;
    case Hero.RatTamer:
      return `Your rats take ${pct(bp)}`;
    case Hero.Pilferer:
      return `Raids steal +${pct(bp)}`;
    case Hero.Sentinel:
      return `Thieves run ${pct(bp)} longer`;
    case Hero.FerretBreeder:
      return `Taps on intruders +${pct(bp)}`;
  }
}

/** What a hero's active does, in a few words. */
function activeText(h: Hero, v: HeroView): string {
  switch (h) {
    case Hero.Foreman:
      return `buildings ×2 for ${seconds(v.duration)}`;
    case Hero.Engineer:
      return `+${perSecond(v.value)} for ${seconds(v.duration)}`;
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
function passiveHelp(h: Hero, bp: number): string {
  switch (h) {
    case Hero.Foreman:
      return `your buildings mine ${pct(bp)} more`;
    case Hero.Engineer:
      return `buildings and strongboxes cost ${pct(bp)} less`;
    case Hero.RatTamer:
      return `your rats take ${pct(bp)} of the target's mining`;
    case Hero.Pilferer:
      return `your raids steal ${pct(bp)} more`;
    case Hero.Sentinel:
      return `thieves take ${pct(bp)} longer to reach the bridge`;
    case Hero.FerretBreeder:
      return `your taps on intruders count ${pct(bp)} more`;
  }
}

/** What a hero's active does, as a phrase for its help. */
function activeHelp(h: Hero, v: HeroView): string {
  switch (h) {
    case Hero.Foreman:
      return `your buildings mine twice as much for ${seconds(v.duration)}`;
    case Hero.Engineer:
      return `a machine taps the crystal for you, +${perSecond(v.value)} for ${seconds(v.duration)}`;
    case Hero.RatTamer:
      return "sends a free wave of rats at your opponent, even while your rats recharge";
    case Hero.Pilferer:
      return "your next raid costs nothing and walks through strongboxes";
    case Hero.Sentinel:
      return `the next attack that lands on you in the next ${seconds(v.duration)} hits its sender instead`;
    case Hero.FerretBreeder:
      return "chases every rat, thief, trap and tremor in your mine at once";
  }
}

const styleName = { economy: "Economy", attack: "Attack", defense: "Defense" } as const;

/** Why the active of hero h cannot be fired now, or null. Actives are free. */
export function activeWhy({ view, me, target, t }: ActionProps, h: Hero, v: HeroView): string | null {
  if (view.status !== "running") return view.status === "ended" ? "Match over" : "Wait";
  if (v.until > t) return `On · ${seconds(v.until - t)}`;
  if (v.readyAt > t) return seconds(v.readyAt - t);
  switch (h) {
    case Hero.Foreman:
      // Overtime and the workshop's Overdrive do not add up.
      if ((me.boosts?.[Boost.Overdrive]?.until ?? 0) > t) return "Overdrive on";
      return v.value > 0 ? null : "Build first";
    case Hero.RatTamer:
      if (!target || target.surrendered) return "No target";
      if (me.inFlight >= 2) return "2 on the way";
      if (t + me.attackTravel[AttackKind.Rats] >= view.endAt) return "Too late";
      return null;
    case Hero.Pilferer:
      return me.wallwalk ? "Armed" : null;
    case Hero.FerretBreeder:
      return v.value > 0 ? null : "No intruders";
  }
  return null;
}

const hiredHeroes = (me: SeatView) => heroes.filter((h) => (me.heroes[h]?.level ?? 0) > 0);

export function fireActive(props: ActionProps, h: Hero) {
  return props.session.client.useHero(props.view.id, h, h === Hero.RatTamer && props.target ? props.target.seat : -1);
}

/** The Heroes sheet: your heroes with their active and their next level, then the tavern. */
export function heroRows(props: ActionProps, cant: Cant): SheetItem[] {
  const { view, me } = props;
  const { client } = props.session;
  const hired = hiredHeroes(me);
  const items: SheetItem[] = hired.map((h): ActionRow => {
    const v = me.heroes[h]!;
    const max = v.levelCost <= 0;
    return {
      key: `h${h}`,
      art: heroArt[h],
      name: `${heroName[h]} · Lv ${v.level}`,
      what: `${passiveText(h, v.passive)}${max ? "" : ` (next: ${pct(v.passiveNext)})`} · ${heroActive[h]}: ${activeText(h, v)}`,
      help:
        `Always on: ${passiveHelp(h, v.passive)}. ${heroActive[h]}, its round button under the crystal: ${activeHelp(h, v)}. It is free, then ready again ${seconds(v.cooldown)} later. ` +
        `Level ${v.level} of ${view.maxHeroLevel}: ${max ? "the highest." : `the next level makes both stronger (${pct(v.passiveNext)}).`}`,
      buttons: [
        { label: heroActive[h], why: activeWhy(props, h, v), run: () => fireActive(props, h), primary: true },
        { label: `Lv up · ${gems(v.levelCost)}`, why: max ? "Max" : cant(v.levelCost), run: () => client.levelUpHero(view.id, h) },
      ],
    };
  });
  if (hired.length < view.maxHeroes) {
    items.push({ title: `Tavern · hire up to ${view.maxHeroes} heroes` });
    for (const h of heroes) {
      if (hired.includes(h)) continue;
      const v = me.heroes[h]!;
      items.push({
        key: `t${h}`,
        art: heroArt[h],
        name: heroName[h],
        badge: styleName[heroStyle[h]],
        what: `${passiveText(h, v.passive)} · ${heroActive[h]}: ${activeText(h, v)}, every ${seconds(v.cooldown)}`,
        help:
          `${styleName[heroStyle[h]]} hero. Always on: ${passiveHelp(h, v.passive)}. Its button, ${heroActive[h]}: ${activeHelp(h, v)}, free every ${seconds(v.cooldown)}. ` +
          `You can hire ${view.maxHeroes} heroes for the match, each one dearer than the last, and level them up with gems.` +
          ((me.heroLocks[h] ?? 0) > 0 ? ` You unlock this hero at level ${me.heroLocks[h]}: play matches to gain experience.` : ""),
        buttons: [
          {
            label: `Hire · ${gems(me.hireCost)}`,
            why: closedBit(me, OpenHeroes) ?? ((me.heroLocks[h] ?? 0) > 0 ? `🔒 Level ${me.heroLocks[h]}` : cant(me.hireCost)),
            run: () => client.hireHero(view.id, h),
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
  let n = 0;
  for (const h of hired) {
    const v = me.heroes[h]!;
    if (activeWhy(props, h, v) === null) n++;
    if (v.levelCost > 0 && cant(v.levelCost) === null) n++;
  }
  const hireable = heroes.some((h) => !hired.includes(h) && !((me.heroLocks[h] ?? 0) > 0));
  if (hired.length < view.maxHeroes && hireable && cant(me.hireCost) === null) n++;
  return n;
}

/** Your hired heroes as round buttons under the crystal: tap one to fire its active. */
export function HeroQuick(props: ActionProps) {
  const { me, t, act } = props;
  const refs = useRef<Record<number, HTMLButtonElement | null>>({});
  const hired = hiredHeroes(me);
  if (hired.length === 0) return null;
  return (
    <div className="hero-quick">
      {hired.map((h) => {
        const v = me.heroes[h]!;
        const why = activeWhy(props, h, v);
        const running = v.until > t;
        const wait = Math.max(0, v.readyAt - t);
        const share = v.cooldown > 0 ? 1 - Math.min(1, wait / v.cooldown) : 1;
        return (
          <button
            key={h}
            ref={(el) => {
              refs.current[h] = el;
            }}
            className={`hero-quick-btn ${running ? "running" : why ? "waiting" : "ready"}`}
            style={{ ["--share" as string]: `${Math.round(share * 100)}%` }}
            aria-disabled={why !== null}
            title={`${heroName[h]}, level ${v.level}: ${heroActive[h]}, ${activeText(h, v)}`}
            onClick={() => {
              const el = refs.current[h];
              if (why) {
                if (el) {
                  el.classList.remove("shake");
                  void el.offsetWidth;
                  el.classList.add("shake");
                }
                return;
              }
              act(() => fireActive(props, h));
            }}
          >
            <span className="hero-quick-ring">
              <img src={artDataUrl(heroArt[h])} alt="" />
              <span className="lv">{v.level}</span>
            </span>
            <span className="hero-quick-label">{heroActive[h]}</span>
            <small>{why ?? "Ready"}</small>
          </button>
        );
      })}
    </div>
  );
}
