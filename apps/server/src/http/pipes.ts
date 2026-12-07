// What the routes read from a request, checked before the route runs. A
// value the server cannot use answers 400 with
// the reason; a path whose number is not one is not a route (404).

import { BotLevel, Format, Length, type Move, Race } from "@kingofthemine/core";
import { BadRequestException, NotFoundException, type PipeTransform } from "@nestjs/common";
import { MaxMoves } from "../game/rules.ts";
import { isObject } from "../shape.ts";

const formats = [Format.Duel, Format.Teams];
const lengths = [Length.Short, Length.Medium, Length.Long];
const races = [Race.Gnome, Race.Goblin, Race.Dwarf, Race.Sprite];
const botLevels = [BotLevel.Easy, BotLevel.Normal, BotLevel.Hard];

const isWhole = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value);
const isOneOf = <T extends number>(values: readonly T[], value: unknown): value is T => values.includes(value as T);
const asRecord = (body: unknown): Record<string, unknown> => (isObject(body) ? body : {});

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
export const Text: PipeTransform<unknown, string> = { transform: (value) => String(value ?? "") };

/** "1" in a query: true. */
export const Flag: PipeTransform<string | undefined, boolean> = { transform: (value) => value === "1" };

/** A whole number above 0 in a body field: a match, a player, a level. */
export function positiveId(reason: string): PipeTransform<unknown, number> {
  return {
    transform(value) {
      if (!isWhole(value) || value <= 0) throw new BadRequestException(reason);
      return value;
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
      const value = raw === undefined && range.missing !== undefined ? range.missing : Number(raw);
      if (!Number.isInteger(value) || value < range.min || value >= (range.below ?? Number.POSITIVE_INFINITY)) {
        throw new BadRequestException(reason);
      }
      return value;
    },
  };
}

/** One of a few words in a body field. */
export function word<T extends string>(values: readonly T[], reason: string): PipeTransform<unknown, T> {
  return {
    transform(value) {
      if (!values.includes(value as T)) throw new BadRequestException(reason);
      return value as T;
    },
  };
}

/** A race a player chose. */
export function raceOf(value: unknown): Race {
  if (!isOneOf(races, value)) throw new BadRequestException("unknown race");
  return value;
}

export const RaceField: PipeTransform<unknown, Race> = { transform: raceOf };

/** The level of the bots asked for a match: Normal when there is none. */
export const BotLevelField: PipeTransform<unknown, BotLevel> = {
  transform(value) {
    if (value === undefined) return BotLevel.Normal;
    if (!isOneOf(botLevels, value)) throw new BadRequestException("unknown bot level");
    return value;
  },
};

/** The team a player joins: -1, or no field, lets the server choose. */
export const TeamField: PipeTransform<unknown, number> = {
  transform(value) {
    if (value === undefined) return -1;
    if (!isWhole(value) || value < -1) throw new BadRequestException("unknown team");
    return value;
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
    const choice = asRecord(body);
    if (!isOneOf(formats, choice.format) || !isOneOf(lengths, choice.length) || !isOneOf(races, choice.race)) {
      throw new BadRequestException("unknown format, length or race");
    }
    return { format: choice.format, length: choice.length, race: choice.race };
  },
};

/**
 * One move, field by field, as its kind says (Move in packages/core): an
 * index (a building, a seat, an attack…) is a whole number, an amount (gems,
 * taps) a finite number. Fields a kind does not carry are dropped. The rules
 * then check each value.
 */
/** A move as the routes accept it, or 400 with the reason; `index` numbers it in the reason. Also checks a journal's moves (verify/). */
export function moveOf(value: unknown, index: number): Move {
  const refuse = (reason: string): never => {
    throw new BadRequestException(`move ${index + 1}: ${reason}`);
  };
  if (!isObject(value)) return refuse("not a move");
  const whole = (name: string): number => {
    const field = value[name];
    return isWhole(field) ? field : refuse(`${name} must be a whole number`);
  };
  const optionalWhole = (name: string, missing: number): number => (value[name] === undefined ? missing : whole(name));
  const amount = (name: string): number => {
    const field = value[name];
    return typeof field === "number" && Number.isFinite(field) ? field : refuse(`${name} must be a number`);
  };
  const flag = (name: string): boolean => {
    const field = value[name];
    if (field === undefined) return false;
    return typeof field === "boolean" ? field : refuse(`${name} must be true or false`);
  };
  switch (value.kind) {
    case "mine":
      return { kind: "mine", gems: amount("gems") };
    case "build":
      return { kind: "build", building: whole("building") };
    case "upgrade":
      return { kind: "upgrade", upgrade: whole("upgrade") };
    case "craft":
      return { kind: "craft", craft: whole("craft") };
    case "boost":
      return { kind: "boost", boost: whole("boost") };
    case "attack":
      return { kind: "attack", target: whole("target"), attack: whole("attack"), setting: optionalWhole("setting", 0) };
    case "chase":
      return { kind: "chase", attack: whole("attack"), intruder: whole("intruder"), hits: amount("hits") };
    case "send": {
      const send = { kind: "send", to: whole("to"), gems: amount("gems") } as const;
      const convoy = flag("convoy");
      const decoy = flag("decoy");
      if (convoy && decoy) return refuse("a send is a convoy or a fake convoy, not both");
      if (convoy) return { ...send, convoy: true };
      return decoy ? { ...send, decoy: true } : send;
    }
    case "intercept":
      return { kind: "intercept", convoy: whole("convoy") };
    case "troll":
      return { kind: "troll", hits: amount("hits") };
    case "emote":
      return { kind: "emote", emote: whole("emote") };
    case "hire":
      return { kind: "hire", hero: whole("hero") };
    case "levelUp":
      return { kind: "levelUp", hero: whole("hero") };
    case "path":
      return { kind: "path", fork: whole("fork"), path: whole("path") };
    case "useHero":
      // A hero whose active aims at no one needs no target.
      return { kind: "useHero", hero: whole("hero"), target: optionalWhole("target", -1) };
    case "surrender":
      return { kind: "surrender" };
    default:
      return refuse("unknown kind of move");
  }
}

/** The moves sent together: 1 to MaxMoves of them, each checked by its kind. */
export const MovesField: PipeTransform<unknown, Move[]> = {
  transform(value) {
    if (!Array.isArray(value) || value.length === 0 || value.length > MaxMoves) {
      throw new BadRequestException(`send 1 to ${MaxMoves} moves`);
    }
    return value.map(moveOf);
  },
};
