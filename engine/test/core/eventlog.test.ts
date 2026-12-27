import { describe, expect, test } from "vitest";
import { type EventLog, Player, Recorder } from "../../src/core/eventlog.ts";
import { hashOf } from "../../src/core/hash.ts";
import { RandomStream } from "../../src/core/random.ts";
import { applySample, sampleRun } from "./sample-run.ts";

function recorded(options: { seed: number; events: number; spacing: number }) {
  const run = sampleRun(options);
  const log = run.log!;
  return { ...run, log, player: new Player(log, applySample) };
}

/** Plays every event from the very beginning and never looks at a later snapshot. */
function playFromStart(log: EventLog, time: number): Int32Array {
  const state = log.snapshots.slice(0, log.stateSize);
  for (let index = 0; index < time; index++) {
    const values = log.values.slice(log.starts[index], log.starts[index + 1]);
    applySample(state, { index, kind: log.kinds[index], values });
  }
  return state;
}

describe("snapshots are real copies", () => {
  test("changing the live data after a snapshot does not change the snapshot", () => {
    const live = Int32Array.of(1, 2, 3);
    const recorder = new Recorder({ spacing: 2, state: () => live });
    live[0] = 10;
    recorder.add(0);
    live[0] = 20;
    recorder.add(0); // the second snapshot is taken here
    live[0] = 30;
    recorder.add(0);
    const log = recorder.finish();
    live[0] = 40;
    expect([...log.snapshots]).toEqual([1, 2, 3, 20, 2, 3]);
  });

  test("changing a state you got from a jump does not change later jumps", () => {
    const { player, history } = recorded({ seed: 1, events: 100, spacing: 10 });
    for (const time of [0, 10, 13]) {
      player.stateAt(time).fill(-1);
      expect(player.stateAt(time)).toEqual(history[time]);
    }
  });

  test("an event handler that scribbles on its values does not change the log", () => {
    const { log, history } = recorded({ seed: 1, events: 50, spacing: 100 });
    const player = new Player(log, (state, event) => {
      applySample(state, event);
      event.values.fill(0);
    });
    player.stateAt(50);
    expect(player.stateAt(50)).toEqual(history[50]);
  });
});

describe("jumping to any time gives the same state as playing to it", () => {
  // 1000 is not a multiple of 64 or 7, but it is one of 100. 5000 is longer than the whole log.
  test.each([1, 7, 64, 100, 5000])("random jumps with a snapshot every %i events", (spacing) => {
    const { player, log, history } = recorded({ seed: 3, events: 1000, spacing });
    const random = new RandomStream(9, "test.jumps");
    const moves = { forward: 0, backward: 0 };
    let previous = 0;
    for (let i = 0; i < 300; i++) {
      const time = random.below(1001);
      if (time > previous) moves.forward++;
      if (time < previous) moves.backward++;
      previous = time;
      const state = player.stateAt(time);
      expect(state, `time ${time}`).toEqual(playFromStart(log, time));
      expect(state, `time ${time}`).toEqual(history[time]);
    }
    expect(Math.min(moves.forward, moves.backward)).toBeGreaterThan(100);
  });

  test("the first event, the last event and both sides of every snapshot", () => {
    const [events, spacing] = [1000, 64];
    const { player, log, history } = recorded({ seed: 4, events, spacing });
    const times = new Set([0, 1, events - 1, events]);
    for (let at = spacing; at <= events; at += spacing) {
      for (const time of [at - 1, at, at + 1]) times.add(Math.min(time, events));
    }
    expect(times.size).toBeGreaterThan(45);
    for (const time of [...times].reverse()) {
      expect(player.stateAt(time), `time ${time}`).toEqual(playFromStart(log, time));
      expect(player.stateAt(time), `time ${time}`).toEqual(history[time]);
    }
  });

  test.each([-1, 1001, 0.5, NaN])("refuses time %s", (time) => {
    const { player } = recorded({ seed: 1, events: 1000, spacing: 64 });
    expect(() => player.stateAt(time)).toThrow(/time.*0 to 1000/);
  });
});

describe("the spacing is stored in every log", () => {
  test("it is 1024 unless the recorder is told otherwise", () => {
    const state = () => new Int32Array(1);
    expect(new Recorder({ state }).finish().spacing).toBe(1024);
    expect(new Recorder({ state, spacing: 50 }).finish().spacing).toBe(50);
  });

  // If the default ever changes, these stand for the old recordings.
  test.each([1000, 1024, 2048])("a log made with spacing %i opens and plays", (spacing) => {
    const { player, log, history } = recorded({ seed: 6, events: 2500, spacing });
    expect(log.spacing).toBe(spacing);
    for (const time of [0, 999, 1000, 1023, 1024, 1025, 2047, 2048, 2500]) {
      expect(player.stateAt(time), `time ${time}`).toEqual(history[time]);
    }
  });
});

