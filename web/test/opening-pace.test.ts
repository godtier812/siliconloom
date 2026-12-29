/** Tests how the opening shot notices that a computer is too slow for it. */
import { describe, expect, test } from "vitest";
import { Pace, restingPace } from "../src/opening/pace.ts";

/** Most screens show 60 pictures per second, so one comes every 16.7 milliseconds. */
const SCREEN = 1000 / 60;

/** Feeds in times between pictures, in milliseconds. Gives back after how many of them it calls the pace too slow. */
function complaints(times: readonly number[], resting = SCREEN): number[] {
  const pace = new Pace(resting);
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
    const pace = new Pace(SCREEN);
    for (const took of many(100, 9)) expect(pace.isTooSlow(took)).toBe(false);
    pace.reset();
    for (const took of many(100, 9)) expect(pace.isTooSlow(took)).toBe(false);
    expect(pace.isTooSlow(100)).toBe(true);
  });

  test("where the screen itself shows only 30 pictures per second, 30 are fine", () => {
    const lowPower = 1000 / 30;
    expect(complaints(many(33.3), lowPower)).toEqual([]);
    expect(complaints(many(34.4), lowPower)).toEqual([]);
    // Fewer than that means that there really is too much to draw.
    expect(complaints(many(50, 60), lowPower)).toEqual([20, 40, 60]);
  });

  test("a very fast screen does not make the usual pace look slow", () => {
    expect(complaints(many(16.7), 1000 / 120)).toEqual([]);
    expect(complaints(many(24), 1000 / 120)).toEqual([40, 80, 120]);
  });

  test("a computer that is slow even before anything is drawn still counts as slow", () => {
    expect(complaints(many(64, 32), 64)).toEqual([16, 32]);
    expect(complaints(many(200, 16), 200)).toEqual([8, 16]);
  });
});

describe("the pace of the screen while nothing is drawn", () => {
  /** Calls back at these times, one after the other, like a screen that shows its next picture. */
  const screen = (gaps: readonly number[]) => {
    let [now, i] = [1000, 0];
    return (draw: (time: number) => void) => {
      queueMicrotask(() => {
        draw(now);
        now += gaps[i++ % gaps.length];
      });
    };
  };

  test("it is the time from one picture to the next", async () => {
    expect(await restingPace(screen([1000 / 30]))).toBeCloseTo(1000 / 30, 6);
    expect(await restingPace(screen([1000 / 60]))).toBeCloseTo(1000 / 60, 6);
  });

  test("pictures that come late while the page still loads do not count", async () => {
    expect(await restingPace(screen([120, 33, 67, 33, 33, 200, 33, 50, 33, 33]))).toBe(33);
  });

  test("a single picture that comes too early does not count either", async () => {
    expect(await restingPace(screen([33, 33, 4, 33, 33, 33, 33, 33, 33, 33]))).toBe(33);
  });
});
