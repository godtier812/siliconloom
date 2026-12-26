import { describe, expect, test, vi } from "vitest";
import { type EventLog, Player } from "../../src/core/eventlog.ts";
import { hashOf } from "../../src/core/hash.ts";
import { RandomStream } from "../../src/core/random.ts";
import {
  applyToyEvent,
  runToy,
  TOY_DOTS,
  TOY_NAME,
  TOY_RADIUS,
  TOY_STEPS,
} from "../../src/toy/settling-dots.ts";

const SEEDS = [1, 2, 3, 4, 5];

function recorded(seed: number) {
  const result = runToy({ seed, record: true });
  const log = result.log!;
  return { ...result, log, player: new Player(log, applyToyEvent) };
}

function hashes(seed: number, record = false) {
  const { positionsHash, exactHash } = runToy({ seed, record });
  return { positionsHash, exactHash };
}

/** How far each dot is from the nearest point of the ring. */
function ringDistances(positions: Int32Array): number[] {
  return Array.from({ length: TOY_DOTS }, (_, dot) =>
    Math.abs(Math.hypot(positions[2 * dot], positions[2 * dot + 1]) - TOY_RADIUS),
  );
}

function average(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Which dot had its turn at each step. */
function turnOrder(log: EventLog): number[] {
  return Array.from({ length: log.eventCount }, (_, i) => log.values[log.starts[i]]);
}

/** Runs `run` while `onDraw` is called before every random draw, with the stream and a way to draw. */
function withExtraDraws<T>(
  onDraw: (stream: RandomStream, draw: (stream: RandomStream) => number) => void,
  run: () => T,
): T {
  const next = Object.getOwnPropertyDescriptor(RandomStream.prototype, "next")!
    .value as () => number;
  const draw = (stream: RandomStream) => next.call(stream);
  const spy = vi.spyOn(RandomStream.prototype, "next").mockImplementation(function (
    this: RandomStream,
  ) {
    onDraw(this, draw);
    return draw(this);
  });
  try {
    return run();
  } finally {
    spy.mockRestore();
  }
}

describe("toy: the same seed gives the same result", () => {
  test.each(SEEDS)("seed %i twice", (seed) => {
    expect(hashes(seed)).toEqual(hashes(seed));
  });

  test("50 different seeds give 50 different results", () => {
    const all = Array.from({ length: 50 }, (_, seed) => hashes(seed));
    expect(new Set(all.map((result) => result.positionsHash)).size).toBe(50);
    expect(new Set(all.map((result) => result.exactHash)).size).toBe(50);
  });

  test("the seed changes both where the dots start and who moves when", () => {
    const [a, b] = [recorded(1), recorded(2)];
    expect(a.player.stateAt(0)).not.toEqual(b.player.stateAt(0));
    expect(turnOrder(a.log)).not.toEqual(turnOrder(b.log));
  });

  test("the hashes cover the positions and the exact values, and nothing else", () => {
    const result = runToy({ seed: 1, record: true });
    expect(result.positionsHash).toBe(hashOf(result.positions));
    expect(result.exactHash).toBe(hashOf(result.exact));
  });
});

describe("toy: random streams stay apart", () => {
  test("extra draws in another stream change nothing", () => {
    const expected = hashes(1);
    const other = new RandomStream(1, "test.other");
    let calls = 0;
    let extra = 0;
    const actual = withExtraDraws(
      (_stream, draw) => {
        // 0 to 4 extra draws each time. A fixed number would run in step with the toy's own draws
        // and could hide a mix-up between the streams.
        for (let i = 0; i < calls % 5; i++, extra++) draw(other);
        calls++;
      },
      () => hashes(1),
    );
    expect(extra).toBeGreaterThan(TOY_STEPS);
    expect(actual).toEqual(expected);
  });

  test("an extra draw while placing the dots does not change who moves when", () => {
    const expected = recorded(1);
    let first = true;
    const actual = withExtraDraws(
      (stream, draw) => {
        if (first) draw(stream);
        first = false;
      },
      () => recorded(1),
    );
    expect(actual.player.stateAt(0)).not.toEqual(expected.player.stateAt(0));
    expect(turnOrder(actual.log)).toEqual(turnOrder(expected.log));
  });

  test("the start and the turns use different random numbers", () => {
    const start = new RandomStream(1, "toy.cloud");
    const sameNumbers = Array.from({ length: TOY_STEPS }, () => start.below(TOY_DOTS));
    expect(turnOrder(recorded(1).log)).not.toEqual(sameNumbers);
  });

  test("chance decides where dots start and whose turn it is, and nothing else", () => {
    let draws = 0;
    withExtraDraws(
      () => draws++,
      () => hashes(1),
    );
    expect(draws).toBe(2 * TOY_DOTS + TOY_STEPS); // two numbers per dot, then one per step
  });
});

describe("toy: recording", () => {
  test.each(SEEDS)("seed %i: recording on or off gives the same result", (seed) => {
    expect(hashes(seed, true)).toEqual(hashes(seed, false));
    expect(runToy({ seed, record: false }).log).toBeUndefined();
  });

  test.each(SEEDS)("seed %i: the last replayed state is the final result", (seed) => {
    const { player, positions } = recorded(seed);
    expect(player.stateAt(player.length)).toEqual(positions);
  });

  test("it always takes the same number of steps, with one event each", () => {
    for (const seed of SEEDS) expect(recorded(seed).player.length).toBe(TOY_STEPS);
  });

  test("replaying an event of an unknown kind is refused", () => {
    const event = { index: 0, kind: 9, values: Int32Array.of(0, 0, 0) };
    expect(() => {
      applyToyEvent(new Int32Array(2), event);
    }).toThrow(/toy.*kind 9/i);
  });
});

describe("toy: the dots settle on the ring", () => {
  test("the dots start in a round cloud, with some in every direction", () => {
    const start = recorded(1).player.stateAt(0);
    const quarters = [0, 0, 0, 0];
    for (let dot = 0; dot < TOY_DOTS; dot++) {
      quarters[(start[2 * dot] < 0 ? 1 : 0) + (start[2 * dot + 1] < 0 ? 2 : 0)]++;
    }
    expect(Math.min(...quarters)).toBeGreaterThan(TOY_DOTS / 8); // a perfect share would be 1/4
  });

  test.each(SEEDS)("seed %i: every dot ends closer to the ring than it started", (seed) => {
    const { player, positions } = recorded(seed);
    const before = ringDistances(player.stateAt(0));
    const after = ringDistances(positions);
    expect(average(before)).toBeGreaterThan(TOY_RADIUS / 4);
    expect(average(after)).toBeLessThan(average(before) / 20);
    // Rounding to whole numbers can move a dot by up to 1, so a dot that starts on the ring may too.
    for (let dot = 0; dot < TOY_DOTS; dot++) {
      expect(after[dot], `dot ${dot}`).toBeLessThan(Math.max(before[dot], 1));
    }
  });

  test("no step takes a dot away from the ring", () => {
    const { player, log } = recorded(1);
    const state = player.stateAt(0);
    for (let step = 0; step < log.eventCount; step++) {
      const [dot, x, y] = log.values.subarray(log.starts[step], log.starts[step + 1]);
      const before = ringDistances(state)[dot];
      state[2 * dot] = x;
      state[2 * dot + 1] = y;
      expect(ringDistances(state)[dot], `step ${step}`).toBeLessThan(before + 1); // 1 for rounding
    }
  });
});

describe("toy: whole positions and exact values", () => {
  test("rounding the exact values gives every recorded position", () => {
    const { exact, player, log } = recorded(1);
    expect(exact.length).toBe(4 * TOY_DOTS + 2 * TOY_STEPS);

    // First, for each dot: where it starts (x, y) and its place on the ring (x, y).
    const start = player.stateAt(0);
    const places = new Int32Array(2 * TOY_DOTS);
    for (let dot = 0; dot < TOY_DOTS; dot++) {
      const [x, y, placeX, placeY] = exact.subarray(4 * dot, 4 * dot + 4);
      expect([start[2 * dot], start[2 * dot + 1]]).toEqual([Math.round(x), Math.round(y)]);
      expect(Math.hypot(placeX, placeY)).toBeCloseTo(TOY_RADIUS, 6);
      places.set([Math.round(placeX), Math.round(placeY)], 2 * dot);
    }

    // Then, for each step: how far the dot moves (x, y).
    const state = start.slice();
    for (let step = 0; step < TOY_STEPS; step++) {
      const [dot, x, y] = log.values.subarray(log.starts[step], log.starts[step + 1]);
      const [moveX, moveY] = exact.subarray(4 * TOY_DOTS + 2 * step);
      // Every move covers part of the way to the dot's own place: never nothing, never too much.
      for (const [move, way] of [
        [moveX, places[2 * dot] - state[2 * dot]],
        [moveY, places[2 * dot + 1] - state[2 * dot + 1]],
      ]) {
        const isPartOfTheWay = way === 0 ? move === 0 : move / way > 0 && move / way < 1;
        expect(isPartOfTheWay, `step ${step}: ${move} of ${way}`).toBe(true);
      }
      state[2 * dot] += Math.round(moveX);
      state[2 * dot + 1] += Math.round(moveY);
      expect([state[2 * dot], state[2 * dot + 1]], `step ${step}`).toEqual([x, y]);
    }
  });

  test("the places are the points of the ring that the dots are heading for", () => {
    for (const seed of SEEDS) {
      const { places, exact, positions } = runToy({ seed, record: false });
      expect(places.length).toBe(positions.length);
      for (let dot = 0; dot < TOY_DOTS; dot++) {
        const [x, y] = places.subarray(2 * dot, 2 * dot + 2);
        // Rounding moves a point by less than one unit, so it stays that close to the ring.
        expect(Math.abs(Math.hypot(x, y) - TOY_RADIUS)).toBeLessThan(1);
        expect([x, y]).toEqual([exact[4 * dot + 2], exact[4 * dot + 3]].map(Math.round));
      }
    }
  });

  test("the exact values keep all their digits", () => {
    const { exact } = runToy({ seed: 1, record: false });
    // A number has about 16 digits. If 14 were enough for these, their last digits were lost.
    const full = exact.filter((value) => Number(value.toPrecision(14)) !== value).length;
    expect(full).toBeGreaterThan(exact.length * 0.9);
  });
});

test("toy: the result says that it is a toy", () => {
  expect(TOY_NAME).toMatch(/^Toy:/);
  expect(runToy({ seed: 1, record: false }).name).toBe(TOY_NAME);
});
