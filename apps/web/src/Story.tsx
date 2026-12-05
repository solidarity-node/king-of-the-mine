import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnyRace, AttackKind, Building, Goal, NeutralBP, NoChase, NoGoal, NoTap, OpenHeroes, type CampaignView, type LevelDef, type LevelRules, type MatchCampaign, type Race } from "@clickerwars/core";
import { RaceArt } from "./RaceArt.tsx";
import { Art } from "./Art.tsx";
import { CaveScene } from "./CaveScene.tsx";
import { Nugget } from "./Looks.tsx";
import { gems, races } from "./names.ts";
import type { Session } from "./session.ts";

// The story mode (way A of public/mockups/campaign.html):
// "the descent", a path that winds down into the mine, one cave layer per
// chapter. Tap a level for its sheet, then Play: the server starts the level
// against its bot. The levels are read from the campaign realm through the
// server; these texts only put its settings into words.

const bit = (n: number) => 1 << n;
const botNames = ["Easy", "Normal", "Hard"];

/** The intruders a level's bot sends, in one word, for its goal. */
function intruders(l: { botAttacks: number }): string {
  if (l.botAttacks === bit(AttackKind.Rats)) return "rats";
  if (l.botAttacks === bit(AttackKind.Trap)) return "traps";
  if (l.botAttacks === bit(AttackKind.Raid)) return "thieves";
  return "intruders";
}

/** What clears a level, in words. */
export function goalText(l: { goal: Goal; target: number; botAttacks: number }): string {
  switch (l.goal) {
    case Goal.HandMined:
      return `Mine ${gems(l.target)} gems by hand`;
    case Goal.Prospectors:
      return `Own ${l.target} Prospectors`;
    case Goal.Chase:
      return `${intruders(l) === "traps" ? "Clear" : "Chase"} ${l.target} ${intruders(l)}`;
    case Goal.RaidLoss:
      return `Lose less than ${gems(l.target)} gems to raids`;
    case Goal.Trolls:
      return `Knock out ${l.target} troll${l.target > 1 ? "s" : ""}`;
    case Goal.WinWithHero:
      return "Hire a hero and win";
    default:
      return "Win the duel";
  }
}

/** A goal's words inside a sentence: "Knock out 1 troll" becomes "knock out 1 troll", "Own 6 Prospectors" keeps its Prospectors. */
export const inSentence = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** A level's second goal as a goal of its own, to word it like the first; null without one. */
export function secondGoal(l: { goal2?: Goal | typeof NoGoal; target2?: number; value2?: number; botAttacks: number }): { goal: Goal; target: number; value: number; botAttacks: number } | null {
  if (l.goal2 === undefined || l.goal2 === NoGoal) return null;
  return { goal: l.goal2, target: l.target2 ?? 0, value: l.value2 ?? 0, botAttacks: l.botAttacks };
}

/** One of a level's rules, for its chip (way A of mockups/level-rules.html): what helps, what hurts, what is closed, what is required. */
export interface Twist {
  kind: "bonus" | "malus" | "ban" | "must";
  text: string;
}

/** A multiplier in words: ×2, ÷2, or a change in percent. */
function times(bp: number): string {
  if (bp > NeutralBP && bp % NeutralBP === 0) return `×${bp / NeutralBP}`;
  if (bp < NeutralBP && NeutralBP % bp === 0) return `÷${NeutralBP / bp}`;
  return `${bp > NeutralBP ? "+" : "−"}${Math.round(Math.abs(bp - NeutralBP) / 100)}%`;
}

