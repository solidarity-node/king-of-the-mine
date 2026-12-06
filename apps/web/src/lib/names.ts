import { AttackKind, Format, type HelpFacts, type Length, Race } from "@kingofthemine/core";

/** The four races as the app shows them; what each does differently comes from the server's help facts (useHelpFacts). */
export const races: Array<{ race: Race; name: string; style: string; color: string }> = [
  { race: Race.Gnome, name: "Crystal Growers", style: "Economy", color: "var(--primary-dark)" },
  { race: Race.Goblin, name: "Gem Slimes", style: "Attack", color: "var(--danger)" },
  { race: Race.Dwarf, name: "Rock Golems", style: "Defense", color: "var(--info)" },
  { race: Race.Sprite, name: "Spark Wisps", style: "Clicks", color: "var(--success-dark)" },
];

/** A race's name; `fallback` when the race is not one of the four, as while the lobby keeps it secret. */
export function raceName(race: number, fallback = "Hidden"): string {
  return races.find((entry) => entry.race === race)?.name ?? fallback;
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

export function formatName(format: Format): string {
  return format === Format.Teams ? "2v2" : "1v1";
}

const lengthWords = ["Short", "Medium", "Long"];

/**
 * A length as the menus show it, from the server's seconds by Length
 * (HelpFacts.seconds): "3 min"; its word, "Short", until they are read.
 */
export function lengthName(length: Length, lengthSeconds: readonly number[] | undefined): string {
  const lasts = lengthSeconds?.[length];
  if (lasts) return lasts % 60 === 0 ? `${lasts / 60} min` : `${lasts} s`;
  return lengthWords[length] ?? "?";
}

/** A multiplier in basis points, after a sign: 20000 → "×2", 15000 → "×1.5". */
export function timesText(bp: number): string {
  return `×${Number((bp / 10_000).toFixed(2))}`;
}

/** A multiplier in basis points, in a sentence: "twice as much", "×1.5 as much". */
export function asMuchText(bp: number): string {
  return bp === 20_000 ? "twice as much" : `${timesText(bp)} as much`;
}

/** What a player name may be (HelpFacts.names). */
export type NameRule = HelpFacts["names"];

/** The characters a name may use, runs shortened: "abc…z0…9_" → "a-z, 0-9, _". */
export function charactersText(allowed: string): string {
  const parts: string[] = [];
  let start = 0;
  for (let i = 1; i <= allowed.length; i++) {
    if (i < allowed.length && allowed.charCodeAt(i) === allowed.charCodeAt(i - 1) + 1) continue;
    const run = allowed.slice(start, i);
    if (run.length >= 3) parts.push(`${run[0]}-${run[run.length - 1]}`);
    else parts.push(...run);
    start = i;
  }
  return parts.join(", ");
}

/** The rule of a name in short, for a field's placeholder: "3 to 16: a-z, 0-9, _". */
export const nameRuleText = (rule: NameRule) => `${rule.min} to ${rule.max}: ${charactersText(rule.allowed)}`;

/** Why `name` is not a name the rule allows, as a sentence; null when it is. */
export function nameProblem(name: string, rule: NameRule): string | null {
  const fits =
    name.length >= rule.min &&
    name.length <= rule.max &&
    [...name].every((character) => rule.allowed.includes(character));
  return fits ? null : `A name has ${rule.min} to ${rule.max} characters: ${charactersText(rule.allowed)}.`;
}

/** How well the bots play, by BotLevel; a story level's bot (`LevelDef.bot`) too. */
export const botLevelNames = ["Easy", "Normal", "Hard"];

const numberWords = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** A small count in words, for sentences: 6 → "six"; digits from 11 on. */
export const countWord = (amount: number) => numberWords[amount] ?? String(amount);

/** How often something happens, from the seconds between two times: 1 → "once a second", 0.5 → "2 times a second", 3 → "every 3 s". */
export function howOftenText(every: number): string {
  if (every === 1) return "once a second";
  if (every < 1) return `${Number((1 / every).toFixed(1))} times a second`;
  return `every ${seconds(every)}`;
}

/** A Guard post's tap against one of the player's (MatchView.guardTapBP): "as much as one of your taps", "half of one of your taps". */
export function guardTapText(bp: number): string {
  if (bp === 10_000) return "as much as one of your taps";
  if (bp === 5_000) return "half of one of your taps";
  return `${percent(bp)} of one of your taps`;
}

/** A duration in words, for a sentence: "3 minutes", "1 minute", "90 seconds". */
export function durationWords(duration: number): string {
  if (duration % 60 !== 0) return `${duration} seconds`;
  const minutes = duration / 60;
  return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
}

/** A whole number with its thousands: "1,250". */
export const count = (amount: number) => amount.toLocaleString("en-US");

/** Milli-gems as the whole gems `gems()` shows them: rounded to the nearest. */
export const wholeGems = (milliGems: number) => Math.round(milliGems / 1000);

/** Milli-gems to a short gem count. */
export function gems(milliGems: number, decimals = 0): string {
  const value = milliGems / 1000;
  return value.toLocaleString("en-US", { maximumFractionDigits: decimals, minimumFractionDigits: decimals });
}

export function perSecond(milliGems: number): string {
  return `${gems(milliGems, 2)} / s`;
}

/** A player's name, or their number when they have none. */
export function playerName(player: { name: string; playerId: number }): string {
  return player.name || `Player #${player.playerId}`;
}

export function shortAddress(address: string): string {
  return address ? `${address.slice(0, 6)}…${address.slice(-4)}` : "";
}

export function seconds(duration: number): string {
  if (duration >= 60) return `${Math.floor(duration / 60)}:${String(Math.floor(duration % 60)).padStart(2, "0")}`;
  return `${Math.max(0, Math.ceil(duration))} s`;
}
