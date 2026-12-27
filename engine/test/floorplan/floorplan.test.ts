import { describe, expect, test } from "vitest";
import { readDesign } from "../../src/core/design.ts";
import type { Design, Floorplan } from "../../src/core/types.ts";
import { makeFloorplan } from "../../src/floorplan/floorplan.ts";
import { adder, factory, multiplier } from "../samples.ts";

/** The grid lines of the ports, by name: i counts from the left, j from the bottom. */
const gridLines = ({ ports }: Floorplan) =>
  Object.fromEntries(
    ports.map(({ port, at }) => [port, { i: (at.x - 230) / 460, j: (at.y - 170) / 340 }]),
  );

test("the adder: 6 rows of 36 sites, with its ports where the plan puts them", () => {
  const floorplan = makeFloorplan(adder, factory);
  expect(floorplan.core).toEqual({ x1: 0, y1: 0, x2: 16560, y2: 16320 });
  expect(floorplan.sitesPerRow).toBe(36);
  expect(floorplan.rows).toHaveLength(6);
  const top = { a0: 2, a1: 6, a2: 10, a3: 14, b0: 18, b1: 22, b2: 26, b3: 30, cin: 34 };
  const bottom = { s0: 4, s1: 11, s2: 18, s3: 25, cout: 32 };
  expect(gridLines(floorplan)).toEqual({
    ...Object.fromEntries(Object.entries(top).map(([port, i]) => [port, { i, j: 47 }])),
    ...Object.fromEntries(Object.entries(bottom).map(([port, i]) => [port, { i, j: 0 }])),
  });
});

test("the multiplier: 24 rows of 137 sites", () => {
  const floorplan = makeFloorplan(multiplier, factory);
  expect(floorplan.core).toEqual({ x1: 0, y1: 0, x2: 63020, y2: 65280 });
  expect(floorplan.sitesPerRow).toBe(137);
  expect(floorplan.rows).toHaveLength(24);
});

/** `count` input ports, joined by a chain of OR gates into one output. */
function chain(count: number): Design {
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

describe.each<[string, Design]>([
  ["the adder", adder],
  ["the multiplier", multiplier],
  ["a single gate", chain(2)],
  ["50 gates", chain(51)],
])("rules that hold for every design: %s", (_name, design) => {
  const { core, rows, sitesPerRow, ports } = makeFloorplan(design, factory);

  test("the factory can draw every coordinate", () => {
    const all = [
      ...[core.x1, core.y1, core.x2, core.y2],
      ...rows.map((row) => row.y),
      ...ports.flatMap(({ at }) => [at.x, at.y]),
    ];
    for (const nm of all) expect(nm % 5, `${nm} nm`).toBe(0);
  });

  test("the rows fill the core, and every second one is flipped", () => {
    expect(rows).toEqual(rows.map((_, r) => ({ y: r * 2720, flipped: r % 2 === 1 })));
    expect(core).toEqual({ x1: 0, y1: 0, x2: sitesPerRow * 460, y2: rows.length * 2720 });
  });

  test("every gate fits into a row, and gates fill at most 55% of all sites", () => {
    const widths = design.gates.map(({ cell }) => factory.cells[cell].width / 460);
    expect(sitesPerRow).toBeGreaterThanOrEqual(Math.max(...widths));
    const used = widths.reduce((sum, width) => sum + width, 0);
    expect(used).toBeLessThanOrEqual(0.55 * sitesPerRow * rows.length);
  });

  test("every port sits on its own grid point: inputs at the top edge, outputs at the bottom", () => {
    expect(ports.map(({ port }) => port)).toEqual(design.ports.map(({ name }) => name));
    ports.forEach(({ layer, at }, p) => {
      expect(layer).toBe("met2");
      const i = (at.x - 230) / 460;
      expect(Number.isInteger(i) && i >= 0 && i < sitesPerRow, `line ${i}`).toBe(true);
      expect(at.y).toBe(design.ports[p].direction === "in" ? core.y2 - 170 : 170);
    });
    expect(new Set(ports.map(({ at }) => `${at.x} ${at.y}`)).size).toBe(ports.length);
  });
});

test("a chip with more ports than its gates need gets wider", () => {
  // Reuses one gate, because only the number of ports matters here.
  const [first] = chain(2).ports;
  const design = { ...chain(2), ports: Array.from({ length: 40 }, () => first) };
  const { sitesPerRow, ports } = makeFloorplan(design, factory);
  expect(sitesPerRow).toBe(40);
  expect(ports.map(({ at }) => (at.x - 230) / 460)).toEqual(ports.map((_, i) => i));
});
