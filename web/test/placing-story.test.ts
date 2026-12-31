import { buildChip, type Moment } from "@siliconloom/engine";
import { describe, expect, test } from "vitest";
import adder4 from "../../designs/adder4.json" with { type: "json" };
import sky130 from "../../pdk/sky130/sky130.json" with { type: "json" };
import { WireEstimate } from "../../engine/src/place/estimate.ts";
import { between, PlacingStory } from "../src/algorithms/story.ts";
import { factory } from "../src/chip/factory.ts";
import { boxOf, positionsOf } from "../src/chip/places.ts";
import { ChipRun } from "../src/chip/run.ts";

const stories = [1, 2, 7, 40].map(
  (seed) =>
    new PlacingStory(
      new ChipRun(buildChip({ design: adder4, factory: sky130, seed, record: true })),
    ),
);
const [story] = stories;
const { layout } = story.run.chip;
const { replay } = story.run;
const part = replay.stages.find(({ stage }) => stage === "place")!;

/** The placer's own estimate for all nets, at some moment. */
function engineEstimate({ run }: PlacingStory, { site, row }: Pick<Moment, "site" | "row">) {
  const { design, floorplan } = run.chip.layout;
  const estimate = new WireEstimate(design, factory, floorplan);
  const placement = { site: Int32Array.from(site), row: Int32Array.from(row) };
  return design.nets.reduce((sum, { id }) => sum + estimate.ofNet(id, placement), 0);
}

describe("the wire estimate of the page", () => {
  test("it is the one that the engine recorded, from the random start to the last move", () => {
    for (const each of stories) {
      const { end } = each;
      const random = () => each.start + 1 + Math.floor(Math.random() * (end - each.start - 1));
      for (const step of [each.start + 1, random(), random(), random(), end]) {
        const positions = each.positionsAt(step);
        expect(each.estimateOf(positions), `step ${step}`).toBe(
          each.run.replay.momentAt(step).estimate,
        );
      }
      expect(each.estimateOf(each.positionsAt(each.start))).toBe(each.coolings[0].estimate);
      expect(each.estimateOf(each.positionsAt(end))).toBe(each.run.chip.stats.estimate);
    }
  });

  test("while gates are still missing, a net counts from its second end on", () => {
    const empty = layout.design.gates.map(() => undefined);
    // Only the ports have a place, and none of them shares a net with another one.
    expect(story.estimateOf(empty)).toBe(0);
    let before = 0;
    for (let count = 1; count <= story.order.length; count++) {
      const down = new Set(story.order.slice(0, count));
      const all = story.positionsAt(story.start);
      const now = story.estimateOf(all.map((one, id) => (down.has(id as never) ? one : undefined)));
      expect(now).toBeGreaterThanOrEqual(before);
      before = now;
    }
    expect(before).toBe(story.coolings[0].estimate);
  });
});

test("the box around a net is the same as in the still pictures", () => {
  const moment = replay.momentAt(story.start);
  const positions = positionsOf(layout, moment);
  for (const { id } of layout.design.nets) {
    expect(story.boxAt(positions, id)).toEqual(boxOf(layout, moment, id));
  }
});

test("the gates come down in the order of the recording", () => {
  expect(story.order).toHaveLength(20);
  expect([...story.order].sort((a, b) => a - b)).toEqual(layout.design.gates.map(({ id }) => id));
  story.order.forEach((gate, i) => {
    const { name, values } = replay.eventAt(part.start + 2 + i);
    expect([name, values[0]]).toEqual(["put", gate]);
  });
  expect(replay.eventAt(story.start).name).toBe("put");
  expect(replay.eventAt(story.start + 1).name).toBe("cool");
});

