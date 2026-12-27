/** Compares our math with the table of correct answers in math-reference.json. */
import { cos, exp, log, sin } from "../../src/core/math.ts";
import reference from "./math-reference.json" with { type: "json" };

export const functions = { exp, log, sin, cos };
export type FunctionName = keyof typeof functions;
export const names = Object.keys(functions) as FunctionName[];

const view = new DataView(new ArrayBuffer(8));
const BIG_ENDIAN = false; // the highest byte first

/** The 64 bits of a number as 16 hex digits, highest byte first. */
export function toBits(x: number): string {
  view.setFloat64(0, x, BIG_ENDIAN);
  return view.getBigUint64(0, BIG_ENDIAN).toString(16).padStart(16, "0");
}

export function fromBits(bits: string): number {
  view.setBigUint64(0, BigInt(`0x${bits}`), BIG_ENDIAN);
  return view.getFloat64(0, BIG_ENDIAN);
}

/** The value of the last digit of x: the step from |x| to the next larger double. */
function lastDigit(x: number): number {
  const size = Math.abs(x);
  view.setFloat64(0, size, BIG_ENDIAN);
  view.setBigUint64(0, view.getBigUint64(0, BIG_ENDIAN) + 1n, BIG_ENDIAN);
  return view.getFloat64(0, BIG_ENDIAN) - size;
}

export interface Measured {
  input: number;
  /** Distance from the true answer, in units of the last digit. A perfect result is within 0.5. */
  error: number;
}

/** Every row of a table with our error on it. Without `rows`, it uses the main table. */
export function measure(name: FunctionName, rows: string[] = reference[name]): Measured[] {
  return rows.map((row) => {
    const [inputBits, nearestBits, offset] = row.split(" ");
    const input = fromBits(inputBits);
    const nearest = fromBits(nearestBits);
    const difference = (functions[name](input) - nearest) / lastDigit(nearest);
    return { input, error: Math.abs(difference - Number(offset)) };
  });
}

export function worst(rows: readonly Measured[]): Measured {
  return rows.reduce((a, b) => (b.error > a.error || Number.isNaN(b.error) ? b : a));
}
