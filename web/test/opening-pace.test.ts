/** Tests how the opening shot notices that a computer is too slow for it. */
import { describe, expect, test } from "vitest";
import { Pace } from "../src/opening/pace.ts";

/** Feeds in times between pictures, in milliseconds. Gives back after how many of them it calls the pace too slow. */
function complaints(times: readonly number[]): number[] {
  const pace = new Pace();
  return times.flatMap((took, i) => (pace.isTooSlow(took) ? [i + 1] : []));
}
const many = (took: number, count = 120) => Array.from({ length: count }, () => took);

describe("the pace of the pictures", () => {
  test("60 or more pictures per second are fine", () => {
    expect(complaints(many(16.7))).toEqual([]);
    expect(complaints(many(8.3))).toEqual([]);
  });

  test("a slow computer is noticed after about a second, and again after the next one", () => {
    // With 100 milliseconds each, ten pictures are a second.
    expect(complaints(many(100, 30))).toEqual([10, 20, 30]);
    // A little too slow: 40 pictures come first.
    expect(complaints(many(24))).toEqual([40, 80, 120]);
  });

  test("a very slow computer gets a few pictures first, so that nobody judges too early", () => {
    expect(complaints(many(700, 16))).toEqual([8, 16]);
  });

  test("a single pause does not count, however long it is", () => {
    for (const pause of [100, 1000, 60_000]) {
      for (const at of [0, 3, 7, 39, 50]) {
        const times = many(16.7);
        times[at] = pause;
        expect(complaints(times), `${pause} ms at picture ${at}`).toEqual([]);
      }
    }
  });

  test("it counts if more than a third of the pictures are slow", () => {
    const mixed = (every: number) =>
      many(16.7, 40).map((took, i) => (i % every === 0 ? 33.3 : took));
    expect(complaints(mixed(2))).toEqual([40]); // 20 of 40
    expect(complaints(mixed(4))).toEqual([]); // 10 of 40
  });

  test("after a break it starts anew", () => {
    const pace = new Pace();
    for (const took of many(100, 9)) expect(pace.isTooSlow(took)).toBe(false);
    pace.reset();
    for (const took of many(100, 9)) expect(pace.isTooSlow(took)).toBe(false);
    expect(pace.isTooSlow(100)).toBe(true);
  });
});
