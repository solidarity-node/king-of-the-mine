import { useEffect, useRef, useState } from "react";
import {
  AttackKind,
  Building,
  artDataUrl,
  heroActive,
  heroArt,
  heroName,
  heroes,
  raceArt,
  stockAt,
  type ArtName,
  type LogEntry,
  type MatchView,
  type SeatView,
} from "@clickerwars/core";
import { gems, perSecond, seconds } from "./names.ts";

// The battlefield: your mine on the left, an opponent's on the right, both
// cut open, with the attacks crossing the tunnel between them. A read-only
// view, folded under the crystal on the match screen. Everything is
// drawn from the match as the realm computed it, in a 1000 × 460 SVG.

const W = 1000;
const H = 460;
const MY_DOOR = 400;
const THEIR_DOOR = 600;
const TUNNEL_Y = 222;
// The gem piles, on each side's surface.
const MY_PILE = 300;
const THEIR_PILE = 700;

const ROWS: Array<{ building: Building; y: number; name: string; art: ArtName }> = [
  { building: Building.Prospector, y: 262, name: "Prospector", art: "prospector" },
  { building: Building.MineShaft, y: 324, name: "Mine Shaft", art: "mine-shaft" },
  { building: Building.CrystalForge, y: 386, name: "Crystal Forge", art: "crystal-forge" },
];

interface Floater {
  id: number;
  x: number; // in SVG units
  y: number;
  text: string;
  tone: "gain" | "loss" | "good";
}

function Img({ name, x, y, size }: { name: ArtName; x: number; y: number; size: number }) {
  return <image href={artDataUrl(name)} x={x} y={y} width={size} height={size} />;
}

export function Battlefield(props: {
  view: MatchView;
  me: SeatView;
  opponent: SeatView | null;
  t: number;
  /** My stock as displayed, including clicks not read back yet. */
  myStock: number;
}) {
  const { view, me, opponent, t, myStock } = props;
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const nextId = useRef(0);
  const seenLog = useRef<Set<string> | null>(null);

  const float = (x: number, y: number, text: string, tone: Floater["tone"]) => {
    const f = { id: nextId.current++, x, y, text, tone };
    setFloaters((list) => [...list, f]);
    setTimeout(() => setFloaters((list) => list.filter((g) => g.id !== f.id)), 1000);
  };

  // Turn new journal entries into floating numbers over the right mine.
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
      const pileX = (seat: number) => (seat === me.seat ? MY_PILE : THEIR_PILE);
      if (l.what === "raid") {
        float(pileX(l.to), 110, `−${gems(l.amount)}`, "loss");
        float(pileX(l.from), 110, `+${gems(l.amount)}`, "gain");
      } else if (l.what === "rats") {
        float(pileX(l.to), 250, `−${perSecond(l.amount)}`, "loss");
      } else if (l.what === "rats_blocked") {
        float(pileX(l.to), 250, "Rats caught!", "good");
      } else if (l.what === "raid_blocked") {
        float(pileX(l.to), 110, "Safe!", "good");
      } else if (l.what === "returned") {
        float(pileX(l.to), 110, "Sent back!", "good");
      } else if (l.what === "hunt") {
        float(pileX(l.from), 250, "Rats hunted!", "good");
      }
    }
  }, [view.log, me.seat]);

  const running = view.status === "running";
  const sides: Array<{ seat: SeatView; left: boolean; stock: number }> = [{ seat: me, left: true, stock: myStock }];
  if (opponent) sides.push({ seat: opponent, left: false, stock: stockAt(view, opponent, t) });

  return (
    <div className="battlefield">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Your mine on the left, your opponent's on the right, attacks crossing the tunnel">
        <path d="M0 170 C 60 60, 160 50, 220 105 C 270 45, 360 80, 400 170 Z" fill="#7fcf9c" stroke="#231a2e" strokeWidth="3" />
        <path d="M1000 170 C 940 60, 840 50, 780 105 C 730 45, 640 80, 600 170 Z" fill="#7fcf9c" stroke="#231a2e" strokeWidth="3" />
        <rect x="0" y="170" width="400" height="285" rx="14" fill="#e3d2b6" stroke="#231a2e" strokeWidth="3" />
        <rect x="600" y="170" width="400" height="285" rx="14" fill="#f0d0c4" stroke="#231a2e" strokeWidth="3" />
        <rect x="400" y="170" width="200" height="285" fill="#cdb894" />
        <rect x="392" y="196" width="216" height="52" rx="10" fill="#3a2f45" stroke="#231a2e" strokeWidth="3" />
        <path d="M430 222 h140" stroke="#6b5c7a" strokeWidth="3" strokeDasharray="10 10" />
        <text x="200" y="196" textAnchor="middle" fontWeight="900" fontSize="20" fill="#5b2fa0">
          Your mine
        </text>
        <text x="800" y="196" textAnchor="middle" fontWeight="900" fontSize="20" fill="#b03a2e">
          {opponent ? `${opponent.name || `Player #${opponent.playerId}`}'s mine` : "Opponent"}
        </text>

        {sides.map(({ seat, left, stock }) => (
          <g key={seat.seat}>
            <Rows seat={seat} left={left} t={t} />
            <Heroes seat={seat} left={left} t={t} />
            <Surface seat={seat} left={left} stock={stock} t={t} running={running} />
          </g>
        ))}

        {(view.incoming ?? [])
          .filter((a) => a.to === me.seat || (opponent && a.to === opponent.seat && a.from === me.seat))
          .map((a) => {
            const p = Math.min(1, Math.max(0, (t - a.launchedAt) / Math.max(1, a.arriveAt - a.launchedAt)));
            const fromMe = a.from === me.seat;
            const x = fromMe ? MY_DOOR + 30 + (THEIR_DOOR - MY_DOOR - 60) * p : THEIR_DOOR - 30 - (THEIR_DOOR - MY_DOOR - 60) * p;
            const art: ArtName = a.kind === AttackKind.Rats ? "rats" : "raid";
            return (
              <g key={a.id}>
                <g transform={fromMe ? undefined : `translate(${2 * x} 0) scale(-1 1)`}>
                  <Img name={art} x={x - 24} y={TUNNEL_Y - 24} size={48} />
                </g>
                <rect x={x - 50} y={140} width={100} height={28} rx={14} fill={fromMe ? "#3bb37f" : "#e05a4f"} stroke="#231a2e" strokeWidth="2" />
                <text x={x} y={159} textAnchor="middle" fontWeight="900" fontSize="14" fill="#fff">
                  {a.kind === AttackKind.Rats ? "Rats" : "Raid"} {seconds(a.arriveAt - t)}
                </text>
              </g>
            );
          })}
      </svg>
      {floaters.map((f) => (
        <span key={f.id} className={`floater ${f.tone}`} style={{ left: `${(f.x / W) * 100}%`, top: `${(f.y / H) * 100}%` }}>
          {f.text}
        </span>
      ))}
    </div>
  );
}

