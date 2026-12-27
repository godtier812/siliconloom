/**
 * Readers for data from files, which the type checker never sees. A reader returns typed data or stops
 * with an error that names the exact spot, such as "factory.cells.and2_1.width".
 */
import { EngineError } from "./errors.ts";

/** `where` is the path to the value, for the error message. */
export type Reader<T> = (value: unknown, where: string) => T;

export function refuse(where: string, expected: string, value: unknown): never {
  const found = value === undefined ? "missing" : JSON.stringify(value).slice(0, 60);
  throw new EngineError("bad-data", `${where} should be ${expected}, but it is ${found}.`);
}

export const text: Reader<string> = (value, where) =>
  typeof value === "string" && value !== "" ? value : refuse(where, "a text", value);

export const whole: Reader<number> = (value, where) =>
  Number.isSafeInteger(value) ? (value as number) : refuse(where, "a whole number", value);

export const above0: Reader<number> = (value, where) =>
  whole(value, where) > 0 ? (value as number) : refuse(where, "above 0", value);

export function oneOf<const T extends string | number>(...choices: readonly T[]): Reader<T> {
  return (value, where) =>
    choices.find((choice) => choice === value) ?? refuse(where, choices.join(" or "), value);
}

export function listOf<T>(item: Reader<T>): Reader<T[]> {
  return (value, where) =>
    Array.isArray(value)
      ? value.map((entry, i) => item(entry, `${where}[${i}]`))
      : refuse(where, "a list", value);
}

function fieldsOf(value: unknown, where: string): Record<string, unknown> {
  const isRecord = typeof value === "object" && value !== null && !Array.isArray(value);
  return isRecord ? (value as Record<string, unknown>) : refuse(where, "a record", value);
}

/** A record with any names, all with the same kind of value. */
export function namesTo<T>(item: Reader<T>): Reader<Record<string, T>> {
  return (value, where) =>
    Object.fromEntries(
      Object.entries(fieldsOf(value, where)).map(([name, entry]) => [
        name,
        item(entry, `${where}.${name}`),
      ]),
    );
}

/** A record with exactly these names. Other fields, such as notes for people, are left out. */
export function record<T extends object>(fields: {
  readonly [Name in keyof T]: Reader<T[Name]>;
}): Reader<T> {
  const names = Object.keys(fields) as (keyof T & string)[];
  return (value, where) => {
    const source = fieldsOf(value, where);
    const entries = names.map((name) => {
      // A plain source[name] would also find what every object inherits, such as "constructor".
      const own = Object.hasOwn(source, name) ? source[name] : undefined;
      return [name, fields[name](own, `${where}.${name}`)] as const;
    });
    return Object.fromEntries(entries) as T;
  };
}
