/**
 * docs/LIMITS.md says that in nearly every chip some metal is closer together than the factory allows. This
 * measures it. Once the router keeps the distance, this test has to turn around, and the document with it.
 */
import { expect, test } from "vitest";
import adder4 from "../../../designs/adder4.json" with { type: "json" };
import sky130 from "../../../pdk/sky130/sky130.json" with { type: "json" };
import { buildChip } from "../../src/chip/build.ts";
import type { Layout, MetalLayer } from "../../src/core/types.ts";
import { drawMetal } from "../../src/verify/metal.ts";
import { factory } from "../samples.ts";

/** How many pairs of metal shapes of different nets are closer than the rule of their layer. */
function tooClose(layout: Layout): number {
  const { shapes } = drawMetal(layout, factory);
  let count = 0;
  for (const layer of ["met1", "met2", "met3", "met4"] satisfies MetalLayer[]) {
    const { spacing } = factory.layers[layer];
    const own = shapes.filter((shape) => shape.layer === layer);
    own.forEach(({ rect: a, owner }, i) => {
      for (const { rect: b, owner: other } of own.slice(i + 1)) {
        if (owner === other) continue;
        const across = Math.max(0, b.x1 - a.x2, a.x1 - b.x2);
        const up = Math.max(0, b.y1 - a.y2, a.y1 - b.y2);
        if (across * across + up * up < spacing * spacing) count++;
      }
    });
  }
  return count;
}

test("in nearly every chip, some metal is closer together than the factory allows", () => {
  const seeds = Array.from({ length: 30 }, (_, i) => i + 1);
  const chips = seeds.map((seed) => buildChip({ design: adder4, factory: sky130, seed }));
  const affected = chips.filter(({ layout }) => tooClose(layout) > 0).length;
  expect(affected).toBeGreaterThanOrEqual(27);
  // The checker does not look at this yet, and says so.
  for (const { checks } of chips) {
    expect(checks.find(({ id }) => id === "spacing")!.status).toBe("not run");
  }
}, 30_000); // enough for a slow computer that runs three browsers