/** What a level's rules change from a plain duel, in chips; `stock` is the player's starting stock, to compare the bot's. */
export function twistsOf(r: LevelRules, stock: number): Twist[] {
  const out: Twist[] = [];
  if (r.you !== AnyRace) out.push({ kind: "must", text: `Play as ${raceName(r.you)}` });
  if (r.tapBP !== NeutralBP) out.push({ kind: r.tapBP > NeutralBP ? "bonus" : "malus", text: `Taps ${times(r.tapBP)}` });
  if (r.buildBP !== NeutralBP) out.push({ kind: r.buildBP < NeutralBP ? "bonus" : "malus", text: `Buildings ${times(r.buildBP)}` });
  if (r.prodBP !== NeutralBP) out.push({ kind: r.prodBP > NeutralBP ? "bonus" : "malus", text: `Production ${times(r.prodBP)}` });
  if (r.botProdBP !== NeutralBP) out.push({ kind: r.botProdBP < NeutralBP ? "bonus" : "malus", text: `Their production ${times(r.botProdBP)}` });
  if (r.botStock !== stock) out.push({ kind: r.botStock < stock ? "bonus" : "malus", text: `They start with ${gems(r.botStock)}` });
  if (r.flags & NoTap) out.push({ kind: "ban", text: "No tapping" });
  if (r.flags & NoChase) out.push({ kind: "ban", text: "No chasing by hand" });
  return out;
}

const twistIcon: Record<Twist["kind"], string> = { bonus: "▲", malus: "▼", ban: "⊘", must: "!" };

/** A level's rules as coloured chips; `mini` for the strip under the goal during the level. */
export function TwistChips({ twists, mini = false }: { twists: Twist[]; mini?: boolean }) {
  if (twists.length === 0) return null;
  return (
    <div className={mini ? "story-twists-mini" : "story-twists"}>
      {twists.map((x) => (
        <span key={x.text} className={`story-twist ${x.kind}`}>
          <i aria-hidden="true">{twistIcon[x.kind]}</i>
          {x.text}
        </span>
      ))}
    </div>
  );
}

/** How far the player is towards the goal, in words, during the level. */
export function goalProgress(c: MatchCampaign): string {
  switch (c.goal) {
    case Goal.HandMined:
      return `${gems(c.value)} / ${gems(c.target)}`;
    case Goal.RaidLoss:
      return `lost ${gems(c.value)} of ${gems(c.target)}`;
    case Goal.Win:
      return "";
    case Goal.WinWithHero:
      return c.value > 0 ? "hero hired" : "no hero yet";
    default:
      return `${c.value} / ${c.target}`;
  }
}

/** The rules of a level that differ from a normal match, in short words. */
function rulesOf(l: LevelDef): string[] {
  const out: string[] = [];
  const builds = [Building.Prospector, Building.MineShaft, Building.CrystalForge].filter((b) => l.open & bit(b));
  if (builds.length === 0) out.push("Tap only");
  else if (builds.length === 1) out.push("Prospectors only");
  if (l.open & bit(Building.Strongbox)) out.push("Strongboxes open");
  if (l.open & bit(Building.GuardPost)) out.push("Guard posts open");
  if (l.open & OpenHeroes) out.push("Heroes open");
  if (l.botAttacks === 0) out.push("They don't attack");
  else if (intruders(l) !== "intruders") out.push(intruders(l) === "rats" ? "They send rats" : intruders(l) === "traps" ? "They set traps" : "They raid");
  else out.push("They attack");
  if (l.attacks === 0) out.push("You can't attack");
  else if (l.attacks === bit(AttackKind.Trap)) out.push("Traps only for you");
  else out.push("You attack too");
  if (l.trolls > 0) out.push(l.trolls > 1 ? `${l.trolls} trolls` : "A troll");
  return out;
}

function raceName(race: number) {
  return races.find((r) => r.race === race)?.name ?? "";
}
const time = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Stars, filled up to n, out of `of`. */
export function Stars({ n, of = 3, className = "" }: { n: number; of?: number; className?: string }) {
  return (
    <span className={`stars ${className}`} aria-label={`${n} of ${of} stars`}>
      {Array.from({ length: of }, (_, i) => (
        <svg key={i} className={`star ${i < n ? "" : "off"}`} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 2.6l2.9 5.9 6.5.95-4.7 4.6 1.1 6.45L12 17.45 6.2 20.5l1.1-6.45-4.7-4.6 6.5-.95z" />
        </svg>
      ))}
    </span>
  );
}

type State = "done" | "current" | "locked";

