/**
 * The fixed set of inputs whose raw 64-bit results every browser must match:
 * all inputs from the table of correct answers, then 10,000 random ones per function.
 */
import { RandomStream } from "../../src/core/random.ts";
import { fromBits, type FunctionName, functions, toBits } from "./math-errors.ts";
import reference from "./math-reference.json" with { type: "json" };

const RANDOM_INPUTS = 10000;

/** A random number between low and high. */
function between(stream: RandomStream, low: number, high: number): number {
  return low + (stream.next() / 4294967296) * (high - low);
}

/** A random size from 2^low to 2^high, with every power of two equally likely. */
function spread(stream: RandomStream, low: number, high: number): number {
  const power = low + stream.below(high - low);
  const digits = (stream.next() >>> 12).toString(16).padStart(5, "0");
  const moreDigits = stream.next().toString(16).padStart(8, "0");
  return fromBits((power + 1023).toString(16).padStart(3, "0") + digits + moreDigits);
}

function randomInput(name: FunctionName, stream: RandomStream, evenlySpaced: boolean): number {
  const sign = stream.below(2) === 0 ? 1 : -1;
  switch (name) {
    case "exp":
      return evenlySpaced ? between(stream, -745, 709) : sign * spread(stream, -30, 9);
    case "log":
      return evenlySpaced ? between(stream, 0.25, 4) : spread(stream, -1022, 1024);
    case "sin":
    case "cos":
      return evenlySpaced ? between(stream, -524288, 524288) : sign * spread(stream, -30, 19);
  }
}

export function inputs(name: FunctionName): number[] {
  const stream = new RandomStream(1, `test.${name}`);
  const random = Array.from({ length: RANDOM_INPUTS }, (_, i) =>
    randomInput(name, stream, i % 2 === 0),
  );
  return [...reference[name].map((row) => fromBits(row.slice(0, 16))), ...random];
}

/** Our result for every input, as raw bits. */
export function results(name: FunctionName): string[] {
  return inputs(name).map((x) => toBits(functions[name](x)));
}
