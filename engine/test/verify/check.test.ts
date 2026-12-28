import { describe, expect, test } from "vitest";
import {
  type CheckResult,
  type Factory,
  gateId,
  type GateId,
  type Layout,
  type NetId,
  netId,
  type NetRoute,
  type PlacedGate,
} from "../../src/core/types.ts";
import { checkLayout } from "../../src/verify/check.ts";
import { factory } from "../samples.ts";
import { A, at, B, closeVias, FIRST, N, SECOND, tiny, via, wire, Y } from "./tiny-layout.ts";

const failed = (results: readonly CheckResult[]) =>
  results.filter(({ status }) => status === "failed").map(({ id }) => id);

/** Every fault that one check found, and only what it says about gates and nets. */
function faultsOf(results: readonly CheckResult[], id: string) {
  return results
    .find((result) => result.id === id)!
    .faults.map(({ gates = [], nets = [] }) => ({ gates: [...gates], nets: [...nets] }));
}

const withGate = (gate: GateId, change: Partial<PlacedGate>): Layout => ({
  ...tiny,
  gates: tiny.gates.map((placed) => (placed.gate === gate ? { ...placed, ...change } : placed)),
});
const withRoute = (
  net: NetId,
  change: (route: NetRoute) => Partial<NetRoute>,
  from = tiny,
): Layout => ({
  ...from,
  routes: from.routes.map((route) => (route.net === net ? { ...route, ...change(route) } : route)),
});
const withoutWire = (net: NetId, index: number) =>
  withRoute(net, ({ wires }) => ({ wires: wires.filter((_, i) => i !== index) }));
const withoutVia = (net: NetId, index: number) =>
  withRoute(net, ({ vias }) => ({ vias: vias.filter((_, i) => i !== index) }));
const withWire = (net: NetId, ...extra: NetRoute["wires"]) =>
  withRoute(net, ({ wires }) => ({ wires: [...wires, ...extra] }));
const withVia = (net: NetId, ...extra: NetRoute["vias"]) =>
  withRoute(net, ({ vias }) => ({ vias: [...vias, ...extra] }));

describe("a correct layout", () => {
  test.each([
    ["with wires on all four layers", tiny],
    ["with two vias of different nets one step apart", closeVias],
  ])("%s passes every check that runs", (_name, layout) => {
    const results = checkLayout(layout, factory);
    expect(results.map(({ id, status }) => [id, status])).toEqual([
      ["same-gates", "passed"],
      ["gate-position", "passed"],
      ["gate-overlap", "passed"],
      ["illegal-wire", "passed"],
      ["short", "passed"],
      ["open", "passed"],
      ["spacing", "not run"],
      ["drc", "not run"],
      ["lvs", "not run"],
    ]);
    expect(results.flatMap(({ faults }) => faults)).toEqual([]);
  });

  test("every check says in words what it found", () => {
    for (const { name, summary } of checkLayout(tiny, factory)) {
      expect(name).toMatch(/^[A-Z]/);
      expect(summary).toMatch(/^[A-Z].*\.$/);
    }
  });
});

