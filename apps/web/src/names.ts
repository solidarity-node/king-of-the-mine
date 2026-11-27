import { AttackKind, Building, Format, Length, Race, Upgrade } from "@clickerwars/core";

export const races: Array<{ race: Race; name: string; style: string; perks: string; color: string }> = [
  { race: Race.Gnome, name: "Gnome Tinkerers", style: "Economy", perks: "Buildings mine 25 % more. Attacks cost 25 % more.", color: "var(--sun)" },
  { race: Race.Goblin, name: "Goblin Raiders", style: "Attack", perks: "Raids steal 50 % more and attacks land 30 % sooner. Mining −15 %.", color: "var(--berry)" },
  { race: Race.Dwarf, name: "Dwarf Wardens", style: "Defense", perks: "Strongboxes protect 20 % more. Clicks −30 %.", color: "var(--sky)" },
  { race: Race.Sprite, name: "Sprite Swarm", style: "Clicks", perks: "Clicks give 50 % more. Buildings cost 20 % more.", color: "var(--mint)" },
];

export function raceName(race: number): string {
  return races.find((r) => r.race === race)?.name ?? "Hidden";
}

export const buildings: Array<{ building: Building; name: string; about: string }> = [
  { building: Building.Prospector, name: "Prospector", about: "Mines gems for you every second, until the end." },
  { building: Building.MineShaft, name: "Mine Shaft", about: "A bigger mine: many more gems per second." },
  { building: Building.CrystalForge, name: "Crystal Forge", about: "Huge output, but expensive: best in long matches." },
];

export const upgrades: Array<{ upgrade: Upgrade; name: string; about: string }> = [
  { upgrade: Upgrade.Pickaxe, name: "Pickaxe", about: "+1 gem per click." },
  { upgrade: Upgrade.Instinct, name: "Instinct", about: "Each click also gives 10 % of your gems per second." },
];

export const attackNames: Record<AttackKind, string> = {
  [AttackKind.Rats]: "Rats",
  [AttackKind.Raid]: "Raid",
};

export function formatName(f: Format): string {
  return f === Format.Teams ? "2v2" : "1v1";
}

export function lengthName(l: Length): string {
  return ["5 min", "10 min", "30 min"][l] ?? "?";
}

/** Milli-gems to a short gem count. */
export function gems(mc: number, decimals = 0): string {
  const value = mc / 1000;
  return value.toLocaleString("en-US", { maximumFractionDigits: decimals, minimumFractionDigits: decimals });
}

/** ugnot to GNOT. */
export function gnot(ugnot: number): string {
  return (ugnot / 1_000_000).toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 });
}

export function perSecond(mc: number): string {
  return `${gems(mc, 2)} / s`;
}

export function shortAddress(a: string): string {
  return a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "";
}

export function seconds(s: number): string {
  if (s >= 60) return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  return `${Math.max(0, Math.ceil(s))} s`;
}
