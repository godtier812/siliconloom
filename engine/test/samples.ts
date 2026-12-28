/** The factory data and the designs that several tests use. */
import adder4 from "../../designs/adder4.json" with { type: "json" };
import mult8 from "../../designs/mult8.json" with { type: "json" };
import sky130 from "../../pdk/sky130/sky130.json" with { type: "json" };
import { readDesign } from "../src/core/design.ts";
import { readFactory } from "../src/core/factory.ts";
import type { Design } from "../src/core/types.ts";

export const factory = readFactory(sky130);
export const adder = readDesign(adder4, factory);
export const multiplier = readDesign(mult8, factory);

/** `count` input ports, joined by a chain of OR gates into one output. */
export function chain(count: number): Design {
  const inputs = Array.from({ length: count }, (_, i) => `in${i}`);
  return readDesign(
    {
      name: "chain",
      ports: [
        ...inputs.map((name) => ({ name, direction: "in", net: name })),
        { name: "out", direction: "out", net: `or${count - 2}` },
      ],
      gates: Array.from({ length: count - 1 }, (_, i) => ({
        name: `or${i}`,
        cell: "or2_1",
        pins: { A: i === 0 ? "in0" : `or${i - 1}`, B: `in${i + 1}`, X: `or${i}` },
      })),
    },
    factory,
  );
}
