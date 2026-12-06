// What the routes read from a request, checked before the route runs.
// A value the server cannot use answers 400 with
// the reason; a path whose number is not one is not a route (404).

import { BotLevel, Format, Length, Race } from "@kingofthemine/core";
import { BadRequestException, NotFoundException, type PipeTransform } from "@nestjs/common";

const formats = [Format.Duel, Format.Teams];
const lengths = [Length.Short, Length.Medium, Length.Long];
const races = [Race.Gnome, Race.Goblin, Race.Dwarf, Race.Sprite];
const botLevels = [BotLevel.Easy, BotLevel.Normal, BotLevel.Hard];

const isWhole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
const isOneOf = <T extends number>(values: readonly T[], v: unknown): v is T => values.includes(v as T);
const asRecord = (body: unknown): Record<string, unknown> =>
  body && typeof body === "object" ? (body as Record<string, unknown>) : {};

/** A number in a path: a match or a player. Anything else is not a route. */
export const IdParam: PipeTransform<string, number> = {
  transform(raw) {
    if (!/^\d+$/.test(raw)) throw new NotFoundException("not found");
    return Number(raw);
  },
};

/** The body as an object, {} when there is none: for services that check every field themselves. */
export const WholeBody: PipeTransform<unknown, Record<string, unknown>> = { transform: asRecord };

/** A text field, "" when missing: the service says what is wrong with it. */
export const Text: PipeTransform<unknown, string> = { transform: (v) => String(v ?? "") };

/** "1" in a query: true. */
export const Flag: PipeTransform<string | undefined, boolean> = { transform: (v) => v === "1" };

/** A whole number above 0 in a body field: a match, a player, a level. */
export function positiveId(reason: string): PipeTransform<unknown, number> {
  return {
    transform(v) {
      if (!isWhole(v) || v <= 0) throw new BadRequestException(reason);
      return v;
    },
  };
}

/** A whole number in a query, from `min` and below `below`; `missing` when there is none. */
export function queryNumber(
  reason: string,
  range: { min: number; below?: number; missing?: number },
): PipeTransform<string | undefined, number> {
  return {
    transform(raw) {
      const n = raw === undefined && range.missing !== undefined ? range.missing : Number(raw);
      if (!Number.isInteger(n) || n < range.min || n >= (range.below ?? Number.POSITIVE_INFINITY))
        throw new BadRequestException(reason);
      return n;
    },
  };
}

/** One of a few words in a body field. */
export function word<T extends string>(values: readonly T[], reason: string): PipeTransform<unknown, T> {
  return {
    transform(v) {
      if (!values.includes(v as T)) throw new BadRequestException(reason);
      return v as T;
    },
  };
}

/** A race a player chose. */
export function raceOf(v: unknown): Race {
  if (!isOneOf(races, v)) throw new BadRequestException("unknown race");
  return v;
}

export const RaceField: PipeTransform<unknown, Race> = { transform: raceOf };

/** The level of the bots asked for a match: Normal when there is none. */
export const BotLevelField: PipeTransform<unknown, BotLevel> = {
  transform(v) {
    if (v === undefined) return BotLevel.Normal;
    if (!isOneOf(botLevels, v)) throw new BadRequestException("unknown bot level");
    return v;
  },
};

/** The team a player joins: -1, or no field, lets the server choose. */
export const TeamField: PipeTransform<unknown, number> = {
  transform(v) {
    if (v === undefined) return -1;
    if (!isWhole(v) || v < -1) throw new BadRequestException("unknown team");
    return v;
  },
};

/** The match a player asks for. */
export interface MatchChoice {
  format: Format;
  length: Length;
  race: Race;
}

export const MatchChoiceBody: PipeTransform<unknown, MatchChoice> = {
  transform(body) {
    const b = asRecord(body);
    if (!isOneOf(formats, b.format) || !isOneOf(lengths, b.length) || !isOneOf(races, b.race))
      throw new BadRequestException("unknown format, length or race");
    return { format: b.format, length: b.length, race: b.race };
  },
};