export function StoryScreen({ session, race, nuggets, onBack, onOpen }: { session: Session; race: Race; nuggets: number | null; onBack: () => void; onOpen: (id: number) => void }) {
  const [view, setView] = useState<CampaignView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<LevelDef | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    session.server
      .campaign()
      .then(setView)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [session]);

  const stateOf = (l: LevelDef): State => (!view ? "locked" : (view.best[l.n - 1] ?? 0) > 0 ? "done" : l.n === 1 || (view.best[l.n - 2] ?? 0) > 0 ? "current" : "locked");
  const total = view ? view.best.reduce((a, b) => a + b, 0) : 0;

  const play = async (l: LevelDef) => {
    setBusy(true);
    setError(null);
    try {
      onOpen(await session.server.playLevel(l.n, race));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <div className="story">
      <CaveScene />
      <header className="story-top">
        <button className="story-round" onClick={onBack} aria-label="Back to the home page">
          ‹
        </button>
        <h1>Story</h1>
        {view && (
          <span className="story-pill stars-count">
            <Stars n={1} of={1} />
            {total}/{view.levels.length * 3}
          </span>
        )}
        {nuggets !== null && (
          <span className="story-pill">
            <Nugget size={18} />
            {nuggets.toLocaleString("en-US")}
          </span>
        )}
      </header>
      {error && <p className="card error-card">{error}</p>}
      {!view && !error && <p className="center">Opening the mine…</p>}
      {view && <Descent view={view} stateOf={stateOf} onLevel={setOpen} />}
      {open && view && (
        <LevelSheet level={open} view={view} state={stateOf(open)} race={race} busy={busy} onPlay={() => play(open)} onClose={() => setOpen(null)} />
      )}
    </div>
  );
}

