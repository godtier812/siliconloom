import { describe, expect, test } from "vitest";
import { type DesignFile, readDesign } from "../../src/core/design.ts";
import { EngineError, type ErrorPlace } from "../../src/core/errors.ts";
import { factory } from "../samples.ts";

/** s = a XOR b, and c = s AND a. */
const small = (): DesignFile => ({
  name: "small",
  ports: [
    { name: "a", direction: "in", net: "a" },
    { name: "b", direction: "in", net: "b" },
    { name: "out", direction: "out", net: "c" },
    { name: "sum", direction: "out", net: "s" },
  ],
  gates: [
    { name: "g1", cell: "and2_1", pins: { A: "s", B: "a", X: "c" } },
    { name: "g2", cell: "xor2_1", pins: { A: "a", B: "b", X: "s" } },
  ],
});

test("names become IDs, and every net knows its driver and its readers", () => {
  const design = readDesign(small(), factory);
  expect(design.gates.map(({ id, name, pins }) => ({ id, name, pins }))).toEqual([
    { id: 0, name: "g1", pins: { A: 3, B: 0, X: 2 } },
    { id: 1, name: "g2", pins: { A: 0, B: 1, X: 3 } },
  ]);
  // Nets are numbered by what drives them: first the input ports, then the gates.
  expect(design.nets).toEqual([
    {
      id: 0,
      name: "a",
      driver: { port: "a" },
      sinks: [
        { gate: 0, pin: "B" },
        { gate: 1, pin: "A" },
      ],
    },
    { id: 1, name: "b", driver: { port: "b" }, sinks: [{ gate: 1, pin: "B" }] },
    { id: 2, name: "c", driver: { gate: 0, pin: "X" }, sinks: [{ port: "out" }] },
    {
      id: 3,
      name: "s",
      driver: { gate: 1, pin: "X" },
      sinks: [{ gate: 0, pin: "A" }, { port: "sum" }],
    },
  ]);
  expect(design.ports.map((port) => port.net)).toEqual([0, 1, 2, 3]);
});

/** The error for a design that `change` broke. */
function errorFor(change: (design: DesignFile) => DesignFile): EngineError {
  try {
    readDesign(change(small()), factory);
  } catch (error) {
    if (error instanceof EngineError) return error;
    throw error;
  }
  throw new Error("The broken design was accepted.");
}

const withGate = (at: number, change: object) => (design: DesignFile) => ({
  ...design,
  gates: design.gates.map((gate, i) => (i === at ? { ...gate, ...change } : gate)),
});
const withPort = (at: number, change: object) => (design: DesignFile) => ({
  ...design,
  ports: design.ports.map((port, i) => (i === at ? { ...port, ...change } : port)),
});

describe("a broken design is refused, with the place", () => {
  test.each<[string, (design: DesignFile) => DesignFile, string, string, ErrorPlace]>([
    [
      "an input pin without a net",
      withGate(1, { pins: { A: "a", X: "s" } }),
      "unconnected-pin",
      "Pin B of gate g2 is not connected.",
      { gate: "g2", pin: "B" },
    ],
    [
      "an output pin without a net",
      withGate(1, { pins: { A: "a", B: "b" } }),
      "unconnected-pin",
      "Pin X of gate g2 is not connected.",
      { gate: "g2", pin: "X" },
    ],
    [
      "a pin that the gate does not have",
      withGate(1, { pins: { A: "a", B: "b", C: "b", X: "s" } }),
      "unknown-pin",
      "Gate g2 is of type xor2_1, which has no pin C.",
      { gate: "g2", pin: "C" },
    ],
    [
      "a gate that the factory does not have",
      withGate(1, { cell: "xor3_1" }),
      "unknown-cell",
      "Gate g2 is of type xor3_1, which the factory data does not have.",
      { gate: "g2" },
    ],
    [
      "a gate with the name of something that every object has",
      withGate(1, { cell: "constructor" }),
      "unknown-cell",
      "Gate g2 is of type constructor, which the factory data does not have.",
      { gate: "g2" },
    ],
    [
      "two gates that drive one net",
      withGate(0, { pins: { A: "s", B: "a", X: "s" } }),
      "two-drivers",
      "Net s has two drivers: gate g1 and gate g2.",
      { net: "s" },
    ],
    [
      "a gate that drives the net of an input port",
      withGate(0, { pins: { A: "s", B: "a", X: "b" } }),
      "two-drivers",
      "Net b has two drivers: port b and gate g1.",
      { net: "b" },
    ],
    [
      "a pin that reads a net without a driver",
      withGate(1, { pins: { A: "a", B: "ghost", X: "s" } }),
      "no-driver",
      "Nothing drives net ghost, which pin B of gate g2 reads.",
      { net: "ghost" },
    ],
    [
      "an output port that reads a net without a driver",
      withPort(2, { net: "ghost" }),
      "no-driver",
      "Nothing drives net ghost, which port out reads.",
      { net: "ghost" },
    ],
    [
      "a net that nothing reads",
      withPort(2, { net: "s" }),
      "no-reader",
      "Nothing reads net c.",
      { net: "c" },
    ],
    [
      "two gates with one name",
      withGate(1, { name: "g1" }),
      "same-name",
      "Two gates are called g1.",
      { gate: "g1" },
    ],
    [
      "two ports with one name",
      withPort(3, { name: "a" }),
      "same-name",
      "Two ports are called a.",
      { port: "a" },
    ],
  ])("%s", (_name, change, code, message, place) => {
    const error = errorFor(change);
    expect({ code: error.code, message: error.message, place: error.place }).toEqual({
      code,
      message,
      place,
    });
  });

  test("a loop, with the gates that form it and no others", () => {
    const error = errorFor((design) => ({
      ...design,
      gates: [
        ...design.gates,
        { name: "before", cell: "and2_1", pins: { A: "a", B: "b", X: "t" } },
        { name: "l1", cell: "or2_1", pins: { A: "t", B: "z", X: "x" } },
        { name: "l2", cell: "or2_1", pins: { A: "x", B: "a", X: "y" } },
        { name: "l3", cell: "or2_1", pins: { A: "y", B: "b", X: "z" } },
        { name: "after", cell: "or2_1", pins: { A: "z", B: "b", X: "end" } },
      ],
      ports: [...design.ports, { name: "end", direction: "out", net: "end" }],
    }));
    expect(error.code).toBe("loop");
    expect(error.message).toBe(
      "These gates feed each other in a loop, so they have no settled value: l1, l2, l3.",
    );
    expect(error.place).toEqual({ gate: "l1" });
  });

  test("a gate that feeds itself", () => {
    const error = errorFor(withGate(1, { pins: { A: "s", B: "b", X: "s" } }));
    expect(error.code).toBe("loop");
    expect(error.message).toMatch(/: g2\.$/);
  });

  test("a design without gates", () => {
    const error = errorFor((design) => ({
      ...design,
      gates: [],
      ports: [design.ports[0], { name: "out", direction: "out", net: "a" }],
    }));
    expect(error.code).toBe("no-gates");
    expect(error.message).toBe("The design has no gates, so there is nothing to build.");
  });

  test("a file with a wrong shape", () => {
    expect(errorFor((design) => ({ ...design, name: "" })).message).toBe(
      'design.name should be a text, but it is "".',
    );
  });
});
