import { describe, expect, test } from "vitest";
import { EvenTrack, StageTrack } from "../src/player/track.ts";

describe("a track on which every step takes equally long", () => {
  const track = new EvenTrack(5000, 8000);
  test("steps and shares belong together", () => {
    expect([track.length, track.duration]).toEqual([5000, 8000]);
    expect([0, 0.5, 0.50019, 1].map((share) => track.stepAt(share))).toEqual([0, 2500, 2500, 5000]);
    expect([0, 1250, 5000].map((step) => track.shareOf(step))).toEqual([0, 0.25, 1]);
  });
});

describe("a track on which every stage has its own length", () => {
  // Four stages with very different numbers of events. Each starts with the event that announces it.
  const track = new StageTrack([
    { start: 0, end: 1, seconds: 1 },
    { start: 1, end: 7001, seconds: 6 },
    { start: 7001, end: 7301, seconds: 5 },
    { start: 7301, end: 7302, seconds: 4 },
  ]);

  test("its length is the last event, and its duration the sum of all stages", () => {
    expect([track.length, track.duration]).toEqual([7302, 16_000]);
    expect(track.sections).toEqual([
      { from: 0, to: 1 / 16 },
      { from: 1 / 16, to: 7 / 16 },
      { from: 7 / 16, to: 12 / 16 },
      { from: 12 / 16, to: 1 },
    ]);
  });

  test("a stage is announced where its section begins, and has all its events where it ends", () => {
    const ends = [1, 7001, 7301, 7302];
    track.sections.forEach(({ from, to }, i) => {
      expect(track.stepAt(from + 1e-9), `stage ${i}`).toBe((ends[i - 1] ?? 0) + 1);
      expect(track.stepAt(to - 1e-9), `stage ${i}`).toBe(ends[i]);
    });
  });

  test("the start is the only place before the first step, and the last step is at the end", () => {
    expect([track.stepAt(0), track.stepAt(1)]).toEqual([0, 7302]);
    expect([track.shareOf(0), track.shareOf(7302)]).toEqual([0, 1]);
  });

  test("time never runs backward, and every step has a place inside its own stage", () => {
    let before = 0;
    for (let i = 0; i <= 10_000; i++) {
      const step = track.stepAt(i / 10_000);
      expect(step).toBeGreaterThanOrEqual(before);
      before = step;
    }
    const places = Array.from({ length: track.length + 1 }, (_, step) => track.shareOf(step));
    expect(places).toEqual(places.toSorted((a, b) => a - b));
    expect(places.map((share) => track.stepAt(share))).toEqual(places.map((_, step) => step));
  });

  test("a run without stages is refused", () => {
    expect(() => new StageTrack([])).toThrow("at least one stage");
  });
});