/** The path down into the mine: a cave layer per chapter, the levels on a winding trail, the bosses on it. */
function Descent({ view, stateOf, onLevel }: { view: CampaignView; stateOf: (l: LevelDef) => State; onLevel: (l: LevelDef) => void }) {
  const world = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(360);
  useLayoutEffect(() => {
    const el = world.current;
    if (!el) return;
    const fit = () => setW(el.clientWidth || 360);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Where everything stands, in pixels from the top of the map.
  const xs = [0.5, 0.76, 0.5, 0.24];
  const pts: Array<{ l: LevelDef; x: number; y: number }> = [];
  const bands: Array<{ c: number; top: number; height: number; ledge: number }> = [];
  let y = 16;
  view.chapters.forEach((_, c) => {
    const top = y;
    const ledge = y + 10;
    y += 185;
    view.levels
      .filter((l) => l.chapter === c + 1)
      .forEach((l, i) => {
        const boss = l.title !== "";
        pts.push({ l, x: (boss ? 0.5 : xs[i % 4]!) * w, y });
        y += boss ? 150 : 116;
      });
    bands.push({ c, top, height: y - top, ledge });
  });
  const height = y + 30;

  // The current level comes into view when the map opens.
  const current = pts.find((p) => stateOf(p.l) === "current");
  useEffect(() => {
    document.getElementById(`story-level-${current?.l.n ?? 1}`)?.scrollIntoView({ block: "center" });
  }, [current?.l.n]);

  const chapterStars = (c: number) => view.levels.filter((l) => l.chapter === c + 1).reduce((s, l) => s + (view.best[l.n - 1] ?? 0), 0);
  const chapterOpen = (c: number) => view.levels.some((l) => l.chapter === c + 1 && stateOf(l) !== "locked");
  const chapterArt = ["gem", "rats", "troll"] as const;

  return (
    <div className="story-world" ref={world} style={{ height }}>
      {bands.map(({ c, top, height: h, ledge }) => (
        <div key={c} className={`story-band c${(c % 3) + 1}`} style={{ top, height: h }}>
          <div className={`story-ledge ${chapterOpen(c) ? "" : "locked"}`} style={{ top: ledge - top }}>
            <Art name={chapterArt[c % 3]!} size={50} />
            <span>
              <b>
                Chapter {c + 1} · {view.chapters[c]}
              </b>
              <small>{chapterOpen(c) ? `${view.levels.filter((l) => l.chapter === c + 1).length} levels` : "Clear the chapter above to open it"}</small>
            </span>
            <span className="story-ch-stars">
              <Stars n={1} of={1} /> {chapterStars(c)}/{view.levels.filter((l) => l.chapter === c + 1).length * 3}
            </span>
          </div>
        </div>
      ))}
      <svg className="story-trail" width={w} height={height} aria-hidden="true">
        {pts.slice(1).map((p, i) => {
          const a = pts[i]!, dy = (p.y - a.y) / 2;
          const d = `M${a.x} ${a.y} C${a.x} ${a.y + dy} ${p.x} ${p.y - dy} ${p.x} ${p.y}`;
          const on = stateOf(p.l) !== "locked";
          return (
            <g key={p.l.n}>
              <path d={d} fill="none" stroke="#000" strokeOpacity={0.35} strokeWidth={on ? 14 : 9} strokeLinecap="round" />
              <path d={d} fill="none" stroke={on ? "#ffd86b" : "rgba(201,183,230,.35)"} strokeWidth={on ? 8 : 5} strokeLinecap="round" strokeDasharray={on ? undefined : "2 12"} />
            </g>
          );
        })}
      </svg>
      {pts.map(({ l, x, y: py }) => {
        const s = stateOf(l);
        const boss = l.title !== "";
        return (
          <button
            key={l.n}
            id={`story-level-${l.n}`}
            className={`story-node ${s} ${boss ? "boss" : ""}`}
            style={{ left: x, top: py }}
            onClick={() => onLevel(l)}
            aria-label={`Level ${l.n}, ${l.name}${s === "locked" ? ", locked" : s === "done" ? `, ${view.best[l.n - 1]} stars` : ", open"}`}
          >
            {boss ? <RaceArt race={l.race} size={64} /> : s === "locked" ? <span className="lock">🔒</span> : l.n}
            {s === "done" && <Stars n={view.best[l.n - 1] ?? 0} className="story-node-stars" />}
            {boss && <span className="story-node-name">{l.name}</span>}
            {s === "current" && <span className="story-play-tag">Play</span>}
          </button>
        );
      })}
    </div>
  );
}

/** A level's sheet: what clears it, who it faces, the stars, the rules, and Play. */
function LevelSheet({ level: l, view, state, race, busy, onPlay, onClose }: { level: LevelDef; view: CampaignView; state: State; race: Race; busy: boolean; onPlay: () => void; onClose: () => void }) {
  const best = view.best[l.n - 1] ?? 0;
  const imposed = l.you !== undefined && l.you !== AnyRace;
  const second = secondGoal(l);
  const twists = twistsOf(l, l.stock).filter((x) => x.kind !== "must");
  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <section className="story-sheet" role="dialog" aria-labelledby="story-level-title">
        <button className="story-round story-close" onClick={onClose} aria-label="Close">
          ✕
        </button>
        <small className="story-kicker">
          Level {l.n} · Chapter {l.chapter}, {view.chapters[l.chapter - 1]}
          {l.title ? " · Boss" : ""}
        </small>
        <h2 id="story-level-title">{l.name}</h2>
        {l.line && <p className="story-line">{l.line}</p>}
        <div className="story-foe">
          <RaceArt race={l.race} size={52} />
          <span>
            <b>{raceName(l.race)}</b>
            <small>
              you play as {raceName(imposed ? l.you : race)}
              {imposed && <span className="story-lock">🔒 this level</span>}
            </small>
          </span>
          <span className={`story-chip bot${l.bot}`}>{botNames[l.bot]} bot</span>
        </div>
        <div className="story-goal">
          <small>To clear it</small>
          <b>{goalText(l)}</b>
          {second && (
            <div className="story-also">
              <em>AND</em> {goalText(second)}
            </div>
          )}
        </div>
        <div className="story-thresholds">
          {l.stars.map((g, i) => (
            <span key={i}>
              <Stars n={i + 1} of={i + 1} />
              {gems(g)}
            </span>
          ))}
        </div>
        <p className="story-hint">
          Stars: your hoard at the end; one star at least to clear it{best ? ` · your best: ${best} star${best > 1 ? "s" : ""}` : ""}
        </p>
        {twists.length > 0 && (
          <>
            <TwistChips twists={twists} />
            <div className="story-legend" aria-hidden="true">
              <span className="bonus">helps you</span>
              <span className="malus">against you</span>
              <span className="ban">closed</span>
            </div>
          </>
        )}
        <div className="story-rules">
          {rulesOf(l).map((r) => (
            <span key={r}>{r}</span>
          ))}
        </div>
        <div className="story-meta">
          <span>
            ⏱ <b>{time(l.seconds)}</b>
          </span>
          <span>
            First clear: <b>+{l.nuggets} nuggets</b>
            {l.title ? " and a title" : ""}
          </span>
        </div>
        <button className="story-big" disabled={state === "locked" || busy} onClick={onPlay}>
          {state === "locked" ? `Clear level ${l.n - 1} first` : busy ? "Calling the bot…" : state === "done" ? "Play again" : "Play"}
        </button>
        <p className="story-note">Story levels give stars and nuggets, not XP or Elo. {view.fromChain ? "Their settings are on Gno.land, in the campaign realm." : ""}</p>
      </section>
    </>
  );
}

/** The end of a story level, in the match screen: the stars, the hoard against the thresholds, the goal, what the first clear gave, and what next. */
export function LevelResultCard({ c, busy, onNext, onReplay, onMap }: { c: MatchCampaign; busy: boolean; onNext: () => void; onReplay: () => void; onMap: () => void }) {
  const r = c.result;
  if (!r) return <p className="center">Counting your stars…</p>;
  const top = c.stars[2] * 1.2;
  const pos = (v: number) => `${Math.min(100, (100 * v) / top)}%`;
  return (
    <section className="story-result" aria-label="Level result">
      <h2 className={r.cleared ? "" : "miss"}>{r.cleared ? `Level ${c.level} cleared!` : "Not yet!"}</h2>
      <p className="story-sub">{c.name}</p>
      <Stars n={r.stars} className="story-result-stars" />
      <div className="story-meter" aria-label={`Your hoard: ${gems(r.hoard)} gems`}>
        <i style={{ width: pos(r.hoard) }} />
        {c.stars.map((g, i) => (
          <span key={i} style={{ left: pos(g) }}>
            <Stars n={i + 1} of={i + 1} />
            <em>{gems(g)}</em>
          </span>
        ))}
      </div>
      <p className="story-sub">
        Your hoard: <b>{gems(r.hoard)} gems</b>
      </p>
      <div className={`story-goal-line ${r.cleared ? "ok" : "miss"}`}>
        {r.cleared ? "✓" : "✗"} {goalText(c)}
        {c.goal !== Goal.Win && c.goal !== Goal.WinWithHero ? ` · ${goalProgress({ ...c, value: r.value })}` : ""}
      </div>
      {secondGoal(c) && (
        <div className={`story-goal-line ${r.cleared ? "ok" : "miss"}`}>
          and {inSentence(goalText(secondGoal(c)!))}
          {c.goal2 !== Goal.Win ? ` · ${goalProgress({ ...c, ...secondGoal({ ...c, value2: r.value2 ?? 0 })! })}` : ""}
        </div>
      )}
      {r.first ? (
        <div className="story-reward">
          {(r.nuggets ?? 0) > 0 && (
            <span className="story-pill">
              <Nugget size={18} />+{r.nuggets}
            </span>
          )}
          {r.title && <span className="story-title-chip">New title! Wear it from your card.</span>}
        </div>
      ) : (
        r.best !== undefined && r.best > 0 && <p className="story-sub">Best: {r.best} star{r.best > 1 ? "s" : ""}</p>
      )}
      <div className="story-buttons">
        {r.cleared && r.next ? (
          <button className="story-big wide" disabled={busy} onClick={onNext}>
            Next level
          </button>
        ) : (
          <button className="story-big wide" disabled={busy} onClick={onReplay}>
            {r.cleared ? "Play again" : "Try again"}
          </button>
        )}
        {r.cleared && r.next ? (
          <button className="story-big ghost" disabled={busy} onClick={onReplay}>
            Replay
          </button>
        ) : null}
        <button className={`story-big ghost ${r.cleared && r.next ? "" : "wide"}`} onClick={onMap}>
          The map
        </button>
      </div>
    </section>
  );
}