describe("faults in the placement", () => {
  test("a gate on top of another", () => {
    const results = checkLayout(withGate(FIRST, { x: 2 * 460, y: 0, flipped: false }), factory);
    expect(faultsOf(results, "gate-overlap")).toEqual([{ gates: [FIRST, SECOND], nets: [] }]);
    expect(failed(results)).not.toContain("gate-position");
  });

  test("two gates side by side do not overlap", () => {
    const results = checkLayout(withGate(FIRST, { x: 6 * 460, y: 0, flipped: false }), factory);
    expect(faultsOf(results, "gate-overlap")).toEqual([]);
  });

  test.each<[string, Partial<PlacedGate>]>([
    ["between two sites", { x: 4.5 * 460 }],
    ["5 nm off", { x: 4 * 460 + 5 }],
    ["between two rows", { y: 2720 + 340 }],
    ["above the top row", { y: 2 * 2720 }],
    ["below the bottom row", { y: -2720 }],
    ["past the right end", { x: 8 * 460 }],
    ["past the left end", { x: -460 }],
    ["not flipped in a flipped row", { flipped: false }],
  ])("a gate %s", (_name, change) => {
    const results = checkLayout(withGate(FIRST, change), factory);
    expect(faultsOf(results, "gate-position")).toEqual([{ gates: [FIRST], nets: [] }]);
  });

  test("a missing gate", () => {
    const results = checkLayout({ ...tiny, gates: [tiny.gates[0]] }, factory);
    expect(faultsOf(results, "same-gates")).toEqual([{ gates: [SECOND], nets: [] }]);
  });

  test("an extra gate", () => {
    const extra = { gate: gateId(2), cell: "or2_1", x: 7 * 460, y: 0, flipped: false };
    const results = checkLayout({ ...tiny, gates: [...tiny.gates, extra] }, factory);
    expect(faultsOf(results, "same-gates")).toEqual([{ gates: [gateId(2)], nets: [] }]);
  });

  test("a gate that is there twice", () => {
    const twin = { ...tiny.gates[1], x: 7 * 460 };
    const results = checkLayout({ ...tiny, gates: [...tiny.gates, twin] }, factory);
    expect(faultsOf(results, "same-gates")).toEqual([{ gates: [SECOND], nets: [] }]);
  });

  test.each([["xor2_1"], ["nand2_1"], ["constructor"]])("a gate of the wrong kind, %s", (cell) => {
    const results = checkLayout(withGate(SECOND, { cell }), factory);
    expect(faultsOf(results, "same-gates")).toEqual([{ gates: [SECOND], nets: [] }]);
  });
});

describe("cut connections", () => {
  // Net b leads from its port through all layers to a pin of each gate.
  test.each([
    ["the wire on met2", 0],
    ["the wire on met3", 1],
    ["the wire on met4", 2],
  ])("%s is missing", (_name, index) => {
    const results = checkLayout(withoutWire(B, index), factory);
    expect(faultsOf(results, "open")).toEqual([
      { gates: index === 0 ? [FIRST, SECOND] : [SECOND], nets: [B] },
    ]);
  });

  test.each([0, 1, 2, 3, 4, 5, 6, 7])("via %i of net b is missing", (index) => {
    const results = checkLayout(withoutVia(B, index), factory);
    expect(faultsOf(results, "open")).toEqual([{ gates: [index < 2 ? FIRST : SECOND], nets: [B] }]);
    expect(failed(results)).not.toContain("short");
  });

  test("the fault lists the pins that no longer get a value", () => {
    const [fault] = checkLayout(withoutVia(B, 3), factory).find(({ id }) => id === "open")!.faults;
    expect(fault.cutOff).toEqual([{ gate: SECOND, pin: "B" }]);
    expect(fault.message).toBe("Net b does not reach pin B of gate second.");
  });

  test("an output port is cut off", () => {
    const [fault] = checkLayout(withoutWire(Y, 0), factory).find(({ id }) => id === "open")!.faults;
    expect(fault.cutOff).toEqual([{ port: "y" }]);
    expect(fault.message).toBe("Net y does not reach port y.");
  });

  test("a net without any metal", () => {
    const results = checkLayout(
      withRoute(N, () => ({ wires: [], vias: [] })),
      factory,
    );
    expect(faultsOf(results, "open")).toEqual([{ gates: [SECOND], nets: [N] }]);
    const routes = tiny.routes.filter(({ net }) => net !== N);
    expect(faultsOf(checkLayout({ ...tiny, routes }, factory), "open")).toEqual([
      { gates: [SECOND], nets: [N] },
    ]);
  });

  // Two faults: the pin that gets no value, and the contact that leads nowhere.
  const offItsPin = [
    { gates: [SECOND], nets: [N] },
    { gates: [], nets: [N] },
  ];

  test("a contact that moved off its pin, onto no metal at all", () => {
    // It moved along the wire on met1, so everything above the contact still hangs together.
    const moved = withRoute(N, ({ vias }) => ({ vias: [...vias.slice(0, 3), via("li1", 7, 2)] }));
    const results = checkLayout(moved, factory);
    expect(faultsOf(results, "open")).toEqual(offItsPin);
    expect(failed(results)).toEqual(["open"]);
  });

  test("a contact that hangs over the edge of its pin by 5 nm", () => {
    const cell = factory.cells["or2_1"];
    const withPinFrom = (x1: number) => {
      const metal = [{ x1, y1: 765, x2: 1275, y2: 1325 }];
      const pins = { ...cell.pins, A: { ...cell.pins["A"], metal } };
      return { ...factory, cells: { ...factory.cells, or2_1: { ...cell, pins } } };
    };
    // The contact reaches from x 1065 to 1235 inside the gate.
    expect(faultsOf(checkLayout(tiny, withPinFrom(1065)), "open")).toEqual([]);
    expect(faultsOf(checkLayout(tiny, withPinFrom(1070)), "open")).toEqual(offItsPin);
  });

  test("a loose piece of metal", () => {
    const results = checkLayout(withWire(A, wire("met2", at(10, 3), at(10, 6))), factory);
    expect(faultsOf(results, "open")).toEqual([{ gates: [], nets: [A] }]);
    expect(failed(results)).toEqual(["open"]);
  });

  test("a net may take a detour, as long as everything hangs together", () => {
    const around = withRoute(N, ({ vias }) => ({
      wires: [
        wire("met2", at(8, 9), at(8, 6)),
        wire("met1", at(8, 6), at(9, 6)),
        wire("met2", at(9, 6), at(9, 4)),
        wire("met1", at(9, 4), at(8, 4)),
        wire("met2", at(8, 4), at(8, 2)),
        wire("met1", at(8, 2), at(3, 2)),
      ],
      vias: [...vias, via("met1", 8, 6), via("met1", 9, 6), via("met1", 9, 4), via("met1", 8, 4)],
    }));
    expect(failed(checkLayout(around, factory))).toEqual([]);
  });
});