function Rows({ seat, left, t }: { seat: SeatView; left: boolean; t: number }) {
  const x0 = left ? 16 : 616;
  const ratsDelta = seat.effects.filter((e) => e.delta < 0 && e.start <= t && t < e.end).reduce((n, e) => n + e.delta, 0);
  return (
    <g>
      {ROWS.map((row) => {
        const n = seat.buildings[row.building] ?? 0;
        const shown = Math.min(n, 4);
        return (
          <g key={row.building}>
            <rect x={x0} y={row.y - 6} width={368} height={56} rx={12} fill={left ? "#c9b08e" : "#e2b3a5"} stroke="#231a2e" strokeWidth="2" />
            {Array.from({ length: shown }, (_, i) => (
              <Img key={i} name={row.art} x={left ? x0 + 8 + i * 48 : x0 + 368 - 52 - i * 48} y={row.y - 2} size={44} />
            ))}
            <text
              x={left ? x0 + 362 : x0 + 6}
              y={row.y + ((seat.milestone[row.building] ?? 1) > 1 ? 24 : 30)}
              textAnchor={left ? "end" : "start"}
              fontWeight="800"
              fontSize="15"
              fill="#231a2e"
              opacity={n ? 1 : 0.55}
            >
              {n ? `${row.name} ×${n}` : `No ${row.name.toLowerCase()} yet`}
            </text>
            {(seat.milestone[row.building] ?? 1) > 1 && (
              <text x={left ? x0 + 362 : x0 + 6} y={row.y + 45} textAnchor={left ? "end" : "start"} fontWeight="900" fontSize="12" fill="#5b2fa0">
                output ×{seat.milestone[row.building]}
              </text>
            )}
          </g>
        );
      })}
      {ratsDelta < 0 && (
        <g>
          <Img name="rats" x={left ? x0 + 290 : x0 + 30} y={ROWS[0]!.y - 30} size={44} />
          <rect x={left ? x0 + 282 : x0 + 22} y={ROWS[0]!.y - 44} width={64} height={20} rx={10} fill="#e05a4f" stroke="#231a2e" strokeWidth="2" />
          <text x={left ? x0 + 314 : x0 + 54} y={ROWS[0]!.y - 29} textAnchor="middle" fontWeight="900" fontSize="12" fill="#fff">
            {(ratsDelta / 1000).toFixed(1)}/s
          </text>
        </g>
      )}
    </g>
  );
}

/** The hired heroes in the mine's entrance, with a ring for their active:
 * gold while it runs, green when ready, grey while it recharges. */
