import { useEffect, useRef, useState } from "react";
import { artDataUrl, type LogEntry, type MatchView } from "@clickerwars/core";
import { gems, perSecond } from "./names.ts";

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

  const float = (x: number, y: number, text: string, tone: Floater["tone"]) => {
    const f = { id: nextId.current++, x, y, text, tone };
    setFloaters((list) => [...list, f]);
    setTimeout(() => setFloaters((list) => list.filter((g) => g.id !== f.id)), 1000);
  };

  // What lands on me or pays me floats up from the crystal.
  useEffect(() => {
    const log = view.log ?? [];
    const key = (l: LogEntry) => `${l.at}/${l.what}/${l.from}/${l.to}/${l.amount}`;
    if (!seenLog.current) {
      seenLog.current = new Set(log.map(key));
      return;
    }
    for (const l of log) {
      const k = key(l);
      if (seenLog.current.has(k)) continue;
      seenLog.current.add(k);
      if (l.what === "raid_escaped" && l.to === mySeat) float(50, 30, `−${gems(l.amount)}`, "loss");
      else if (l.what === "raid_escaped" && l.from === mySeat) float(50, 30, `+${gems(l.amount)}`, "gain");
      else if (l.what === "rats" && l.to === mySeat) float(50, 30, `−${perSecond(l.amount)}`, "loss");
      else if (l.what === "rats" && l.from === mySeat) float(50, 30, `+${perSecond(l.amount)}`, "gain");
      else if (l.what === "trap" && l.to === mySeat) float(50, 30, `−${perSecond(l.amount)}`, "loss");
      else if (l.what === "raid_blocked" && l.to === mySeat) float(50, 30, "Safe!", "good");
      else if (l.what === "returned" && l.to === mySeat) float(50, 30, "Sent back!", "good");
      else if (l.what === "hunt" && l.from === mySeat) float(50, 30, "Hunted!", "good");
    }
  }, [view.log, mySeat]);

  // A few small gems burst out of the tap.
  const burst = (x: number, y: number) => {
    const made: Spark[] = [];
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = 45 + Math.random() * 45;
      made.push({ id: nextId.current++, x, y, dx: Math.cos(a) * d, dy: Math.sin(a) * d - 20 });
    }
    setSparks((list) => [...list.slice(-24), ...made]);
    const ids = new Set(made.map((m) => m.id));
    setTimeout(() => setSparks((list) => list.filter((p) => !ids.has(p.id))), 650);
  };

  // The countdown: from the moment the start is known, then "Go!" for a second.
  const startsIn = view.startAt - t;
  const counting = view.status === "starting" || (view.status === "running" && startsIn > -1);
  const countFrom = useRef(0);
  if (view.status === "starting") countFrom.current = Math.max(countFrom.current, startsIn);
  const n = Math.ceil(startsIn);

  const open = !!onMine;
  const hint = open
    ? `Tap the crystal · +${gems(gain, 1)} per tap`
    : view.status === "ended"
      ? `${view.forfeitTeam >= 0 ? "Game over!" : "Time is up!"} Counting the gems…`
      : view.status === "starting"
        ? "Get ready to tap!"
        : "The mine opens when the match starts";
  return (
    <div className="crystal-zone" ref={zone}>
      <div className="crystal-stock">
        {gems(stock)} <span aria-hidden="true">💎</span>
      </div>
      <div className="crystal-stage">
        <button
          className={`crystal ${open ? "open" : counting ? "waking" : "closed"}`}
          aria-label={open ? "Mine gems" : "The mine opens when the match starts"}
          aria-disabled={!open}
          onPointerDown={(e) => {
            if (!onMine) return;
            setHits((n) => n + 1);
            const r = zone.current?.getBoundingClientRect();
            // Clicks above the rate limit are simply not counted.
            if (onMine() && r) {
              float(((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100, `+${gems(gain, 1)}`, "gain");
              burst(e.clientX - r.left, e.clientY - r.top);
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
                strokeDashoffset={100 - 100 * Math.max(0, Math.min(1, countFrom.current > 0 ? startsIn / countFrom.current : 0))}
              />
            </svg>
            <span key={n > 0 ? n : "go"} className={`countdown-number ${n > 0 ? "" : "go"}`}>
              {n > 0 ? n : "Go!"}
            </span>
          </div>
        )}
        {view.status === "ended" && <div className="times-up">{view.forfeitTeam >= 0 ? "Game over!" : "Time's up!"}</div>}
      </div>
      <div className="crystal-hint">{hint}</div>
      {sparks.map((p) => (
        <img
          key={p.id}
          className="spark"
          src={artDataUrl("gem")}
          alt=""
          style={{ left: p.x, top: p.y, ["--dx" as string]: `${p.dx}px`, ["--dy" as string]: `${p.dy}px` }}
        />
      ))}
      {floaters.map((f) => (
        <span key={f.id} className={`floater ${f.tone}`} style={{ left: `${f.x}%`, top: `${f.y}%` }}>
          {f.text}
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
        <polygon points={`${top} ${right} ${br} ${bm}`} fill="#5b2fa0" stroke="#160f24" strokeWidth="5" strokeLinejoin="round" />
        <polygon points={`${top} ${left} ${bl} ${bm}`} fill="#8f5bd6" stroke="#160f24" strokeWidth="5" strokeLinejoin="round" />
        <polygon points={`${top} ${x - w * 0.35},${y + h * 0.3} ${x - w * 0.3},${y + h * 0.85}`} fill="#b48cff" opacity="0.9" />
      </g>
    );
  };
  return (
    <svg viewBox="0 0 200 200" aria-hidden="true">
      {prism(58, 92, 22, 82)}
      {prism(146, 98, 20, 76)}
      {prism(100, 18, 34, 156)}
      <path d="M38 172 Q100 150 162 172 L150 192 L50 192 Z" fill="#2a1c40" stroke="#160f24" strokeWidth="5" strokeLinejoin="round" />
      <g fill="#fff">
        <path d="M150 40 l4 10 l10 4 l-10 4 l-4 10 l-4 -10 l-10 -4 l10 -4 z" />
        <path d="M40 70 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3 z" opacity="0.8" />
      </g>
    </svg>
  );
}
