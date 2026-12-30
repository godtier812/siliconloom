import {
  buildChip,
  ChipReplay,
  type ChipResult,
  inputBits,
  type MetalLayer,
  readDesign,
  readFactory,
} from "@siliconloom/engine";
import { describe, expect, test } from "vitest";
import adder4 from "../../designs/adder4.json" with { type: "json" };
import mult8 from "../../designs/mult8.json" with { type: "json" };
import sky130 from "../../pdk/sky130/sky130.json" with { type: "json" };
import { LAYERS } from "../src/chip/run.ts";
import {
  checkedPicture,
  emptyPicture,
  pilePicture,
  signalPicture,
  stillOf,
  wallPicture,
} from "../src/chip/still.ts";

/** Everything in the picture, read back from its text and turned into nanometers again. */
function read(svg: string, { layout }: ChipResult) {
  const top = layout.floorplan.core.y2;
  const nm = (x: string, y: string) => ({ x: 10 * Number(x), y: top - 10 * Number(y) });
  const path = (id: string) => new RegExp(`<path id="${id}" d="([^"]*)"`).exec(svg)?.[1] ?? "";
  const wires = LAYERS.flatMap((layer) =>
    [...path(`t-${layer}`).matchAll(/M(-?\d+) (-?\d+)([hv])(-?\d+)/g)].map(([, x, y, way, by]) => {
      const from = nm(x, y);
      const to =
        way === "h"
          ? { x: from.x + 10 * Number(by), y: from.y }
          : { x: from.x, y: from.y - 10 * Number(by) };
      return { layer, from, to };
    }),
  );
  const knots = LAYERS.flatMap((upper) =>
    [...path(`t-${upper}-knots`).matchAll(/M(-?\d+) (-?\d+)h0/g)].map(([, x, y]) => ({
      upper,
      at: nm(x, y),
    })),
  );
  const gates = [...svg.matchAll(/<use href="#t-(\w+_1)" x="(\d+)" y="(\d+)"/g)].map(
    ([, cell, x, y]) => ({ cell, ...nm(x, y) }),
  );
  const ports = [...svg.matchAll(/<text x="(\d+)"[^>]*>(\w+)</g)].map(([, x, name]) => ({
    name,
    x: 10 * Number(x),
  }));
  return { wires, knots, gates, ports };
}

const sorted = (items: readonly object[]) => items.map((item) => JSON.stringify(item)).sort();

test.each([
  ["adder4", adder4, 4],
  ["mult8", mult8, 3],
])(
  "the still picture of %s holds exactly the gates and the metal of the chip",
  (_, design, seed) => {
    const chip = buildChip({ design, factory: sky130, seed });
    const { layout } = chip;
    const found = read(stillOf(chip, "t", "A chip"), chip);
    expect(sorted(found.wires)).toEqual(sorted(layout.routes.flatMap(({ wires }) => wires)));
    const above: Record<string, MetalLayer> = {
      li1: "met1",
      met1: "met2",
      met2: "met3",
      met3: "met4",
    };
    const vias = layout.routes.flatMap((route) => route.vias);
    expect(sorted(found.knots)).toEqual(
      sorted(vias.map(({ lower, at }) => ({ upper: above[lower], at }))),
    );
    // The picture measures from the top, so it places a gate by its upper left corner.
    expect(sorted(found.gates)).toEqual(
      sorted(layout.gates.map(({ cell, x, y }) => ({ cell, x, y: y + 2720 }))),
    );
    expect(sorted(found.ports)).toEqual(
      sorted(layout.floorplan.ports.map(({ port, at }) => ({ name: port, x: at.x }))),
    );
  },
  30_000, // enough for a slow computer that runs three browsers
);

