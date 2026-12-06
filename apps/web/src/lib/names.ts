import { AttackKind, Building, Format, type Length, Race, Upgrade } from "@kingofthemine/core";

export const races: Array<{ race: Race; name: string; style: string; perks: string; color: string }> = [
  {
    race: Race.Gnome,
    name: "Crystal Growers",
    style: "Economy",
    perks: "Buildings mine 3 % more. Attacks cost 25 % more.",
    color: "var(--primary-dark)",
  },
  {
    race: Race.Goblin,
    name: "Gem Slimes",
    style: "Attack",
    perks: "Raids steal 50 % more, attacks land 30 % sooner, thieves run faster, and the Quake costs half.",
    color: "var(--danger)",
  },
  {
    race: Race.Dwarf,
    name: "Rock Golems",
    style: "Defense",
    perks: "Strongboxes protect 20 % more. Taps on intruders count 50 % more.",
    color: "var(--info)",
  },
  {
    race: Race.Sprite,
    name: "Spark Wisps",
    style: "Clicks",
    perks: "Clicks give 6.5 % more. Buildings cost 7 % more.",
    color: "var(--success-dark)",
  },
];

/** A race's name; `fallback` when the race is not one of the four, as while the lobby keeps it secret. */
export function raceName(race: number, fallback = "Hidden"): string {
  return races.find((r) => r.race === race)?.name ?? fallback;
}

export const buildings: Array<{ building: Building; name: string; about: string }> = [
  { building: Building.Prospector, name: "Prospector", about: "Mines gems for you every second, until the end." },
  { building: Building.MineShaft, name: "Mine Shaft", about: "A bigger mine: many more gems per second." },
  {
    building: Building.CrystalForge,
    name: "Crystal Forge",
    about: "Huge output, but expensive: best in long matches.",
  },
];

export const upgrades: Array<{ upgrade: Upgrade; name: string; about: string }> = [
  { upgrade: Upgrade.Pickaxe, name: "Pickaxe", about: "+0.5 gem per click." },
  {
    upgrade: Upgrade.Instinct,
    name: "Instinct",
    about: "Each click also mines 3 % of what your buildings mine each second.",
  },
];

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

/** The trap settings, by setting: strong and short, in between, weak and long. */
export const trapNames = ["Jaw trap", "Glue trap", "Brambles"];

export function formatName(f: Format): string {
  return f === Format.Teams ? "2v2" : "1v1";
}

export function lengthName(l: Length): string {
  return ["3 min", "5 min", "15 min"][l] ?? "?";
}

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