test("the temperature falls in 200 steps, from 20 micrometers to 40 nanometers", () => {
  const { coolings } = story;
  expect(coolings).toHaveLength(200);
  expect([coolings[0].temperature, coolings[199].temperature]).toEqual([20_000, 40]);
  coolings.forEach(({ step, temperature, estimate }, i) => {
    expect(replay.momentAt(step)).toMatchObject({ temperature, estimate });
    if (i > 0) expect(temperature).toBeLessThan(coolings[i - 1].temperature);
  });
  // A place on the thermometer shows the end of its temperature, after all of its moves.
  expect(story.coolingAt(0)).toEqual({ index: 0, step: coolings[1].step - 1 });
  expect(story.coolingAt(0.5)).toEqual({ index: 100, step: coolings[101].step - 1 });
  expect(story.coolingAt(1)).toEqual({ index: 199, step: story.end });
  expect(story.coolingAt(-3)).toEqual(story.coolingAt(0));
  expect(story.coolingAt(3)).toEqual(story.coolingAt(1));
});

describe("two moves that only help together", () => {
  test("each one alone makes the wires longer, and both make them shorter", () => {
    for (const each of stories) {
      const { step, changes, alone } = each.wayOut;
      const [before, after, last] = [step - 1, step, step + 1].map((at) =>
        each.run.replay.momentAt(at),
      );
      for (const at of [step, step + 1]) expect(each.run.replay.eventAt(at).name).toBe("swap");
      expect(changes).toEqual([after.estimate - before.estimate, last.estimate - after.estimate]);
      expect(changes[0]).toBeGreaterThan(1000);
      expect(changes[0] + changes[1]).toBeLessThan(-1000);
      // Worked out again by the engine: the second swap, without the first one.
      const [a, b] = each.run.replay.eventAt(step + 1).values;
      const [site, row] = [Int32Array.from(before.site), Int32Array.from(before.row)];
      [site[a], site[b], row[a], row[b]] = [site[b], site[a], row[b], row[a]];
      expect(engineEstimate(each, { site, row }) - before.estimate).toBe(alone);
      expect(alone).toBeGreaterThan(1000);
      // It happens while the placer still keeps many bad moves.
      expect(last.temperature).toBeGreaterThanOrEqual(5000);
    }
  });

  test("the moves of the recording follow one after the other, and those between are skipped", () => {
    let step = story.wayOut.step;
    for (let i = 0; i < 40; i++) {
      const move = story.moveAt(step)!;
      const { name, values } = replay.eventAt(step);
      expect(move.gates).toEqual(name === "swap" ? [values[0], values[1]] : [values[0]]);
      expect(move.change).toBe(replay.momentAt(step).estimate - replay.momentAt(step - 1).estimate);
      const next = story.nextMove(step);
      for (let between = step + 1; between < next; between++) {
        expect(["swap", "shift"]).not.toContain(replay.eventAt(between).name);
      }
      step = next;
    }
    expect(story.moveAt(story.coolings[5].step)).toBeUndefined();
    // After the last move, it starts again with the first one.
    expect(story.nextMove(story.end)).toBe(story.nextMove(story.start));
  });
});

test("between two places, a gate glides from one to the other, and all others stay", () => {
  const [from, to] = [story.positionsAt(story.start), story.positionsAt(story.end)];
  expect(between(from, to, 0)).toEqual(from);
  expect(between(from, to, 1)).toEqual(to);
  between(from, to, 0.25).forEach((now, id) => {
    expect(now!.x).toBeCloseTo(0.75 * from[id]!.x + 0.25 * to[id]!.x, 6);
    expect(now!.y).toBeCloseTo(0.75 * from[id]!.y + 0.25 * to[id]!.y, 6);
  });
  expect(between(from, from, 0.5)).toEqual(from);
  // With a bow, it leaves the straight way in the middle, but starts and ends at the same places.
  const id = from.findIndex((one, i) => one!.x !== to[i]!.x && one!.y !== to[i]!.y);
  expect(between(from, to, 0.5, 0.2)[id]!.x).not.toBeCloseTo(between(from, to, 0.5)[id]!.x, 0);
  expect(between(from, to, 1, 0.2)).toEqual(to);
  // A gate that is not there yet appears at its place.
  expect(between([undefined], [to[0]], 0.5)).toEqual([to[0]]);
});
