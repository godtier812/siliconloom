import { expect, test } from "vitest";
import adder4 from "../../../designs/adder4.json" with { type: "json" };
import sky130 from "../../../pdk/sky130/sky130.json" with { type: "json" };
import { readDesign } from "../../src/core/design.ts";
import { readFactory } from "../../src/core/factory.ts";
import { makeSimulator } from "../../src/simulate/logic.ts";

const factory = readFactory(sky130);

test("the order of the gates in the file does not matter", () => {
  const forward = readDesign(adder4, factory);
  const backward = readDesign({ ...adder4, gates: adder4.gates.toReversed() }, factory);
  const inputs = [1, 0, 1, 1, 1, 1, 0, 1, 1];
  const values = (design: typeof forward) => {
    const found = makeSimulator(design, factory)(inputs);
    return Object.fromEntries(design.nets.map((net) => [net.name, found[net.id]]));
  };
  expect(values(backward)).toEqual(values(forward));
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
  const simulate = makeSimulator(readDesign(adder4, factory), factory);
  expect(() => simulate(inputs)).toThrow(message);
});