describe("the recording tells the truth and never interferes", () => {
  test.each([1, 2, 3, 4, 5])("seed %i: the last replayed state is the final result", (seed) => {
    const { player, log, result } = recorded({ seed, events: 1000, spacing: 64 });
    expect(player.length).toBe(1000);
    expect(player.stateAt(1000)).toEqual(result);
    expect(playFromStart(log, 1000)).toEqual(result);
  });

  test.each([1, 2, 3, 4, 5])("seed %i: recording on or off gives the same result", (seed) => {
    const off = hashOf(sampleRun({ seed, events: 1000 }).result);
    for (const spacing of [1, 64, 5000]) {
      expect(hashOf(sampleRun({ seed, events: 1000, spacing }).result)).toBe(off);
    }
  });

  test("the same run gives the same log", () => {
    const [a, b] = [1, 2].map(() => recorded({ seed: 1, events: 500, spacing: 64 }).log);
    expect(hashOf(a)).toBe(hashOf(b));
  });

  test("a recording says whether it is sampled", () => {
    const make = (options: { sampled?: boolean }) =>
      new Recorder({ spacing: 1, state: () => new Int32Array(1), ...options }).finish().sampled;
    expect([make({}), make({ sampled: false }), make({ sampled: true })]).toEqual([
      false,
      false,
      true,
    ]);
  });

  // Passed as separate arguments, so many values were too many for Node, Chromium, Firefox and WebKit.
  test("one event may hold very many values", () => {
    const values = Array.from({ length: 500_000 }, (_, i) => i);
    const recorder = new Recorder({ state: () => new Int32Array(1) });
    recorder.add(0, values);
    const seen: Int32Array[] = [];
    new Player(recorder.finish(), (_state, event) => seen.push(event.values)).stateAt(1);
    expect(seen).toEqual([Int32Array.from(values)]);
  });

  test("a log without events holds the starting state", () => {
    const { player, result } = recorded({ seed: 1, events: 0, spacing: 64 });
    expect(player.stateAt(0)).toEqual(result);
  });
});

describe("a damaged or cut-off log is refused", () => {
  const makeLog = () => recorded({ seed: 7, events: 60, spacing: 16 }).log;
  const arrays = ["kinds", "starts", "values", "snapshots"] as const;
  const open =
    (changes: object, log = makeLog()) =>
    () =>
      new Player({ ...log, ...changes }, applySample);

  test("the undamaged log opens", () => {
    expect(open({})).not.toThrow();
  });

  test.each(arrays)("%s: every possible place to cut it off", (name) => {
    const log = makeLog();
    for (let length = 0; length < log[name].length; length++) {
      expect(open({ [name]: log[name].slice(0, length) }, log), `length ${length}`).toThrow(
        /cut off/,
      );
    }
  });

  test.each(arrays)("%s: a change to any single number", (name) => {
    const log = makeLog();
    for (let i = 0; i < log[name].length; i++) {
      const changed = log[name].slice();
      changed[i] ^= 1;
      expect(open({ [name]: changed }, log), `position ${i}`).toThrow(/damaged/);
    }
  });

  test.each([
    ["sampled", true],
    ["spacing", 15],
    ["spacing", 17],
    ["spacing", 0],
    ["eventCount", 59],
    ["eventCount", 61],
    ["stateSize", 11],
    ["stateSize", 0],
    ["checksum", "0".repeat(64)],
  ])("a changed %s (%s)", (name, value) => {
    expect(open({ [name]: value })).toThrow(/damaged|cut off/);
  });

  test("another format version is named in the message", () => {
    expect(open({ format: 2 })).toThrow(/format 2.*format 1/);
  });
});

describe("the recorder refuses what it cannot store exactly", () => {
  const make = (spacing = 10) => new Recorder({ spacing, state: () => new Int32Array(3) });
  test.each([0.5, NaN, Infinity, 2 ** 31, -(2 ** 31) - 1])("value %s", (value) => {
    expect(() => {
      make().add(0, [1, value]);
    }).toThrow(/32-bit/);
  });
  test.each([-1, 256, 1.5])("kind %s", (kind) => {
    expect(() => {
      make().add(kind);
    }).toThrow(/kind/);
  });
  test.each([0, -5, 1.5, NaN])("spacing %s", (spacing) => {
    expect(() => make(spacing)).toThrow(/spacing/);
  });
  test("a state that changes its size", () => {
    let size = 3;
    const recorder = new Recorder({ spacing: 1, state: () => new Int32Array(size) });
    size = 4;
    expect(() => {
      recorder.add(0);
    }).toThrow(/size/);
  });
  test("events after the end", () => {
    const recorder = make();
    recorder.finish();
    expect(() => {
      recorder.add(0);
    }).toThrow(/finished/);
  });
});
