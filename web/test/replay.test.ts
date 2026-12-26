import { runToy, TOY_DOTS, TOY_RADIUS, TOY_STEPS } from "@siliconloom/engine";
import { describe, expect, test } from "vitest";
import { countersAt, playedTo } from "./played.ts";
import { count, GROUPS, groupOf, Replay } from "../src/toy/replay.ts";

const SEEDS = [1, 2, 3, 42, Number.MAX_SAFE_INTEGER];

describe("the four groups", () => {
  const share = (percent: number) => (percent / 100) * TOY_RADIUS;

  test("their limits are 25, 10 and 2 percent of the ring's radius", () => {
    expect(GROUPS.map((group) => group.name)).toEqual(["Far", "Near", "Close", "At the ring"]);
    for (const [distance, group] of [
      [2 * TOY_RADIUS, 0],
      [share(25) + 1, 0],
      [share(25), 1],
      [Math.ceil(share(10)), 1],
      [Math.floor(share(10)), 2],
      [Math.ceil(share(2)), 2],
      [Math.floor(share(2)), 3],
      [0, 3],
    ]) {
      expect([distance, groupOf(distance, 0)]).toEqual([distance, group]);
      expect([distance, groupOf(0, -distance)]).toEqual([distance, group]);
    }
  });

  test("the distance is measured in a straight line", () => {
    // 3-4-5 triangle: 0.18 across and 0.24 up is 0.30 away, although both sides are below 25%.
    expect(groupOf(Math.round(share(18)), Math.round(share(24)))).toBe(0);
  });
});

test.each(SEEDS)("seed %d: the counters agree with playing every event from the start", (seed) => {
  const replay = new Replay(seed);
  // Step 1882 of seed 1 has a dot that is only just above the limit of 10%.
  for (const time of [0, 1, 499, 1240, 1882, 2614, 4096, TOY_STEPS - 1, TOY_STEPS]) {
    const state = playedTo(seed, time);
    expect(replay.stateAt(time)).toEqual(state);
    const expected = countersAt(seed, time);
    expect(count(replay.groupsIn(state))).toEqual(expected);
    expect(expected.reduce((a, b) => a + b)).toBe(TOY_DOTS);
  }
});

test("the dot that had the last turn is the dot of the last event", () => {
  const replay = new Replay(1);
  const { log } = runToy({ seed: 1, record: true });
  expect(replay.lastTurn(0)).toBeUndefined();
  for (const time of [1, 2, 1240, TOY_STEPS]) {
    expect(replay.lastTurn(time)).toBe(log!.values[log!.starts[time - 1]]);
  }
});

test("the pink thread visits every dot once, in order around the ring", () => {
  for (const seed of SEEDS) {
    const { order, places } = new Replay(seed);
    expect([...order].sort((a, b) => a - b)).toEqual([...Array(TOY_DOTS).keys()]);
    const angles = [...order].map((dot) => Math.atan2(places[2 * dot + 1], places[2 * dot]));
    // Going around once, the angle may drop only one time: where it passes from +180 to -180.
    const drops = angles.filter((angle, i) => i > 0 && angle < angles[i - 1] - 1e-9);
    expect(drops.length).toBeLessThanOrEqual(1);
  }
});

describe("the cloth", () => {
  const replay = new Replay(1);

  test.each([
    [20, 200],
    [10, 50],
    [8, 20],
  ])("%d by %d stitches show the counters, rounded to whole stitches", (rows, columns) => {
    const stitches = replay.cloth(rows, columns);
    const dotsPerStitch = TOY_DOTS / rows;
    for (const column of [0, 1, columns / 2, columns - 1]) {
      const inColumn = [...stitches.slice(column * rows, (column + 1) * rows)];
      expect(inColumn).toEqual(inColumn.toSorted()); // from far at the top to the ring
      const counters = countersAt(1, ((column + 1) * TOY_STEPS) / columns);
      for (const group of GROUPS.keys()) {
        const dots = counters.slice(0, group + 1).reduce((a, b) => a + b);
        const drawn = inColumn.filter((stitch) => stitch <= group).length * dotsPerStitch;
        expect(Math.abs(drawn - dots)).toBeLessThanOrEqual(dotsPerStitch / 2);
      }
    }
  });

  test("a cloth that does not divide the run evenly is refused", () => {
    expect(() => replay.cloth(7, 200)).toThrow("evenly");
    expect(() => replay.cloth(20, 300)).toThrow("evenly");
  });
});
