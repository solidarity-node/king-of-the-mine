import { useState } from "react";
import { AttackKind, Building, Hero, Upgrade, type ArtName, type MatchView, type SeatView } from "@clickerwars/core";
import { Art } from "./Art.tsx";
import { heroActionsReady, heroRows } from "./HeroTiles.tsx";
import { gems, perSecond, seconds } from "./names.ts";
import { browserStorage, type Session } from "./session.ts";

// The actions of the match screen (option 1 of the mockups): what threatens
// you shows as red bars on top; everything else sits behind a dock of four
// buttons (build, heroes, attack, click) that opens a sheet of short rows.
// Every number comes from the match as the realm computed it; the rows only
// compare times and stocks.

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
  button?: ActionButton;
}

const pct = (bp: number) => `${Math.round(bp / 100)} %`;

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
      button: { label: "Hunt", why: breeder.readyAt > t ? `In ${seconds(breeder.readyAt - t)}` : null, run: () => client.useHero(view.id, Hero.FerretBreeder) },
    });
  }
  for (const a of view.incoming ?? []) {
    if (a.to !== me.seat || a.arriveAt <= t) continue;
    const left = seconds(a.arriveAt - t);
    const from = nameOf(view, a.from);
    const kind = a.kind === AttackKind.Rats ? "Rats" : "Raid";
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
          button: { label: "Send back", why: null, run: () => client.useHero(view.id, Hero.Sentinel) },
        });
        continue;
      }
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
          button: { label: `Ferret · ${gems(me.ferretCost)}`, why: cant(me.ferretCost), run: () => client.buyFerret(view.id) },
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
        button: { label: "Hide", why, run: () => client.hide(view.id) },
      });
    }
  }
  return threats;
}

function buildRows(props: ActionProps, cant: Cant): ActionRow[] {
  const { view, me } = props;
  const { client } = props.session;
  const mines: Array<{ building: Building; name: string; art: ArtName }> = [
    { building: Building.Prospector, name: "Prospector", art: "prospector" },
    { building: Building.MineShaft, name: "Mine Shaft", art: "mine-shaft" },
    { building: Building.CrystalForge, name: "Crystal Forge", art: "crystal-forge" },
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
      buttons: [{ label: `Buy · ${gems(cost)}`, why: cant(cost), run: () => client.build(view.id, m.building) }],
    };
  });
  const box = me.nextCost[Building.Strongbox] ?? 0;
  rows.push({
    key: "strongbox",
    art: "strongbox",
    name: "Strongbox",
    what: `Safe from raids: ${pct(me.protection)} → ${pct(me.protectionNext)}`,
    buttons: [{ label: `Buy · ${gems(box)}`, why: me.protectionNext <= me.protection ? "Max" : cant(box), run: () => client.build(view.id, Building.Strongbox) }],
  });
  return rows;
}

function attackRows(props: ActionProps, cant: Cant): ActionRow[] {
  const { view, me, target, t } = props;
  const { client } = props.session;
  if (!target || target.team === me.team || target.surrendered) return [];
  const busy = me.inFlight >= 2 ? "2 on the way" : null;
  const ratsCost = me.attackCost[AttackKind.Rats];
  const ratsArrive = t + me.attackTravel[AttackKind.Rats];
  const ratsLasts = Math.max(0, Math.min(view.ratsDuration, view.endAt - ratsArrive));
  const drain = me.ratsLoss[target.seat] ?? 0;
  const raidCost = me.attackCost[AttackKind.Raid];
  const raidArrive = t + me.attackTravel[AttackKind.Raid];
  return [
    {
      key: "rats",
      art: "rats",
      name: "Send rats",
      what: `−${perSecond(drain)} for them, ≈ ${gems(drain * ratsLasts)} for you · lands in ${seconds(me.attackTravel[AttackKind.Rats])}`,
      buttons: [
        {
          label: `Send · ${gems(ratsCost)}`,
          why:
            cant(ratsCost, me.attackReadyAt[AttackKind.Rats]) ??
            busy ??
            (ratsArrive >= view.endAt ? "Too late" : target.ferrets > 0 ? "Ferret" : null),
          run: () => client.attack(view.id, target.seat, AttackKind.Rats),
        },
      ],
    },
    {
      key: "raid",
      art: "raid",
      name: "Raid",
      what: `Steal ≈ ${gems(me.raidLoot[target.seat] ?? 0)} gems · ${me.wallwalk ? "Wallwalk armed" : `lands in ${seconds(me.attackTravel[AttackKind.Raid])}`}`,
      buttons: [
        {
          label: `Raid · ${gems(raidCost)}`,
          why:
            cant(raidCost, me.attackReadyAt[AttackKind.Raid]) ??
            busy ??
            (raidArrive >= view.endAt ? "Too late" : raidArrive < target.hideUntil ? "Hiding" : raidArrive < target.raidShieldUntil ? "Shield" : null),
          run: () => client.attack(view.id, target.seat, AttackKind.Raid),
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
      buttons: [{ label: `Buy · ${gems(pickaxe)}`, why: cant(pickaxe), run: () => client.upgrade(view.id, Upgrade.Pickaxe) }],
    },
    {
      key: "instinct",
      art: "sprite-swarm",
      name: `Miner's instinct (${me.upgrades[Upgrade.Instinct]})`,
      what: `Per tap: ${gems(me.clickGain, 1)} → ${gems(me.clickGainAfter[Upgrade.Instinct], 1)} gems · grows with your mining`,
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
          {b.why ?? b.label}
        </button>
      ))}
    </span>
  );
}

