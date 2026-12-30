import { describe, expect, test } from "vitest";
import { Director } from "../src/story/director.ts";

/** A screen whose pictures come when the test wants them, and a clock that only moves with them. */
function screen({ less = false } = {}) {
  let now = 1000;
  let waiting: ((time: number) => void)[] = [];
  const director = new Director({
    nextPicture: (draw) => waiting.push(draw),
    wantsLess: () => less,
  });
  /** Shows a picture after some milliseconds, and lets the scene go on. */
  const pass = async (milliseconds: number) => {
    now += milliseconds;
    const draws = waiting;
    waiting = [];
    for (const draw of draws) draw(now);
    for (let i = 0; i < 10; i++) await Promise.resolve();
  };
  return { director, pass, isIdle: () => waiting.length === 0 };
}

describe("a scene", () => {
  test("a movement goes from 0 to 1 in its time, and then the scene goes on", async () => {
    const { director, pass, isIdle } = screen();
    const seen: (number | string)[] = [];
    director.play(async ({ move }) => {
      await move(
        1000,
        (share) => seen.push(share),
        (share) => share,
      );
      seen.push("over");
    });
    await pass(0);
    await pass(250);
    await pass(500);
    expect(seen).toEqual([0, 0.25, 0.75]);
    await pass(400); // later than its end
    expect(seen).toEqual([0, 0.25, 0.75, 1, "over"]);
    expect(isIdle()).toBe(true);
  });

  test("usually a movement starts and ends softly", async () => {
    const { director, pass } = screen();
    const seen: number[] = [];
    director.play(({ move }) => move(1000, (share) => seen.push(share)));
    for (const time of [0, 100, 400, 400, 100]) await pass(time);
    expect(seen[0]).toBe(0);
    expect(seen[1]).toBeLessThan(0.05);
    expect(seen[2]).toBeCloseTo(0.5, 6);
    expect(seen[3]).toBeGreaterThan(0.95);
    expect(seen[4]).toBe(1);
  });

  test("it can wait", async () => {
    const { director, pass } = screen();
    const seen: string[] = [];
    director.play(async ({ wait }) => {
      seen.push("before");
      await wait(300);
      seen.push("after");
    });
    await pass(0);
    await pass(299);
    expect(seen).toEqual(["before"]);
    await pass(1);
    expect(seen).toEqual(["before", "after"]);
  });

  test("a new scene ends the one before it at once, wherever that is", async () => {
    const { director, pass, isIdle } = screen();
    const seen: string[] = [];
    director.play(async ({ move, wait }) => {
      await move(100, () => seen.push("first"));
      await wait(100);
      seen.push("never");
    });
    await pass(0);
    await pass(50);
    expect(seen).toEqual(["first", "first"]);
    director.play(({ move }) => move(50, () => seen.push("second")));
    for (let i = 0; i < 20; i++) await pass(20);
    expect(seen.filter((name) => name === "first")).toHaveLength(2);
    expect(seen).not.toContain("never");
    expect(seen.at(-1)).toBe("second");
    expect(isIdle()).toBe(true);
  });

  test("stopping leaves everything as it is", async () => {
    const { director, pass, isIdle } = screen();
    const seen: number[] = [];
    let isOver = false;
    director.play(async ({ move }) => {
      await move(
        1000,
        (share) => seen.push(share),
        (share) => share,
      );
      isOver = true;
    });
    await pass(0);
    await pass(400);
    expect(director.isPlaying).toBe(true);
    director.stop();
    expect(director.isPlaying).toBe(false);
    for (let i = 0; i < 20; i++) await pass(100);
    expect(seen).toEqual([0, 0.4]);
    expect(isOver).toBe(false);
    expect(isIdle()).toBe(true);
  });

  test("it says whether something plays, and tells when that changes", async () => {
    const { director, pass } = screen();
    const told: boolean[] = [];
    director.onChange = (isPlaying) => told.push(isPlaying);
    director.play(({ move }) => move(100, () => undefined));
    expect(told).toEqual([true]);
    await pass(0);
    await pass(100);
    expect(told).toEqual([true, false]);
    // A scene that takes the place of another one is no change.
    director.play(({ wait }) => wait(100));
    director.play(({ wait }) => wait(100));
    expect(told).toEqual([true, false, true]);
    await pass(0);
    await pass(100);
    expect(told).toEqual([true, false, true, false]);
  });
});

test("for people who want less motion, only the ends of all movements show, at once", async () => {
  const { director, isIdle } = screen({ less: true });
  const seen: (number | string)[] = [];
  director.play(async ({ move, wait, isStill }) => {
    await move(1000, (share) => seen.push(share));
    await wait(5000);
    await move(1000, (share) => seen.push(share));
    seen.push(isStill ? "still" : "moving");
  });
  for (let i = 0; i < 10; i++) await Promise.resolve();
  expect(seen).toEqual([1, 1, "still"]);
  expect(isIdle()).toBe(true);
});