describe("shorts", () => {
  test("a wire across another net", () => {
    const results = checkLayout(withWire(Y, wire("met1", at(5, 1), at(5, 3))), factory);
    expect(faultsOf(results, "short")).toEqual([{ gates: [], nets: [N, Y] }]);
  });

  test("a wire above another net, on another layer, is fine", () => {
    // Along the way it passes over the wires of net b on met3 and of net n on met1.
    const results = checkLayout(withWire(A, wire("met2", at(4, 12), at(4, 1))), factory);
    expect(failed(results)).toEqual([]);
  });

  test("two nets on each layer", () => {
    const cases: [string, Layout, NetId[]][] = [
      ["met1", withWire(A, wire("met1", at(4, 12), at(6, 12))), [A, B]],
      ["met2", withWire(Y, wire("met2", at(8, 1), at(8, 3))), [N, Y]],
      ["met3", withWire(A, wire("met3", at(2, 11), at(3, 11))), [A, B]],
      ["met4", withWire(N, wire("met4", at(1, 5), at(1, 6))), [B, N]],
    ];
    for (const [layer, layout, nets] of cases) {
      expect(faultsOf(checkLayout(layout, factory), "short"), layer).toEqual([{ gates: [], nets }]);
    }
  });

  test("a wire on a power rail", () => {
    const results = checkLayout(withWire(N, wire("met1", at(9, 8), at(11, 8))), factory);
    const { faults } = results.find(({ id }) => id === "short")!;
    expect(faults.map(({ message }) => message)).toEqual(["Net n touches power VPWR on met1."]);
    expect(faults[0].nets).toEqual([N]);
  });

  test("a power rail also runs where no gate stands", () => {
    // Row 0 has no gate from site 6 on, and rows 0 and 1 share the rail between them.
    for (const j of [0, 7, 8, 15]) {
      const results = checkLayout(withWire(N, wire("met1", at(9, j), at(10, j))), factory);
      expect(failed(results), `line ${j}`).toContain("short");
    }
    for (const j of [1, 6, 9, 14]) {
      const results = checkLayout(withWire(N, wire("met1", at(9, j), at(10, j))), factory);
      expect(failed(results), `line ${j}`).toEqual(["open"]); // only loose metal
    }
  });

  test("a contact on a pin of another net", () => {
    const results = checkLayout(withVia(N, via("li1", 5, 2)), factory);
    expect(faultsOf(results, "short")).toEqual([{ gates: [], nets: [N, Y] }]);
  });

  test("a contact on metal inside a gate", () => {
    // In an or2_1, x 1145 to 1475 and y 1835 to 2635 is power, and x 270 to 1695, y 1495 to 1665 is inside.
    const inside = checkLayout(withVia(N, via("li1", 2, 4)), factory);
    expect(faultsOf(inside, "short")).toEqual([{ gates: [SECOND], nets: [N] }]);
    const power = checkLayout(withVia(N, via("li1", 3, 6)), factory);
    const { faults } = power.find(({ id }) => id === "short")!;
    expect(faults.map(({ message }) => message)).toEqual(["Net n touches power VPWR on li1."]);
  });

  test("a wire reaches half its width past both of its ends", () => {
    // Two wires on one line, with one grid step between their end points. The gap closes only when both
    // are as wide as that step. Real wires are much narrower, so the width is changed here.
    const touches = (layer: "met1" | "met2", width: number, pair: NetRoute["wires"]) => {
      const layers = { ...factory.layers, [layer]: { ...factory.layers[layer], width } };
      const routes = [A, Y].map((net, i) => ({ net, wires: [pair[i]], vias: [] }));
      const layout = { ...tiny, routes: [...tiny.routes, ...routes] };
      return faultsOf(checkLayout(layout, { ...factory, layers }), "short").some(
        ({ nets }) => nets.includes(A) && nets.includes(Y),
      );
    };
    const sideways = [wire("met1", at(7, 5), at(8, 5)), wire("met1", at(9, 5), at(10, 5))];
    expect([450, 460].map((width) => touches("met1", width, sideways))).toEqual([false, true]);
    const upward = [wire("met2", at(10, 3), at(10, 4)), wire("met2", at(10, 5), at(10, 6))];
    expect([330, 340].map((width) => touches("met2", width, upward))).toEqual([false, true]);
  });

  test("two nets that touch only at a corner", () => {
    // With pads as large as one grid cell, vias on diagonal neighbors touch at exactly one point.
    const pads = (width: number, height: number): Factory => ({
      ...factory,
      vias: factory.vias.map((rules) =>
        rules.name === "L1M1_PR" ? { ...rules, upperPad: { width, height } } : rules,
      ),
    });
    const layout = withVia(Y, via("li1", 9, 3));
    const beside = {
      ...layout,
      routes: [...layout.routes, { net: A, wires: [], vias: [via("li1", 10, 4)] }],
    };
    const shortOf = (rules: Factory) =>
      faultsOf(checkLayout(beside, rules), "short").filter(({ nets }) => nets.includes(A));
    expect(shortOf(pads(460, 340))).toEqual([{ gates: [], nets: [A, Y] }]);
    expect(shortOf(pads(450, 340))).toEqual([]);
    expect(shortOf(pads(460, 330))).toEqual([]);
  });

  test("the standard via between met2 and met3 touches a via of another net one step above", () => {
    const standard: Factory = {
      ...factory,
      vias: factory.vias.map((rules) => {
        const { width, height } = rules.lowerPad;
        const isRotated = rules.name === "M2M3_PR_R";
        return isRotated ? { ...rules, lowerPad: { width: height, height: width } } : rules;
      }),
    };
    const results = checkLayout(closeVias, standard);
    expect(failed(results)).toEqual(["short"]);
    expect(faultsOf(results, "short")).toEqual([{ gates: [], nets: [A, B] }]);
    const [{ at: place }] = results.find(({ id }) => id === "short")!.faults;
    expect(place!.y2 - place!.y1).toBe(5);
  });
});

