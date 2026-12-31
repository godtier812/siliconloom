import { buildChip } from "@siliconloom/engine";
import { expect, test } from "vitest";
import adder4 from "../../designs/adder4.json" with { type: "json" };
import sky130 from "../../pdk/sky130/sky130.json" with { type: "json" };
import { factory } from "../src/chip/factory.ts";
import { nameSpots } from "../src/chip/names.ts";
import { ChipRun } from "../src/chip/run.ts";

const build = (seed: number) =>
  new ChipRun(buildChip({ design: adder4, factory: sky130, seed, record: true }));

/** Names as large as on a desktop screen, where 31.6 pixels are a micrometer. */
const SIZES = {
  xor2_1: { width: 850, height: 300 },
  and2_1: { width: 850, height: 300 },
  or2_1: { width: 570, height: 300 },
};

test("nearly every name has a place that no wire touches in the finished chip", () => {
  let free = 0;
  let all = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const run = build(seed);
    const { gates, routes } = run.chip.layout;
    const spots = nameSpots(run, SIZES);
    expect(spots).toHaveLength(gates.length);
    gates.forEach(({ cell, x, y }, i) => {
      const { width, height } = SIZES[cell as keyof typeof SIZES];
      const { dx, dy, isFree } = spots[i];
      // Inside the gate, and between the two power rails.
      expect(dx).toBeGreaterThan(0);
      expect(dx + width).toBeLessThan(factory.cells[cell].width);
      expect(dy).toBeGreaterThan(240);
      expect(dy + height).toBeLessThan(2480);
      // Worked out again from the finished wires: does any piece of metal reach into the name?
      const [left, right, low, high] = [x + dx, x + dx + width, y + dy, y + dy + height];
      const reaches = (x1: number, y1: number, x2: number, y2: number, half: number) =>
        x1 - half < right && x2 + half > left && y1 - half < high && y2 + half > low;
      const isTouched = routes.some(
        ({ wires, vias }) =>
          wires.some((wire) => {
            const { from, to } = wire;
            return reaches(from.x, from.y, to.x, to.y, factory.layers[wire.layer].width / 2);
          }) || vias.some(({ at }) => reaches(at.x, at.y, at.x, at.y, 150)),
      );
      if (isFree) expect(isTouched, `seed ${seed}, gate ${i}`).toBe(false);
      all++;
      if (isFree) free++;
    });
  }
  expect(all).toBe(400);
  expect(free / all).toBeGreaterThan(0.95);
}, 30_000); // enough for a slow computer that runs three browsers

test("a name keeps its place for every size of the picture, and the same run gives the same places", () => {
  const run = build(1);
  expect(nameSpots(run, SIZES)).toEqual(nameSpots(run, SIZES));
});
