import { describe, expect, test } from "vitest";
import { project, restView, type Vector, viewAt } from "../src/opening/camera.ts";

/** The corners of a box as large as the chip with its layers pulled apart. */
const CORNERS = [0, 63.02].flatMap((x) =>
  [0, 18].flatMap((y) => [0, 65.28].map((z): Vector => [x, y, z])),
);
/** Wide screens, square windows and phones. */
const SHAPES = [2.4, 1.6, 1.25, 1, 0.8, 0.6];

describe("the view of the finished chip", () => {
  test.each(SHAPES)("shows all of it, as large as possible, at a width of %d heights", (aspect) => {
    for (const turn of [-170, -90, -30, 0, 27, 45, 90, 135, 180]) {
      for (const tilt of [15, 31, 50, 80]) {
        const view = restView(CORNERS, aspect, turn, tilt);
        const points = CORNERS.map((corner) => project(view, aspect, corner));
        const reach = (values: number[]) => [Math.min(...values), Math.max(...values)];
        const [left, right] = reach(points.map(([x]) => x));
        const [low, high] = reach(points.map(([, y]) => y));
        // The picture goes from -1 to 1 both ways. A small margin stays free on every side.
        for (const edge of [left, right, low, high]) expect(Math.abs(edge)).toBeLessThan(0.99);
        expect(Math.max(right - left, high - low)).toBeGreaterThan(1.8);
        // It sits in the middle.
        expect(Math.abs(left + right)).toBeLessThan(0.02);
        expect(Math.abs(low + high)).toBeLessThan(0.02);
        for (const [, , depth] of points) expect(depth).toBeGreaterThan(1);
      }
    }
  });
});

describe("the flight", () => {
  const DURATION = 12;
  test("starts low and close, and ends in the view of the finished chip", () => {
    const first = viewAt(0, DURATION, CORNERS, 1.4);
    const last = viewAt(DURATION, DURATION, CORNERS, 1.4);
    const distance = ({ position, target }: typeof first) =>
      Math.hypot(...position.map((part, k) => part - target[k]));
    expect(first.position[1]).toBeLessThan(15);
    expect(last.position[1]).toBeGreaterThan(50);
    expect(distance(first)).toBeLessThan(distance(last) / 2);
    const rest = restView(CORNERS, 1.4);
    last.position.forEach((part, k) => {
      expect(part).toBeCloseTo(rest.position[k], 6);
    });
  });

  test("never jumps, never turns back upward, and never dives below the wires", () => {
    let before = viewAt(0, DURATION, CORNERS, 1.4);
    let step: number | undefined; // the camera already moves in the first picture
    for (let time = 1 / 60; time <= DURATION; time += 1 / 60) {
      const now = viewAt(time, DURATION, CORNERS, 1.4);
      const way = Math.hypot(...now.position.map((part, k) => part - before.position[k]));
      expect(way).toBeLessThan(1); // micrometers per picture
      if (step !== undefined) expect(Math.abs(way - step)).toBeLessThan(0.05); // no jolt
      expect(now.position[1]).toBeGreaterThanOrEqual(before.position[1] - 1e-9);
      expect(now.position[1]).toBeGreaterThan(5);
      [before, step] = [now, way];
    }
  });
});