describe("shapes of one net that only just meet", () => {
  // Net y without its wire on met2. The pad of its via, made larger here, has to reach the port itself.
  // The metal of the port reaches from x 2460 to 2600 and up to y 240.
  const cutOff = (line: number, width: number, height: number) => {
    const vias = factory.vias.map((rules) =>
      rules.name === "M1M2_PR" ? { ...rules, upperPad: { width, height } } : rules,
    );
    const layout = withRoute(Y, () => ({
      wires: line === 5 ? [] : [wire("met1", at(5, 1), at(line, 1))],
      vias: [via("li1", 5, 1), via("met1", line, 1)],
    }));
    return faultsOf(checkLayout(layout, { ...factory, vias }), "open");
  };
  const isCutOff = [{ gates: [], nets: [Y] }];

  test("an edge connects them, and a gap of 5 nm does not", () => {
    expect(cutOff(5, 260, 540)).toEqual([]);
    expect(cutOff(5, 260, 530)).toEqual(isCutOff);
  });

  test("a corner does not connect them", () => {
    expect(cutOff(6, 780, 540)).toEqual(isCutOff);
    expect(cutOff(6, 790, 540)).toEqual([]); // now they share an edge of 5 nm
  });
});

describe("illegal wires", () => {
  const { x, y } = at(9, 3);
  test.each<[string, NetRoute["wires"][number]]>([
    ["off the grid sideways", wire("met2", { x: x + 5, y }, { x: x + 5, y: y + 340 })],
    ["off the grid upward", wire("met1", { x, y: y + 5 }, { x: x + 460, y: y + 5 })],
    ["ending between two grid points", wire("met1", { x, y }, { x: x + 230, y })],
    ["running upward on met1", wire("met1", at(9, 3), at(9, 4))],
    ["running sideways on met2", wire("met2", at(9, 3), at(10, 3))],
    ["running upward on met3", wire("met3", at(9, 3), at(9, 5))],
    ["running sideways on met4", wire("met4", at(9, 3), at(11, 3))],
    ["running diagonally", wire("met2", at(9, 3), at(10, 4))],
    ["on a line that met3 does not use", wire("met3", at(9, 4), at(10, 4))],
    ["on a line that met4 does not use", wire("met4", at(10, 3), at(10, 4))],
    ["without a length", wire("met2", at(9, 3), at(9, 3))],
    ["past the right edge", wire("met1", at(10, 3), at(12, 3))],
    ["past the left edge", wire("met1", at(-1, 11), at(0, 11))],
    ["past the bottom edge", wire("met2", at(9, 0), at(9, -1))],
    ["past the top edge", wire("met2", at(9, 15), at(9, 16))],
  ])("a wire %s", (_name, extra) => {
    const results = checkLayout(withWire(N, extra), factory);
    expect(faultsOf(results, "illegal-wire")).toEqual([{ gates: [], nets: [N] }]);
  });

  test.each<[string, NetRoute["vias"][number]]>([
    ["off the grid", { lower: "met1", at: { x: at(8, 5).x, y: at(8, 5).y + 5 } }],
    ["to met3 on a line that met3 does not use", via("met2", 8, 4)],
    ["to met4 on a line that met4 does not use", via("met3", 8, 5)],
    ["outside the chip", via("met1", 12, 5)],
  ])("a via %s", (_name, extra) => {
    const results = checkLayout(withVia(N, extra), factory);
    expect(faultsOf(results, "illegal-wire")).toEqual(
      expect.arrayContaining([{ gates: [], nets: [N] }]),
    );
  });

  test("a via with metal on one side only", () => {
    const above = checkLayout(withVia(N, via("met1", 8, 5)), factory); // no metal on met1
    expect(faultsOf(above, "illegal-wire")).toEqual([{ gates: [], nets: [N] }]);
    const below = checkLayout(withVia(N, via("met1", 6, 2)), factory); // no metal on met2
    expect(faultsOf(below, "illegal-wire")).toEqual([{ gates: [], nets: [N] }]);
    const messages = [above, below].map(
      (results) => results.find(({ id }) => id === "illegal-wire")!.faults[0].message,
    );
    expect(messages).toEqual([
      "A via of net n from met1 to met2 has no metal on met1.",
      "A via of net n from met1 to met2 has no metal on met2.",
    ]);
  });

  test("the same via drawn twice does not count as its own metal", () => {
    const twice = checkLayout(withVia(N, via("met1", 8, 5), via("met1", 8, 5)), factory);
    expect(faultsOf(twice, "illegal-wire")).toEqual([{ gates: [], nets: [N] }]);
  });

  test("metal of a net that the design does not have", () => {
    const ghost = { net: netId(9), wires: [wire("met2", at(10, 3), at(10, 5))], vias: [] };
    const results = checkLayout({ ...tiny, routes: [...tiny.routes, ghost] }, factory);
    expect(faultsOf(results, "illegal-wire")).toEqual([{ gates: [], nets: [netId(9)] }]);
  });
});
