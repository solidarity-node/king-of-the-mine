import { useCallback, useEffect, useRef, useState } from "react";
import { artDataUrl, type LogEntry, type MatchView } from "@kingofthemine/core";
import { gems, perSecond } from "../lib/names.ts";

// The giant crystal in the middle of the match screen: tap it to mine.
// Numbers float up from it at each tap, and when an attack lands on you or
// pays you. Before the start, the countdown turns around it; at the end,
// "Time's up!" is stamped on it.

interface Spark {
  id: number;
  x: number; // px in the zone
  y: number;
  dx: number;
  dy: number;
}

interface Floater {
  id: number;
  x: number; // % of the zone
  y: number;
  text: string;
  tone: "gain" | "loss" | "good";
}

/** The crystal while its mine opens, is open, or is closed. */
function crystalState(open: boolean, counting: boolean): "open" | "waking" | "closed" {
  if (open) return "open";
  return counting ? "waking" : "closed";
}

/** The line under the crystal: how much a tap gives, or why the mine is closed. */
function crystalHint(view: MatchView, open: boolean, gain: number): string {
  if (open) return `Tap the crystal · +${gems(gain, 1)} per tap`;
  if (view.status === "ended") return `${view.forfeitTeam >= 0 ? "Game over!" : "Time is up!"} Counting the gems…`;
  if (view.status === "starting") return "Get ready to tap!";
  return "The mine opens when the match starts";
}

export function Crystal(props: {
  view: MatchView;
  /** Estimated server time. */
  t: number;
  mySeat: number;
  /** My stock as displayed, including clicks not read back yet. */
  stock: number;
  /** What one click yields, in MG. */
  gain: number;
  /** Registers a click, false when above the rate limit; absent while the mine is closed. */
  onMine?: () => boolean;
}) {
  const { view, t, mySeat, stock, gain, onMine } = props;
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [hits, setHits] = useState(0);
  const [sparks, setSparks] = useState<Spark[]>([]);
  const nextId = useRef(0);
  const seenLog = useRef<Set<string> | null>(null);
  const zone = useRef<HTMLDivElement>(null);

  const float = useCallback((x: number, y: number, text: string, tone: Floater["tone"]) => {
    const floater = { id: nextId.current++, x, y, text, tone };
    setFloaters((list) => [...list, floater]);
    setTimeout(() => setFloaters((list) => list.filter((other) => other.id !== floater.id)), 1000);
  }, []);

  // What lands on me or pays me floats up from the crystal.
  useEffect(() => {
    const log = view.log ?? [];
    const key = (entry: LogEntry) => `${entry.at}/${entry.what}/${entry.from}/${entry.to}/${entry.amount}`;
    if (!seenLog.current) {
      seenLog.current = new Set(log.map(key));
      return;
    }
    for (const entry of log) {
      const id = key(entry);
      if (seenLog.current.has(id)) continue;
      seenLog.current.add(id);
      if (entry.what === "raid_escaped" && entry.to === mySeat) float(50, 30, `−${gems(entry.amount)}`, "loss");
      else if (entry.what === "raid_escaped" && entry.from === mySeat) float(50, 30, `+${gems(entry.amount)}`, "gain");
      else if (entry.what === "rats" && entry.to === mySeat) float(50, 30, `−${perSecond(entry.amount)}`, "loss");
      else if (entry.what === "rats" && entry.from === mySeat) float(50, 30, `+${perSecond(entry.amount)}`, "gain");
      else if (entry.what === "trap" && entry.to === mySeat) float(50, 30, `−${perSecond(entry.amount)}`, "loss");
      else if (entry.what === "raid_blocked" && entry.to === mySeat) float(50, 30, "Safe!", "good");
      else if (entry.what === "returned" && entry.to === mySeat) float(50, 30, "Sent back!", "good");
      else if (entry.what === "hunt" && entry.from === mySeat) float(50, 30, "Hunted!", "good");
    }
  }, [view.log, mySeat, float]);

  // A few small gems burst out of the tap.
  const burst = (x: number, y: number) => {
    const made: Spark[] = [];
    for (let i = 0; i < 6; i++) {
      const angle = Math.random() * Math.PI * 2;
      const distance = 45 + Math.random() * 45;
      made.push({ id: nextId.current++, x, y, dx: Math.cos(angle) * distance, dy: Math.sin(angle) * distance - 20 });
    }
    setSparks((list) => [...list.slice(-24), ...made]);
    const ids = new Set(made.map((spark) => spark.id));
    setTimeout(() => setSparks((list) => list.filter((spark) => !ids.has(spark.id))), 650);
  };

  // The countdown: from the moment the start is known, then "Go!" for a second.
  const startsIn = view.startAt - t;
  const counting = view.status === "starting" || (view.status === "running" && startsIn > -1);
  const countFrom = useRef(0);
  if (view.status === "starting") countFrom.current = Math.max(countFrom.current, startsIn);
  const secondsToGo = Math.ceil(startsIn);

  const open = !!onMine;
  return (
    <div className="crystal-zone" ref={zone}>
      <div className="crystal-stock">
        {gems(stock)} <span aria-hidden="true">💎</span>
      </div>
      <div className="crystal-stage">
        <button
          type="button"
          className={`crystal ${crystalState(open, counting)}`}
          aria-label={open ? "Mine gems" : "The mine opens when the match starts"}
          aria-disabled={!open}
          onPointerDown={(e) => {
            if (!onMine) return;
            setHits((hits) => hits + 1);
            const rect = zone.current?.getBoundingClientRect();
            // Clicks above the rate limit are simply not counted.
            if (onMine() && rect) {
              float(
                ((e.clientX - rect.left) / rect.width) * 100,
                ((e.clientY - rect.top) / rect.height) * 100,
                `+${gems(gain, 1)}`,
                "gain",
              );
              burst(e.clientX - rect.left, e.clientY - rect.top);
            }
          }}
        >
          <CrystalCluster key={hits} />
        </button>
        {counting && (
          <div className="countdown" role="timer" aria-live="assertive">
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <circle className="countdown-track" cx="50" cy="50" r="46" />
              <circle
                className="countdown-ring"
                cx="50"
                cy="50"
                r="46"
                pathLength="100"
                strokeDasharray="100"
                strokeDashoffset={
                  100 - 100 * Math.max(0, Math.min(1, countFrom.current > 0 ? startsIn / countFrom.current : 0))
                }
              />
            </svg>
            <span
              key={secondsToGo > 0 ? secondsToGo : "go"}
              className={`countdown-number ${secondsToGo > 0 ? "" : "go"}`}
            >
              {secondsToGo > 0 ? secondsToGo : "Go!"}
            </span>
          </div>
        )}
        {view.status === "ended" && (
          <div className="times-up">{view.forfeitTeam >= 0 ? "Game over!" : "Time's up!"}</div>
        )}
      </div>
      <div className="crystal-hint">{crystalHint(view, open, gain)}</div>
      {sparks.map((spark) => (
        <img
          key={spark.id}
          className="spark"
          src={artDataUrl("gem")}
          alt=""
          style={{
            left: spark.x,
            top: spark.y,
            ["--dx" as string]: `${spark.dx}px`,
            ["--dy" as string]: `${spark.dy}px`,
          }}
        />
      ))}
      {floaters.map((floater) => (
        <span
          key={floater.id}
          className={`floater ${floater.tone}`}
          style={{ left: `${floater.x}%`, top: `${floater.y}%` }}
        >
          {floater.text}
        </span>
      ))}
    </div>
  );
}