/** The attacks coming at me, as red bars that say what to do (green once I am safe). */
export function Threats(props: ActionProps) {
  const threats = threatsOf(props, makeCant(props));
  if (threats.length === 0) return null;
  return (
    <section className="threats" aria-label="Under attack">
      {threats.map((x) => (
        <div key={x.key} className={`threat-bar ${x.tone}`}>
          <Art name={x.art} size={34} />
          <span className="threat-text">
            <b>{x.text}</b>
            {x.detail && <small>{x.detail}</small>}
          </span>
          {x.button && <Buttons buttons={[x.button]} act={props.act} />}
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

const usable = (rows: SheetItem[]) =>
  rows.filter((r): r is ActionRow => "buttons" in r).reduce((n, r) => n + r.buttons.filter((b) => b.why === null && b.run).length, 0);

/** The four families of actions, with how many can be done now in each. */
function actionSheets(props: ActionProps) {
  const cant = makeCant(props);
  const sheets: Record<DockKey, SheetItem[]> = {
    build: buildRows(props, cant),
    heroes: heroRows(props, cant),
    attack: attackRows(props, cant),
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

/** On a phone: the dock at the bottom of the screen, and the sheet it opens. */
export function ActionDock(props: ActionProps) {
  const [open, setOpen] = useState<DockKey | null>(null);
  const { sheets, counts, title } = actionSheets(props);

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
                      </b>
                      <small>{r.what}</small>
                    </span>
                    <Buttons buttons={r.buttons} act={props.act} />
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

const panelStorageKey = "clickerwars.actionsTab";

/** On a laptop: the actions always shown in a column on the right, as squares, one family at a time. */
export function ActionPanel(props: ActionProps) {
  const [tab, setTab] = useState<DockKey>(() => {
    const saved = browserStorage.get(panelStorageKey);
    return dockItems.some((d) => d.key === saved) ? (saved as DockKey) : "build";
  });
  const { sheets, counts, title } = actionSheets(props);
  const choose = (key: DockKey) => {
    setTab(key);
    browserStorage.set(panelStorageKey, key);
  };

  return (
    <aside className="action-panel" aria-label="Actions">
      <div className="panel-tabs" role="tablist">
        {dockItems.map((d) => (
          <button
            key={d.key}
            role="tab"
            aria-selected={tab === d.key}
            aria-label={`${title(d.key)}${counts[d.key] ? `, ${counts[d.key]} available` : ""}`}
            className={tab === d.key ? "on" : ""}
            onClick={() => choose(d.key)}
          >
            <Art name={d.art} size={28} />
            <span>{title(d.key)}</span>
            {counts[d.key] > 0 && <b className="ready">{counts[d.key]}</b>}
          </button>
        ))}
      </div>
      <div className="squares" role="tabpanel">
        {sheets[tab].length === 0 && noTarget}
        {sheets[tab].map((r, i) =>
          "title" in r ? (
            <h4 key={`title-${i}`} className="squares-title">
              {r.title}
            </h4>
          ) : (
            <div key={r.key} className={`square ${r.best ? "best" : ""}`}>
              {r.badge && <small className="badge">{r.badge}</small>}
              <Art name={r.art} size={56} />
              <b>{r.name}</b>
              <small>{r.what}</small>
              <Buttons buttons={r.buttons} act={props.act} />
            </div>
          ),
        )}
      </div>
    </aside>
  );
}
