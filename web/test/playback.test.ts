import { expect, test } from "vitest";
import { Playback, STILL_TIME, WAIT } from "../src/player/playback.ts";
import { parseSeed } from "../src/player/seed.ts";
import { EvenTrack, StageTrack } from "../src/player/track.ts";

const LENGTH = 5000;
const STEPS_PER_SECOND = 625;
const track = new EvenTrack(LENGTH, 8000);

test("the time follows the clock and the speed, and stops at the end", () => {
  const playback = new Playback(track);
  playback.play();
  playback.advance(100);
  expect(playback.time).toBe(Math.floor(STEPS_PER_SECOND / 10));
  playback.speed = 0.1;
  const before = playback.time;
  for (let i = 0; i < 10; i++) playback.advance(100);
  expect(Math.abs(playback.time - before - STEPS_PER_SECOND / 10)).toBeLessThanOrEqual(1);
  playback.speed = 4;
  for (let i = 0; i < 100; i++) playback.advance(100);
  expect(playback.time).toBe(LENGTH);
  expect(playback.playing).toBe(false);
});

test("the frame rate does not change how far it gets", () => {
  const times = [4, 7, 16.7, 33.3].map((milliseconds) => {
    const playback = new Playback(track);
    playback.speed = 0.25;
    playback.play();
    for (let passed = 0; passed < 2000; passed += milliseconds) playback.advance(milliseconds);
    return playback.time;
  });
  const expected = 2 * 0.25 * STEPS_PER_SECOND;
  for (const time of times) expect(Math.abs(time - expected)).toBeLessThanOrEqual(6);
});

test("a long break, such as a hidden tab, does not skip ahead", () => {
  const playback = new Playback(track);
  playback.play();
  playback.advance(60_000);
  expect(playback.time).toBeLessThanOrEqual(STEPS_PER_SECOND / 10);
});

test("playing again from the end starts over", () => {
  const playback = new Playback(track);
  playback.jump(LENGTH);
  playback.play();
  expect([playback.time, playback.playing]).toEqual([0, true]);
});

test("a jump lands on a whole step inside the run, and pauses", () => {
  const playback = new Playback(track);
  playback.play();
  playback.jump(12.6);
  expect([playback.time, playback.playing]).toEqual([13, false]);
  playback.jump(-5);
  expect(playback.time).toBe(0);
  playback.jump(1e9);
  expect(playback.time).toBe(LENGTH);
});

test("going to a place on the timeline shows the step there", () => {
  const playback = new Playback(track);
  playback.play();
  playback.seek(0.50008); // 2500.4 steps
  expect([playback.time, playback.playing]).toEqual([2500, false]);
  expect(playback.share).toBeCloseTo(0.5, 12); // exactly where a jump to this step would be
  playback.seek(-3);
  expect([playback.time, playback.share]).toEqual([0, 0]);
  playback.seek(3);
  expect([playback.time, playback.share]).toEqual([LENGTH, 1]);
});

test("every step can be reached one by one, also where many share one moment", () => {
  const stages = [
    { start: 0, end: 1, seconds: 1 },
    { start: 1, end: 400, seconds: 1 },
    { start: 400, end: 401, seconds: 3 },
  ];
  const playback = new Playback(new StageTrack(stages));
  for (let time = 1; time <= 401; time++) {
    playback.jump(playback.time + 1);
    expect(playback.time).toBe(time);
  }
  // Pressing play goes on from that very step and never shows an earlier one.
  playback.jump(123);
  playback.play();
  for (let i = 0; i < 100; i++) {
    const { time } = playback;
    playback.advance(1);
    expect(playback.time).toBeGreaterThanOrEqual(time);
  }
});

test("a step has the same place whether it was played, dragged or jumped to", () => {
  const stages = [
    { start: 0, end: 300, seconds: 5 },
    { start: 300, end: 301, seconds: 5 },
  ];
  const playback = new Playback(new StageTrack(stages));
  playback.play();
  for (let i = 0; i < 100; i++) playback.advance(7.3);
  playback.pause();
  const { time, share } = playback;
  playback.jump(time);
  expect(playback.share).toBe(share);
  playback.seek(share + 1e-4);
  expect([playback.time, playback.share]).toEqual([time, share]);
  // The second stage is one step that fills half of the timeline. There the handle stays put.
  playback.seek(0.9);
  expect([playback.time, playback.share]).toEqual([301, 0.9]);
});

test("after a pause it goes on from the same step", () => {
  const playback = new Playback(track);
  playback.play();
  playback.advance(50);
  playback.pause();
  const { time } = playback;
  playback.advance(1000);
  expect(playback.time).toBe(time);
});

test("a first run waits a moment, so the start can be seen", () => {
  const playback = new Playback(track);
  playback.play({ wait: true });
  for (let passed = 0; passed < WAIT; passed += 50) playback.advance(50);
  expect([playback.time, playback.playing]).toEqual([0, true]);
  playback.advance(50);
  expect(playback.time).toBeGreaterThan(0);
});

test("with less motion it shows two still pictures per second, at the same overall speed", () => {
  const playback = new Playback(track);
  playback.stills = true;
  playback.play();
  const seen = new Set<number>();
  for (let i = 0; i < 200; i++) {
    playback.advance(10);
    seen.add(playback.time);
  }
  expect(STILL_TIME).toBe(500);
  expect(seen.size).toBe(5); // the start, then four pictures in two seconds
  expect(playback.time).toBe(2 * STEPS_PER_SECOND);
});

test("a seed is a whole number that the engine can hold exactly", () => {
  expect(parseSeed("0")).toBe(0);
  expect(parseSeed(" 42 ")).toBe(42);
  expect(parseSeed("007")).toBe(7);
  expect(parseSeed("9007199254740991")).toBe(Number.MAX_SAFE_INTEGER);
  for (const bad of ["", " ", "-1", "1.5", "1e3", "0x10", "abc", "1 2", "9007199254740992"]) {
    expect([bad, parseSeed(bad)]).toEqual([bad, undefined]);
  }
});
