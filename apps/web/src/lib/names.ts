import { AttackKind, Format, type Length, Race } from "@kingofthemine/core";

/** The four races as the app shows them; what each does differently comes from the server's help facts (useHelpFacts). */
export const races: Array<{ race: Race; name: string; style: string; color: string }> = [
  { race: Race.Gnome, name: "Crystal Growers", style: "Economy", color: "var(--primary-dark)" },
  { race: Race.Goblin, name: "Gem Slimes", style: "Attack", color: "var(--danger)" },
  { race: Race.Dwarf, name: "Rock Golems", style: "Defense", color: "var(--info)" },
  { race: Race.Sprite, name: "Spark Wisps", style: "Clicks", color: "var(--success-dark)" },
];

/** A race's name; `fallback` when the race is not one of the four, as while the lobby keeps it secret. */
export function raceName(race: number, fallback = "Hidden"): string {
  return races.find((r) => r.race === race)?.name ?? fallback;
}

export const attackNames: Record<AttackKind, string> = {
  [AttackKind.Rats]: "Rats",
  [AttackKind.Raid]: "Raid",
  [AttackKind.CaveIn]: "Cave-in",
  [AttackKind.Intercept]: "Interception",
  [AttackKind.Convoy]: "Convoy",
  [AttackKind.Trap]: "Trap",
  [AttackKind.Quake]: "Quake",
};

/** A share in basis points as a percent, with one decimal when it is not whole: "50 %", "12.5 %". */
export function percent(bp: number): string {
  return `${bp % 100 === 0 ? bp / 100 : (bp / 100).toFixed(1)} %`;
}

/** A share in basis points as a whole percent, rounded: "25 %", where a decimal would only clutter a short line. */
export const wholePercent = (bp: number) => `${Math.round(bp / 100)} %`;

/** The trap settings, by setting: strong and short, in between, weak and long. */
export const trapNames = ["Jaw trap", "Glue trap", "Brambles"];

export function formatName(f: Format): string {
  return f === Format.Teams ? "2v2" : "1v1";
}

export function lengthName(l: Length): string {
  return ["3 min", "5 min", "15 min"][l] ?? "?";
}

/** How well the bots play, by BotLevel; a story level's bot (`LevelDef.bot`) too. */
export const botLevelNames = ["Easy", "Normal", "Hard"];

const numberWords = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** A small count in words, for sentences: 6 → "six"; digits from 11 on. */
export const countWord = (n: number) => numberWords[n] ?? String(n);

/** A whole number with its thousands: "1,250". */
export const count = (n: number) => n.toLocaleString("en-US");

/** Milli-gems to a short gem count. */
export function gems(mc: number, decimals = 0): string {
  const value = mc / 1000;
  return value.toLocaleString("en-US", { maximumFractionDigits: decimals, minimumFractionDigits: decimals });
}

export function perSecond(mc: number): string {
  return `${gems(mc, 2)} / s`;
}

/** A player's name, or their number when they have none. */
export function playerName(p: { name: string; playerId: number }): string {
  return p.name || `Player #${p.playerId}`;
}

export function shortAddress(a: string): string {
  return a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "";
}

export function seconds(s: number): string {
  if (s >= 60) return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  return `${Math.max(0, Math.ceil(s))} s`;
}
