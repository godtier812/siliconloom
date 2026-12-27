/** The two designs of M1: their size, and every answer they can give. */
import { describe, expect, test } from "vitest";
import adder4 from "../../../designs/adder4.json" with { type: "json" };
import mult8 from "../../../designs/mult8.json" with { type: "json" };
import sky130 from "../../../pdk/sky130/sky130.json" with { type: "json" };
import { readDesign } from "../../src/core/design.ts";
import { readFactory } from "../../src/core/factory.ts";
import type { Design } from "../../src/core/types.ts";
import { makeSimulator } from "../../src/simulate/logic.ts";

const factory = readFactory(sky130);
const adder = readDesign(adder4, factory);
const multiplier = readDesign(mult8, factory);

const names = (design: Design, direction: "in" | "out") =>
  design.ports.filter((port) => port.direction === direction).map((port) => port.name);
const numbered = (letter: string, count: number) =>
  Array.from({ length: count }, (_, i) => `${letter}${i}`);

/** The lowest `count` bits of a number, lowest first. */
const bits = (value: number, count: number) =>
  Array.from({ length: count }, (_, i) => (value >> i) & 1);

/** Runs a design's logic and reads its output ports as one number, lowest bit first. */
function calculator(design: Design): (inputs: number[]) => number {
  const simulate = makeSimulator(design, factory);
  const outputs = design.ports.filter((port) => port.direction === "out");
  return (inputs) => {
    const values = simulate(inputs);
    return outputs.reduce((sum, port, i) => sum + values[port.net] * 2 ** i, 0);
  };
}

describe("the 4-bit adder", () => {
  test("20 gates, 29 nets, and its ports in order", () => {
    const count = (cell: string) => adder.gates.filter((gate) => gate.cell === cell).length;
    expect([count("xor2_1"), count("and2_1"), count("or2_1")]).toEqual([8, 8, 4]);
    expect(adder.gates).toHaveLength(20);
    expect(adder.nets).toHaveLength(29);
    expect(names(adder, "in")).toEqual([...numbered("a", 4), ...numbered("b", 4), "cin"]);
    expect(names(adder, "out")).toEqual([...numbered("s", 4), "cout"]);
  });

  test("all 512 sums are right", () => {
    const add = calculator(adder);
    let tried = 0;
    for (let a = 0; a < 16; a++) {
      for (let b = 0; b < 16; b++) {
        for (const carry of [0, 1]) {
          expect(add([...bits(a, 4), ...bits(b, 4), carry]), `${a} + ${b} + ${carry}`).toBe(
            a + b + carry,
          );
          tried++;
        }
      }
    }
    expect(tried).toBe(512);
  });
});

describe("the 8 x 8 multiplier", () => {
  test("320 gates, 336 nets, and its ports in order", () => {
    const count = (cell: string) => multiplier.gates.filter((gate) => gate.cell === cell).length;
    expect([count("and2_1"), count("or2_1"), count("xor2_1")]).toEqual([168, 48, 104]);
    expect(multiplier.gates).toHaveLength(320);
    expect(multiplier.nets).toHaveLength(336);
    expect(names(multiplier, "in")).toEqual([...numbered("a", 8), ...numbered("b", 8)]);
    expect(names(multiplier, "out")).toEqual(numbered("p", 16));
  });

  test("all 65,536 products are right", () => {
    const multiply = calculator(multiplier);
    const wrong: string[] = [];
    let tried = 0;
    for (let a = 0; a < 256; a++) {
      const aBits = bits(a, 8);
      for (let b = 0; b < 256; b++) {
        const product = multiply([...aBits, ...bits(b, 8)]);
        if (product !== a * b) wrong.push(`${a} x ${b} = ${product}`);
        tried++;
      }
    }
    expect(wrong).toEqual([]);
    expect(tried).toBe(65536);
  });
});