describe("the pictures along the road", () => {
  const signals = [inputBits(readDesign(adder4, readFactory(sky130)), { a: 15, b: 0, cin: 1 })];
  const chip = buildChip({ design: adder4, factory: sky130, seed: 1, record: true, signals });
  const { layout } = chip;
  /** All places of a path that is made of dots, in nanometers. */
  const dotsIn = (svg: string, name: string) => {
    const path = new RegExp(`<path class="${name}" d="([^"]*)"`).exec(svg)![1];
    const top = layout.floorplan.core.y2;
    return [...path.matchAll(/M(-?\d+) (-?\d+)h0/g)].map(([, x, y]) => ({
      x: 10 * Number(x),
      y: top - 10 * Number(y),
    }));
  };
  /** The length of all lines in the paths of a class, in nanometers. */
  const lengthIn = (svg: string, name: string) =>
    [...svg.matchAll(new RegExp(`<path class="${name}" d="([^"]*)"`, "g"))]
      .flatMap(([, path]) => path.match(/[hv]-?\d+/g) ?? [])
      .reduce((sum, part) => sum + 10 * Math.abs(Number(part.slice(1))), 0);

  test("a chip can be shown without its upper layers", () => {
    const [all, lower] = [stillOf(chip, "t", ""), stillOf(chip, "t", "", 1)];
    expect(read(lower, chip).wires).toEqual(
      read(all, chip).wires.filter(({ layer }) => layer === "met1"),
    );
    expect(read(lower, chip).wires.length).toBeGreaterThan(20);
    expect(read(lower, chip).gates).toEqual(read(all, chip).gates);
  });

  test("a wall shows the metal of several chips, each one in its own place", () => {
    const chips = [1, 2, 3, 4].map((seed) => buildChip({ design: adder4, factory: sky130, seed }));
    const svg = wallPicture(chips, 2, "t", "");
    const parts = svg.split('<g transform="translate(').slice(1);
    expect(parts).toHaveLength(4);
    expect(new Set(parts.map((part) => part.slice(0, part.indexOf(")")))).size).toBe(4);
    chips.forEach(({ stats }, i) => {
      expect(lengthIn(parts[i], "met1 thin") + lengthIn(parts[i], "met2 thin")).toBe(
        stats.wireLength - upper(chips[i]),
      );
    });
  });
  /** The length of the few wires on met3 and met4. */
  const upper = ({ layout }: ChipResult) =>
    layout.routes
      .flatMap(({ wires }) => wires)
      .filter(({ layer }) => layer === "met3" || layer === "met4")
      .reduce((sum, { from, to }) => sum + (to.x - from.x) + (to.y - from.y), 0);

  test("before the floorplan, there is a pile with every gate of the design", () => {
    const svg = pilePicture(layout.design, "t", "");
    const uses = [...svg.matchAll(/<use href="#t-(\w+_1)"/g)].map(([, cell]) => cell);
    expect(uses.sort()).toEqual(layout.design.gates.map(({ cell }) => cell).sort());
  });

  test("the empty chip has rows and ports, but no gate and no metal", () => {
    const svg = emptyPicture(layout, "t", "");
    expect(svg).not.toContain("<use");
    const rails = /<path class="rail" d="([^"]*)"/.exec(svg)![1].match(/M/g)!;
    expect(rails).toHaveLength(layout.floorplan.rows.length + 1);
    expect(svg.match(/<text/g)).toHaveLength(layout.floorplan.ports.length);
  });

  test("the checked chip marks every pin that the metal reaches", () => {
    const svg = checkedPicture(chip, "t", "");
    const contacts = layout.routes
      .flatMap(({ vias }) => vias)
      .filter(({ lower }) => lower === "li1")
      .map(({ at }) => at);
    expect(contacts).toHaveLength(60);
    expect(sorted(dotsIn(svg, "reached"))).toEqual(sorted(contacts));
    expect(lengthIn(svg, "plain")).toBe(chip.stats.wireLength);
  });

  test("it refuses to draw a checked chip if the check has found a fault", () => {
    const [first, ...others] = chip.checks;
    const broken = { ...chip, checks: [{ ...first, status: "failed" as const }, ...others] };
    expect(() => checkedPicture(broken, "t", "")).toThrow("fault");
  });

  test("with signals, the nets at 1 are bright and the others dark", () => {
    const replay = new ChipReplay(layout.design, chip.log!);
    const { value } = replay.momentAt(replay.length);
    const svg = signalPicture(layout, value, "t", "");
    const lengthOf = (wanted: number) =>
      layout.routes
        .filter((_, net) => value[net] === wanted)
        .flatMap(({ wires }) => wires)
        .reduce((sum, { from, to }) => sum + (to.x - from.x) + (to.y - from.y), 0);
    expect(lengthOf(1)).toBeGreaterThan(20_000);
    expect(lengthOf(0)).toBeGreaterThan(20_000);
    expect(lengthIn(svg, "thread one")).toBe(lengthOf(1));
    expect(lengthIn(svg, "thread zero")).toBe(lengthOf(0));
  });
});

test("each kind of gate has its own weave: across, upright or slanted", () => {
  const svg = stillOf(buildChip({ design: adder4, factory: sky130, seed: 4 }), "t", "");
  const weave = (cell: string) =>
    new RegExp(`<g id="t-${cell}">.*?class="still-weave" d="([^"]+)"`).exec(svg)![1];
  expect(weave("and2_1")).toMatch(/^(M\d+ \d+h\d+)+$/);
  expect(weave("or2_1")).toMatch(/^(M\d+ \d+v\d+)+$/);
  expect(weave("xor2_1")).toMatch(/^(M\d+ \d+L\d+ \d+)+$/);
});

test("every layer is drawn, from the lowest to the highest", () => {
  const chip = buildChip({ design: adder4, factory: sky130, seed: 4 });
  const svg = stillOf(chip, "t", "");
  const drawn = [...svg.matchAll(/<g class="(met\d)">(.*?)<\/g>/g)];
  expect(drawn.map(([, layer]) => layer)).toEqual([...LAYERS]);
  for (const [, layer, uses] of drawn) {
    for (const look of ["edge", "thread", "twist"]) {
      expect(uses).toContain(`<use href="#t-${layer}" class="${look}"/>`);
    }
    for (const look of ["knot-edge", "knot", "knot-core"]) {
      expect(uses).toContain(`<use href="#t-${layer}-knots" class="${look}"/>`);
    }
  }
});

test("two pictures on one page do not share names, and the label is safe to write into a page", () => {
  const chip = buildChip({ design: adder4, factory: sky130, seed: 1 });
  const [one, other] = [stillOf(chip, "one", 'a "b" <c>'), stillOf(chip, "other", "")];
  const names = (svg: string) => [...svg.matchAll(/ id="([^"]*)"/g)].map(([, name]) => name);
  expect(names(one).length).toBeGreaterThan(5);
  expect(names(one).filter((name) => names(other).includes(name))).toEqual([]);
  expect(one).toContain('aria-label="a &quot;b&quot; &lt;c>"');
});
