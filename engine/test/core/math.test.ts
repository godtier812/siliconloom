import { describe, expect, test } from "vitest";
import { cos, exp, log, sin } from "../../src/core/math.ts";
import { fromBits, functions, measure, names, toBits, worst } from "./math-errors.ts";
import switches from "./math-switches.json" with { type: "json" };

const SMALLEST = 5e-324; // 2^-1074, the smallest number above zero
const MAX_ANGLE = 524288; // 2^19

describe("accuracy against the table of correct answers", () => {
  test.each(names)("%s is off by less than one unit in the last digit", (name) => {
    const rows = measure(name);
    expect(rows.length).toBeGreaterThan(800);
    const { input, error } = worst(rows);
    expect(error, `worst at ${name}(${input}), bits ${toBits(input)}`).toBeLessThan(1);
  });
});

describe("log at both ends of the range close to the square root of 2", () => {
  // Another method takes over at each end. The table holds inputs for which only the method for this
  // range gives the double nearest to the true answer, so leaving out an end shows up here.
  const upperDigits = (bits: string) => bits.slice(3, 8);
  test.each(["6147a", "6b851"])("0x%s belongs to the range", (end) => {
    const rows = switches.log.filter((row) => upperDigits(row) === end);
    expect(rows).toHaveLength(8);
    for (const row of rows) {
      const [input, nearest] = row.split(" ");
      expect(toBits(log(fromBits(input))), `log of bits ${input}`).toBe(nearest);
    }
  });
});

describe("angles close to a multiple of pi/2, where most digits cancel", () => {
  test.each(["sin", "cos"] as const)("%s is off by less than one unit", (name) => {
    const rows = measure(name, switches[name]);
    expect(rows).toHaveLength(270);
    const { input, error } = worst(rows);
    expect(error, `worst at ${name}(${input}), bits ${toBits(input)}`).toBeLessThan(1);
  });
});

describe("zero, negative zero and exact answers", () => {
  // toBe tells 0 and -0 apart.
  test("exp(0) and exp(-0) are 1", () => {
    expect(exp(0)).toBe(1);
    expect(exp(-0)).toBe(1);
  });
  test("log(1) is 0", () => {
    expect(log(1)).toBe(0);
  });
  test("sin keeps the sign of zero", () => {
    expect(sin(0)).toBe(0);
    expect(sin(-0)).toBe(-0);
  });
  test("cos(0) and cos(-0) are 1", () => {
    expect(cos(0)).toBe(1);
    expect(cos(-0)).toBe(1);
  });
});

describe("very small and very large inputs", () => {
  test("tiny inputs", () => {
    expect(exp(SMALLEST)).toBe(1);
    expect(exp(-SMALLEST)).toBe(1);
    expect(sin(SMALLEST)).toBe(SMALLEST);
    expect(sin(-SMALLEST)).toBe(-SMALLEST);
    expect(cos(SMALLEST)).toBe(1);
    expect(log(SMALLEST)).toBeCloseTo(-744.44, 2);
  });
  test("the largest input exp accepts gives a finite result, and the next one is refused", () => {
    const largest = fromBits("40862e42fefa39ef");
    expect(exp(largest)).toBeGreaterThan(1.797e308);
    expect(exp(largest)).toBeLessThan(Infinity);
    expect(() => exp(fromBits("40862e42fefa39f0"))).toThrow(/exp.*709\.78/);
    expect(() => exp(Number.MAX_VALUE)).toThrow(/exp.*709\.78/);
  });
  test("exp of a very negative number rounds to exactly 0", () => {
    expect(exp(-745)).toBe(SMALLEST);
    expect(exp(-746)).toBe(0);
    expect(exp(-Number.MAX_VALUE)).toBe(0);
  });
  test("log accepts the largest number", () => {
    expect(log(Number.MAX_VALUE)).toBeCloseTo(709.78, 2);
  });
  test.each([
    ["sin", sin],
    ["cos", cos],
  ])("%s accepts angles up to 2^19 and refuses larger ones", (_name, f) => {
    for (const angle of [MAX_ANGLE, -MAX_ANGLE]) {
      expect(Math.abs(f(angle))).toBeLessThanOrEqual(1);
      expect(() => f(angle * (1 + Number.EPSILON))).toThrow(/524288/);
      expect(() => f(angle * 1e300)).toThrow(/524288/);
    }
  });
});

describe("inputs without an answer are refused, and the message names the function", () => {
  test.each(names)("%s refuses NaN and infinity", (name) => {
    for (const x of [NaN, Infinity, -Infinity]) {
      expect(() => functions[name](x)).toThrow(RangeError);
      expect(() => functions[name](x)).toThrow(new RegExp(`${name}.*${x}`));
    }
  });
  test.each([0, -0, -SMALLEST, -1, -Number.MAX_VALUE])("log refuses %s", (x) => {
    expect(() => log(x)).toThrow(RangeError);
    expect(() => log(x)).toThrow(/log.*above 0/);
  });
});

describe("symmetry", () => {
  const angles = [1e-9, 0.5, 0.7853981633974483, 0.8, 1.6, 3, 5, 100, 12345.678, 524287.9];
  test("sin(-x) is -sin(x), and cos(-x) is cos(x), to the last bit", () => {
    for (const x of angles) {
      expect(sin(-x)).toBe(-sin(x));
      expect(cos(-x)).toBe(cos(x));
    }
  });
});