/** A cluster of three faceted crystals on a rock, with two sparkles. */
function CrystalCluster() {
  const prism = (x: number, y: number, w: number, h: number) => {
    const top = `${x},${y}`;
    const left = `${x - w},${y + h * 0.28}`;
    const right = `${x + w},${y + h * 0.28}`;
    const bl = `${x - w * 0.8},${y + h}`;
    const br = `${x + w * 0.8},${y + h}`;
    const bm = `${x},${y + h}`;
    return (
      <g>
        <polygon
          points={`${top} ${right} ${br} ${bm}`}
          fill="#5b2fa0"
          stroke="#160f24"
          strokeWidth="5"
          strokeLinejoin="round"
        />
        <polygon
          points={`${top} ${left} ${bl} ${bm}`}
          fill="#8f5bd6"
          stroke="#160f24"
          strokeWidth="5"
          strokeLinejoin="round"
        />
        <polygon
          points={`${top} ${x - w * 0.35},${y + h * 0.3} ${x - w * 0.3},${y + h * 0.85}`}
          fill="#b48cff"
          opacity="0.9"
        />
      </g>
    );
  };
  return (
    <svg viewBox="0 0 200 200" aria-hidden="true">
      {prism(58, 92, 22, 82)}
      {prism(146, 98, 20, 76)}
      {prism(100, 18, 34, 156)}
      <path
        d="M38 172 Q100 150 162 172 L150 192 L50 192 Z"
        fill="#2a1c40"
        stroke="#160f24"
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <g fill="#fff">
        <path d="M150 40 l4 10 l10 4 l-10 4 l-4 10 l-4 -10 l-10 -4 l10 -4 z" />
        <path d="M40 70 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3 z" opacity="0.8" />
      </g>
    </svg>
  );
}
