import { buildChip, type ChipResult, type MetalLayer } from "@siliconloom/engine";
import { expect, test } from "vitest";
import adder4 from "../../designs/adder4.json" with { type: "json" };
import mult8 from "../../designs/mult8.json" with { type: "json" };
import sky130 from "../../pdk/sky130/sky130.json" with { type: "json" };
import { LAYERS } from "../src/chip/run.ts";
import { stillOf } from "../src/chip/still.ts";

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
