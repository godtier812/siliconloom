import { expect, test } from "vitest";
import adder4 from "../../../designs/adder4.json" with { type: "json" };
import { readDesign } from "../../src/core/design.ts";
import { inputBits, makeSimulator, signalChanges } from "../../src/simulate/logic.ts";
import { adder as forward, factory, multiplier } from "../samples.ts";

test("the order of the gates in the file does not matter", () => {
  const backward = readDesign({ ...adder4, gates: adder4.gates.toReversed() }, factory);
  const inputs = [1, 0, 1, 1, 1, 1, 0, 1, 1];
  const values = (design: typeof forward) => {
    const found = makeSimulator(design, factory)(inputs);
    return Object.fromEntries(design.nets.map((net) => [net.name, found[net.id]]));
  };
  expect(values(backward)).toEqual(values(forward));
});

test("a change is listed after the changes that cause it, whatever the order of the gates", () => {
  const backward = readDesign({ ...adder4, gates: adder4.gates.toReversed() }, factory);
  for (const design of [forward, backward]) {
    const [, changes] = signalChanges(design, factory, [
      inputBits(design, { a: 15, b: 0, cin: 0 }),
      inputBits(design, { a: 15, b: 0, cin: 1 }),
    ]);
    const levels = changes.map(({ level }) => level);
    expect(levels).toEqual(levels.toSorted((a, b) => a - b));
    // The carry comes in, and then every sum bit and every carry changes, one after another.
    expect(changes).toHaveLength(13);
    const seen = new Set<number>();
    for (const { net, level } of changes) {
      const { driver } = design.nets[net];
      if ("gate" in driver) {
        const { pins } = design.gates[driver.gate];
        expect([pins["A"], pins["B"]].some((input) => seen.has(input))).toBe(true);
      } else {
        expect(level).toBe(0);
      }
      seen.add(net);
    }
  }
});

test("the first pin of a gate counts most, as in the factory data", () => {
  // No real gate here tells its two inputs apart, so this one is made up: A AND NOT B.
  const cell = { ...factory.cells["and2_1"], outputs: { X: [0, 0, 1, 0] } };
  const special = { ...factory, cells: { special: cell } };
  const design = readDesign(
    {
      name: "special",
      ports: [
        { name: "b", direction: "in", net: "b" },
        { name: "a", direction: "in", net: "a" },
        { name: "x", direction: "out", net: "x" },
      ],
      gates: [{ name: "g", cell: "special", pins: { B: "b", A: "a", X: "x" } }],
    },
    special,
  );
  const simulate = makeSimulator(design, special);
  const x = (b: number, a: number) => simulate([b, a])[design.ports[2].net];
  expect([x(0, 0), x(0, 1), x(1, 0), x(1, 1)]).toEqual([0, 1, 0, 0]);
});

test.each([
  ["too few values", [1, 0], /9 input ports, but got 2 values/],
  ["a value that is neither 0 nor 1", [1, 0, 1, 1, 1, 1, 0, 1, 2], /must be 0 or 1, but one is 2/],
])("%s are refused", (_name, inputs, message) => {
  const simulate = makeSimulator(forward, factory);
  expect(() => simulate(inputs)).toThrow(message);
});

test("numbers become one bit for each input port", () => {
  expect(inputBits(forward, { a: 5, b: 8, cin: 1 })).toEqual([1, 0, 1, 0, 0, 0, 0, 1, 1]);
  expect(inputBits(multiplier, { a: 255, b: 1 })).toEqual([
    1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0,
  ]);
});

test.each([
  ["a number that needs more ports", { a: 16, b: 0, cin: 0 }, "cannot hold a = 16"],
  ["a number for no port", { a: 1, b: 0, cin: 0, d: 1 }, "cannot hold d = 1"],
  ["a negative number", { a: -1, b: 0, cin: 0 }, "cannot hold a = -1"],
  ["a missing number", { a: 1, b: 0 }, "no number for input port cin"],
])("%s is refused", (_name, numbers, message) => {
  expect(() => inputBits(forward, numbers)).toThrow(message);
});
