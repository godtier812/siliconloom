import { buildChip } from "@siliconloom/engine";
import { expect, test } from "vitest";
import adder4 from "../../designs/adder4.json" with { type: "json" };
import sky130 from "../../pdk/sky130/sky130.json" with { type: "json" };
import { WireEstimate } from "../../engine/src/place/estimate.ts";
import { factory } from "../src/chip/factory.ts";
import { boxOf } from "../src/chip/places.ts";
import { ChipRun } from "../src/chip/run.ts";
import { boxPicture } from "../src/chip/still.ts";

const run = new ChipRun(buildChip({ design: adder4, factory: sky130, seed: 1, record: true }));
const { layout } = run.chip;
const place = run.replay.stages.find(({ stage }) => stage === "place")!;
/** All gates are down after one event for the stage and one for each gate. */
const start = place.start + 1 + layout.gates.length;

test.each([
  ["at the start", start],
  ["halfway", Math.round((start + place.end) / 2)],
  ["at the end", place.end],
])("half the way around each net's box equals the placer's own estimate, %s", (_, step) => {
  const moment = run.replay.momentAt(step);
  const estimate = new WireEstimate(layout.design, factory, layout.floorplan);
  let total = 0;
  for (const { id } of layout.design.nets) {
    const { x1, y1, x2, y2 } = boxOf(layout, moment, id);
    const placement = { site: Int32Array.from(moment.site), row: Int32Array.from(moment.row) };
    expect(x2 - x1 + (y2 - y1), `net ${id}`).toBe(estimate.ofNet(id, placement));
    total += x2 - x1 + (y2 - y1);
  }
  const { cooled } = { cooled: moment.estimate }; // before the first temperature, no total is recorded
  if (cooled !== 0) expect(total).toBe(cooled);
});

test("the picture of a net shows its box, all its pins, and every gate at its place", () => {
  const moment = run.replay.momentAt(place.end);
  const net = layout.design.nets.find(({ sinks }) => sinks.length > 1)!;
  const svg = boxPicture(layout, moment, net.id, "b", "A net");
  const { x1, y1, x2, y2 } = boxOf(layout, moment, net.id);
  const top = layout.floorplan.core.y2;
  expect(svg).toContain(
    `<rect class="box" x="${x1 / 10}" y="${(top - y2) / 10}" width="${(x2 - x1) / 10}" height="${(y2 - y1) / 10}"/>`,
  );
  // The two solid sides are the half that counts: one width and one height.
  expect(svg).toContain(
    `<path class="half" d="M${x1 / 10} ${(top - y1) / 10}v${(y1 - y2) / 10}h${(x2 - x1) / 10}"/>`,
  );
  expect(svg.match(/<circle /g)).toHaveLength(1 + net.sinks.length);
  expect(svg.match(/<use /g)).toHaveLength(layout.gates.length);
});
