/**
 * The factory data in pdk/sky130 against tables that were worked out from the official files on their
 * own, before the script that makes the data existed.
 */
import { describe, expect, test } from "vitest";
import data from "../../../pdk/sky130/sky130.json" with { type: "json" };
import { readFactory } from "../../src/core/factory.ts";

const factory = readFactory(data);
const size = (width: number, height: number) => ({ width, height });

test("the data names its source, its license and that it was trimmed", () => {
  expect(data.source).toBe("https://github.com/google/skywater-pdk-libs-sky130_fd_sc_hd");
  expect(data.commit).toBe("ac7fb61f06e6470b94e8afdf7c25268f62fbd7b1");
  expect(data.license).toContain("Apache License 2.0");
  expect(data.license).toContain("Copyright 2020 The SkyWater PDK Authors");
  expect(data.about).toMatch(/trimmed/i);
});

test("the site, the shared grid and the power rails", () => {
  expect(factory.manufacturingGrid).toBe(5);
  expect(factory.site).toEqual(size(460, 2720));
  expect(factory.grid).toEqual({ x: { first: 230, step: 460 }, y: { first: 170, step: 340 } });
  expect(factory.rails).toEqual([
    { pin: "VGND", y1: -240, y2: 240 },
    { pin: "VPWR", y1: 2480, y2: 2960 },
  ]);
});

test("the metal layers", () => {
  const everyLine = { first: 0, every: 1 };
  const oddLines = { first: 1, every: 2 };
  expect(factory.layers).toEqual({
    met1: {
      direction: "horizontal",
      pitch: 340,
      offset: 170,
      lines: everyLine,
      width: 140,
      spacing: 140,
    },
    met2: {
      direction: "vertical",
      pitch: 460,
      offset: 230,
      lines: everyLine,
      width: 140,
      spacing: 140,
    },
    met3: {
      direction: "horizontal",
      pitch: 680,
      offset: 340,
      lines: oddLines,
      width: 300,
      spacing: 300,
    },
    met4: {
      direction: "vertical",
      pitch: 920,
      offset: 460,
      lines: oddLines,
      width: 300,
      spacing: 300,
    },
  });
});

test("the vias, with the pad between met2 and met3 lying on its side", () => {
  expect(factory.vias).toEqual([
    {
      name: "L1M1_PR",
      lower: "li1",
      upper: "met1",
      cut: size(170, 170),
      lowerPad: size(170, 170),
      upperPad: size(290, 230),
    },
    {
      name: "M1M2_PR",
      lower: "met1",
      upper: "met2",
      cut: size(150, 150),
      lowerPad: size(320, 260),
      upperPad: size(260, 320),
    },
    {
      name: "M2M3_PR_R",
      lower: "met2",
      upper: "met3",
      cut: size(200, 200),
      lowerPad: size(370, 280),
      upperPad: size(330, 330),
    },
    {
      name: "M3M4_PR",
      lower: "met3",
      upper: "met4",
      cut: size(200, 200),
      lowerPad: size(380, 320),
      upperPad: size(330, 330),
    },
  ]);
});

describe("the gates", () => {
  const sixInOneColumn = [510, 850, 1190, 1530, 1870, 2210].map((y) => ({ x: 2070, y }));
  const points = (...all: [number, number][]) => all.map(([x, y]) => ({ x, y }));

  test.each([
    {
      cell: "and2_1",
      width: 2300,
      table: [0, 0, 0, 1],
      A: points([230, 1190], [230, 1530], [690, 1190]),
      B: points([1150, 1190]),
      X: sixInOneColumn,
    },
    {
      cell: "or2_1",
      width: 2300,
      table: [0, 1, 1, 1],
      A: points([1150, 850], [1150, 1190]),
      B: points([230, 850], [230, 1190]),
      X: sixInOneColumn,
    },
    {
      cell: "xor2_1",
      width: 3220,
      table: [0, 1, 1, 0],
      A: points([1150, 1190]),
      B: points([690, 1530], [1150, 1530], [1610, 1530]),
      X: points([2990, 1530], [2990, 1870], [2990, 2210]),
    },
  ])("$cell: size, function and landing points", ({ cell, width, table, A, B, X }) => {
    const found = factory.cells[cell];
    expect(found.name).toBe(`sky130_fd_sc_hd__${cell}`);
    expect([found.width, found.height]).toEqual([width, 2720]);
    expect(found.inputs).toEqual(["A", "B"]);
    expect(found.outputs).toEqual({ X: table });
    expect(Object.keys(found.pins)).toEqual(["A", "B", "X"]);
    expect(found.pins["A"].landings).toEqual(A);
    expect(found.pins["B"].landings).toEqual(B);
    expect(found.pins["X"].landings).toEqual(X);
  });

  // Recounts every landing point another way: paint the pin's metal in 5 nm squares, and look whether
  // a whole contact's worth of squares is painted.
  test.each(Object.keys(factory.cells))("%s: the landing points follow from the metal", (cell) => {
    const { width, height, pins } = factory.cells[cell];
    const { grid, vias } = factory;
    const half = vias[0].cut.width / 2;
    for (const [name, pin] of Object.entries(pins)) {
      const painted = new Set<string>();
      for (const { x1, y1, x2, y2 } of pin.metal) {
        for (let x = x1; x < x2; x += 5) for (let y = y1; y < y2; y += 5) painted.add(`${x} ${y}`);
      }
      const fits = (x: number, y: number) => {
        for (let dx = -half; dx < half; dx += 5) {
          for (let dy = -half; dy < half; dy += 5) {
            if (!painted.has(`${x + dx} ${y + dy}`)) return false;
          }
        }
        return true;
      };
      const landings: { x: number; y: number }[] = [];
      for (let x = grid.x.first; x < width; x += grid.x.step) {
        for (let y = grid.y.first; y < height; y += grid.y.step)
          if (fits(x, y)) landings.push({ x, y });
      }
      expect(pin.landings, `pin ${name}`).toEqual(landings);
    }
  });
});
