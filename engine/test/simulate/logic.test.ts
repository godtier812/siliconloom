import { describe, expect, test } from "vitest";
import adder4 from "../../../designs/adder4.json" with { type: "json" };
import { readDesign } from "../../src/core/design.ts";
import { RandomStream } from "../../src/core/random.ts";
import type { PinRef } from "../../src/core/types.ts";
import {
  inputBits,
  makeSimulator,
  signalChanges,
  simulateWithCuts,
  UNKNOWN,
} from "../../src/simulate/logic.ts";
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

describe("a design with pins that are cut off", () => {
  const pins = forward.gates.flatMap(({ id }) =>
    ["A", "B"].map((pin): PinRef => ({ gate: id, pin })),
  );
  const gate = (name: string) => forward.gates.find((one) => one.name === name)!.id;
  const net = (name: string) => forward.nets.find((one) => one.name === name)!.id;
  const run = (inputs: Record<string, number>, ...cuts: (PinRef | { port: string })[]) =>
    simulateWithCuts(forward, factory, inputBits(forward, inputs), cuts);

  test("without a cut, everything is as usual", () => {
    const inputs = inputBits(forward, { a: 9, b: 7, cin: 1 });
    const { nets, ports } = simulateWithCuts(forward, factory, inputs, []);
    expect(nets).toEqual(makeSimulator(forward, factory)(inputs));
    expect(ports).toEqual({ s0: 1, s1: 0, s2: 0, s3: 0, cout: 1 }); // 9 + 7 + 1 = 17
  });

  test("an AND with a 0 on its other input still gives 0, and with a 1 nobody can tell", () => {
    const cut = { gate: gate("both0"), pin: "B" };
    expect(run({ a: 0, b: 1, cin: 0 }, cut).nets[net("both0")]).toBe(0);
    expect(run({ a: 1, b: 1, cin: 0 }, cut).nets[net("both0")]).toBe(UNKNOWN);
  });

  test("an unknown value spreads to everything that depends on it, and to nothing else", () => {
    // The carry into bit 1 never arrives. With 15 + 0, all higher sums and carries depend on it.
    const { ports } = run(
      { a: 15, b: 0, cin: 1 },
      { gate: gate("s1"), pin: "B" },
      { gate: gate("pass1"), pin: "B" },
    );
    expect(ports).toEqual({ s0: 0, s1: UNKNOWN, s2: UNKNOWN, s3: UNKNOWN, cout: UNKNOWN });
  });

  test("a port that is cut off reads nothing, although its net has a value", () => {
    const { nets, ports } = run({ a: 1, b: 0, cin: 0 }, { port: "s0" });
    expect([nets[net("s0")], ports["s0"], ports["s1"]]).toEqual([1, UNKNOWN, 0]);
  });

  test("a value that is given is right whatever the pins that are cut off read", () => {
    const random = new RandomStream(1, "test.cuts");
    let known = 0;
    let unknown = 0;
    for (let i = 0; i < 200; i++) {
      const inputs = Array.from({ length: 9 }, () => random.below(2));
      const cuts = Array.from(
        { length: 1 + random.below(3) },
        () => pins[random.below(pins.length)],
      );
      const { nets } = simulateWithCuts(forward, factory, inputs, cuts);
      // Tries every way to fill in the cut pins, with a gate-by-gate calculation of its own.
      for (let guess = 0; guess < 1 << cuts.length; guess++) {
        const values = new Map(
          forward.ports
            .filter((port) => port.direction === "in")
            .map((port, k) => [port.net, inputs[k]]),
        );
        const valueOf = (id: PinRef["gate"], pin: string): number => {
          const at = cuts.findIndex((cut) => cut.gate === id && cut.pin === pin);
          if (at !== -1) return (guess >> at) & 1;
          const from = forward.gates[id].pins[pin];
          const given = values.get(from);
          if (given !== undefined) return given;
          const { driver } = forward.nets[from];
          if (!("gate" in driver)) throw new Error("An input port has no value.");
          const [a, b] = [valueOf(driver.gate, "A"), valueOf(driver.gate, "B")];
          const { cell } = forward.gates[driver.gate];
          return cell === "and2_1" ? a & b : cell === "or2_1" ? a | b : a ^ b;
        };
        for (const { id, cell, pins: own } of forward.gates) {
          const [a, b] = [valueOf(id, "A"), valueOf(id, "B")];
          const real = cell === "and2_1" ? a & b : cell === "or2_1" ? a | b : a ^ b;
          const said = nets[own["X"]];
          if (said === UNKNOWN) unknown++;
          else {
            known++;
            expect(said).toBe(real);
          }
        }
      }
    }
    expect(known).toBeGreaterThan(1000);
    expect(unknown).toBeGreaterThan(1000);
  });
});
