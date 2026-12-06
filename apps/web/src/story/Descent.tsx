import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { CampaignView, LevelDef } from "@kingofthemine/core";
import { Art } from "../ui/Art.tsx";
import { RaceArt } from "../ui/RaceArt.tsx";
import { descentLayout } from "./descentLayout.ts";
import { levelState, type LevelState } from "./goals.ts";
import { Stars } from "./Stars.tsx";

const chapterArt = ["gem", "rats", "troll"] as const;

/** A level's button for screen readers: its number, its name, and where it stands. */
function levelLabel(view: CampaignView, level: LevelDef, state: LevelState): string {
  const name = `Level ${level.n}, ${level.name}`;
  if (state === "locked") return `${name}, locked`;
  if (state === "done") return `${name}, ${view.best[level.n - 1]} stars`;
  return `${name}, open`;
}

/** The path down into the mine: a cave layer per chapter, the levels on a winding trail, the bosses on it. */
export function Descent({ view, onLevel }: { view: CampaignView; onLevel: (level: LevelDef) => void }) {
  const world = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(360);
  useLayoutEffect(() => {
    const el = world.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth || 360);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { points, bands, height } = descentLayout(view, width);

  // The current level comes into view when the map opens.
  const current = points.find((point) => levelState(view, point.level) === "current");
  useEffect(() => {
    document.getElementById(`story-level-${current?.level.n ?? 1}`)?.scrollIntoView({ block: "center" });
  }, [current?.level.n]);

  const levelsOf = (chapter: number) => view.levels.filter((level) => level.chapter === chapter + 1);
  const chapterStars = (chapter: number) =>
    levelsOf(chapter).reduce((sum, level) => sum + (view.best[level.n - 1] ?? 0), 0);
  const chapterOpen = (chapter: number) => levelsOf(chapter).some((level) => levelState(view, level) !== "locked");

  return (
    <div className="story-world" ref={world} style={{ height }}>
      {bands.map(({ chapter, top, height: bandHeight, ledge }) => (
        <div key={chapter} className={`story-band c${(chapter % 3) + 1}`} style={{ top, height: bandHeight }}>
          <div className={`story-ledge ${chapterOpen(chapter) ? "" : "locked"}`} style={{ top: ledge - top }}>
            <Art name={chapterArt[chapter % 3] ?? "gem"} size={50} />
            <span>
              <b>
                Chapter {chapter + 1} · {view.chapters[chapter]}
              </b>
              <small>
                {chapterOpen(chapter) ? `${levelsOf(chapter).length} levels` : "Clear the chapter above to open it"}
              </small>
            </span>
            <span className="story-ch-stars">
              <Stars filled={1} of={1} /> {chapterStars(chapter)}/{levelsOf(chapter).length * 3}
            </span>
          </div>
        </div>
      ))}
      <svg className="story-trail" width={width} height={height} aria-hidden="true">
        {points.slice(1).map((to, i) => {
          const from = points[i] ?? to;
          const dy = (to.y - from.y) / 2;
          const curve = `M${from.x} ${from.y} C${from.x} ${from.y + dy} ${to.x} ${to.y - dy} ${to.x} ${to.y}`;
          const on = levelState(view, to.level) !== "locked";
          return (
            <g key={to.level.n}>
              <path
                d={curve}
                fill="none"
                stroke="#000"
                strokeOpacity={0.35}
                strokeWidth={on ? 14 : 9}
                strokeLinecap="round"
              />
              <path
                d={curve}
                fill="none"
                stroke={on ? "#ffd86b" : "rgba(201,183,230,.35)"}
                strokeWidth={on ? 8 : 5}
                strokeLinecap="round"
                strokeDasharray={on ? undefined : "2 12"}
              />
            </g>
          );
        })}
      </svg>
      {points.map(({ level, x, y }) => (
        <LevelNode key={level.n} view={view} level={level} x={x} y={y} onLevel={onLevel} />
      ))}
    </div>
  );
}

/** A level on the trail: its number, a lock, or the boss's race; its stars once done. */
function LevelNode({
  view,
  level,
  x,
  y,
  onLevel,
}: {
  view: CampaignView;
  level: LevelDef;
  x: number;
  y: number;
  onLevel: (level: LevelDef) => void;
}) {
  const state = levelState(view, level);
  const boss = level.title !== "";
  let face: ReactNode = level.n;
  if (boss) face = <RaceArt race={level.race} size={64} />;
  else if (state === "locked") face = <span className="lock">🔒</span>;
  return (
    <button
      type="button"
      id={`story-level-${level.n}`}
      className={`story-node ${state} ${boss ? "boss" : ""}`}
      style={{ left: x, top: y }}
      onClick={() => onLevel(level)}
      aria-label={levelLabel(view, level, state)}
    >
      {face}
      {state === "done" && <Stars filled={view.best[level.n - 1] ?? 0} className="story-node-stars" />}
      {boss && <span className="story-node-name">{level.name}</span>}
      {state === "current" && <span className="story-play-tag">Play</span>}
    </button>
  );
}