function Heroes({ seat, left, t }: { seat: SeatView; left: boolean; t: number }) {
  const hired = heroes.filter((h) => (seat.heroes[h]?.level ?? 0) > 0);
  const r = 21;
  const ring = 2 * Math.PI * (r + 3);
  return (
    <g>
      {hired.map((h, i) => {
        const v = seat.heroes[h]!;
        const cx = left ? 38 + i * 44 : W - 38 - i * 44;
        const cy = TUNNEL_Y;
        const wait = Math.max(0, v.readyAt - t);
        const share = v.cooldown > 0 ? 1 - Math.min(1, wait / v.cooldown) : 1;
        const running = v.until > t;
        const state = running ? `${heroActive[h]} running` : wait > 0 ? `${heroActive[h]} in ${seconds(wait)}` : `${heroActive[h]} ready`;
        return (
          <g key={h}>
            <title>{`${heroName[h]}, level ${v.level}: ${state}`}</title>
            <circle cx={cx} cy={cy} r={r} fill="#fffaf2" stroke="#231a2e" strokeWidth="2" />
            <Img name={heroArt[h]} x={cx - 17} y={cy - 17} size={34} />
            <circle
              cx={cx}
              cy={cy}
              r={r + 3}
              fill="none"
              stroke={running ? "#f2c14e" : share >= 1 ? "#3bb37f" : "#9a8fa3"}
              strokeWidth="4"
              strokeDasharray={`${share * ring} ${ring}`}
              transform={`rotate(-90 ${cx} ${cy})`}
            />
            <circle cx={cx + 15} cy={cy + 15} r={8} fill="#5b2fa0" stroke="#231a2e" strokeWidth="1.5" />
            <text x={cx + 15} y={cy + 19} textAnchor="middle" fontWeight="900" fontSize="11" fill="#fff">
              {v.level}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function Surface(props: {
  seat: SeatView;
  left: boolean;
  stock: number;
  t: number;
  running: boolean;
}) {
  const { seat, left, stock, t } = props;
  const door = left ? MY_DOOR : THEIR_DOOR;
  const pileX = left ? MY_PILE : THEIR_PILE;
  const race = raceArt[seat.race as keyof typeof raceArt];
  const pieces = Math.max(1, Math.min(15, Math.ceil(stock / 70_000)));
  const gemsInPile: Array<[number, number]> = [];
  for (let row = 0, i = 0; i < pieces; row++) {
    const inRow = Math.max(1, 5 - row);
    for (let j = 0; j < inRow && i < pieces; j++, i++) gemsInPile.push([pileX - inRow * 13 + j * 26, 136 - row * 18]);
  }
  return (
    <g>
      {race && <Img name={race} x={left ? 120 : 816} y={58} size={64} />}
      <text x={left ? 152 : 848} y={52} textAnchor="middle" fontWeight="800" fontSize="14" fill="#231a2e">
        {perSecond(props.running ? seat.rate : 0)}
      </text>
        <g>
          {gemsInPile.map(([x, y], i) => (
            <Img key={i} name="gem" x={x} y={y} size={26} />
          ))}
          <rect x={pileX - 56} y={42} width={112} height={28} rx={14} fill="#fffaf2" stroke="#231a2e" strokeWidth="2" />
          <text x={pileX} y={61} textAnchor="middle" fontWeight="900" fontSize="16" fill="#231a2e">
            {gems(stock)} 💎
          </text>
        </g>
      {(seat.buildings[Building.Strongbox] ?? 0) > 0 && (
        <g>
          <Img name="strongbox" x={left ? 192 : 751} y={118} size={44} />
          <text x={left ? 214 : 773} y={112} textAnchor="middle" fontWeight="800" fontSize="12" fill="#231a2e">
            {Math.round(seat.protection / 100)} % safe
          </text>
        </g>
      )}
      <circle cx={door} cy={TUNNEL_Y} r={28} fill="#a86b3c" stroke="#231a2e" strokeWidth="3" />
      {t < seat.hideUntil && (
        <g>
          <Img name="hide" x={door - 28} y={TUNNEL_Y - 28} size={56} />
          <text x={door} y={TUNNEL_Y + 46} textAnchor="middle" fontWeight="900" fontSize="13" fill="#231a2e">
            hidden {seconds(seat.hideUntil - t)}
          </text>
        </g>
      )}
      {t < seat.raidShieldUntil && <circle cx={door} cy={TUNNEL_Y} r={40} fill="none" stroke="#3bb37f" strokeWidth="4" strokeDasharray="8 6" />}
      {seat.ferrets > 0 && <Img name="ferret" x={left ? door - 80 : door + 32} y={TUNNEL_Y + 4} size={48} />}
    </g>
  );
}
