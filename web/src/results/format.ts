/** Turns values from bench/results.json into text. */

/** What a page says instead of a number that does not exist. */
const NOT_MEASURED = "not measured yet";
export const isMeasured = (value: number | null): value is number => value !== null;

export function number(value: number | null, unit = ""): string {
  if (value === null) return NOT_MEASURED;
  if (!Number.isFinite(value)) throw new RangeError(`${value} is not a result.`);
  const text = value.toLocaleString("en-US", { maximumFractionDigits: 1 });
  return unit === "" ? text : `${text} ${unit}`;
}

export interface Spread {
  readonly low: number;
  readonly median: number;
  readonly high: number;
}

/** A time or another rough value: its median, and in parentheses the lowest and the highest one. */
export function range(spread: Spread | null): string {
  if (spread === null) return NOT_MEASURED;
  const short = (value: number) => value.toLocaleString("en-US", { ...DIGITS });
  return `${short(spread.median)} (${short(spread.low)} to ${short(spread.high)})`;
}
const DIGITS = { minimumSignificantDigits: 3, maximumSignificantDigits: 3 };

/** "2026-12-27" as "December 27, 2026". */
export function inWords(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    dateStyle: "long",
    timeZone: "UTC",
  });
}
