// Small checks of the data the server reads at its edges: the chain's JSON,
// the rows and values of Postgres, the files of the data folder. A value of
// another shape is refused where it comes in, with what was expected, rather
// than failing later deep in a rule.

/** Whether a value has the shape of T. */
export type Check<T> = (value: unknown) => value is T;

/** The type a check accepts. */
export type Checked<C> = C extends Check<infer T> ? T : never;

export const isNumber: Check<number> = (value): value is number => typeof value === "number" && Number.isFinite(value);

export const isString: Check<string> = (value): value is string => typeof value === "string";

export const isBoolean: Check<boolean> = (value): value is boolean => typeof value === "boolean";

/** A plain object, not an array nor null. */
export const isObject: Check<Record<string, unknown>> = (value): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const arrayOf =
  <T>(item: Check<T>): Check<T[]> =>
  (value): value is T[] =>
    Array.isArray(value) && value.every(item);

/** An object whose every value passes `item`: a map kept as JSON. */
export const recordOf =
  <T>(item: Check<T>): Check<Record<string, T>> =>
  (value): value is Record<string, T> =>
    isObject(value) && Object.values(value).every(item);

/** A value that may be missing. */
export const optional =
  <T>(check: Check<T>): Check<T | undefined> =>
  (value): value is T | undefined =>
    value === undefined || check(value);

export const nullable =
  <T>(check: Check<T>): Check<T | null> =>
  (value): value is T | null =>
    value === null || check(value);

/** One of a few values. */
export const oneOf =
  <const T extends readonly (string | number)[]>(values: T): Check<T[number]> =>
  (value): value is T[number] =>
    values.includes(value as T[number]);

/** An object with these fields, each passing its check; other fields are let through. */
export const objectOf =
  <Fields extends Record<string, Check<unknown>>>(fields: Fields): Check<{ [K in keyof Fields]: Checked<Fields[K]> }> =>
  (value): value is { [K in keyof Fields]: Checked<Fields[K]> } =>
    isObject(value) && Object.entries(fields).every(([name, check]) => check(value[name]));

/** A value read at an edge that is not as the server writes or the chain answers it. */
export class ShapeError extends Error {}

/** Parses JSON and checks its shape; `what` names the value in the error. */
export function parseJson<T>(text: string, check: Check<T>, what: string): T {
  const value: unknown = JSON.parse(text);
  if (!check(value)) throw new ShapeError(`${what} is not as expected`);
  return value;
}
