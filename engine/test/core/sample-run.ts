/**
 * A tiny algorithm for testing the event log: it shuffles some numbers around at random.
 * It is not part of the engine. It keeps its own true state after every event, so that a replay can
 * be compared with what really happened.
 */
import { type EventLog, type LogEvent, Recorder } from "../../src/core/eventlog.ts";
import { RandomStream } from "../../src/core/random.ts";

const SET = 0; // values: position, new number
const SWAP = 1; // values: position, position
const TICK = 2; // no values
const SIZE = 12;

export interface SampleRun {
  result: Int32Array;
  log: EventLog | undefined;
  /** The true state after 0, 1, 2, ... events. */
  history: Int32Array[];
}

export function sampleRun(options: { seed: number; events: number; spacing?: number }): SampleRun {
  const { seed, events, spacing } = options;
  const random = new RandomStream(seed, "test.sample");
  const state = new Int32Array(SIZE).map(() => random.below(1000));
  const recorder =
    spacing === undefined ? undefined : new Recorder({ spacing, state: () => state });
  const history = [state.slice()];

  for (let i = 0; i < events; i++) {
    const choice = random.below(10);
    if (choice < 6) {
      const at = random.below(SIZE);
      const value = random.below(2_000_001) - 1_000_000;
      state[at] = value;
      recorder?.add(SET, [at, value]);
    } else if (choice < 9) {
      const [a, b] = [random.below(SIZE), random.below(SIZE)];
      const old = state[a];
      state[a] = state[b];
      state[b] = old;
      recorder?.add(SWAP, [a, b]);
    } else {
      recorder?.add(TICK);
    }
    history.push(state.slice());
  }
  return { result: state, log: recorder?.finish(), history };
}

/** How a replay carries out one event. Written separately from the algorithm above. */
export function applySample(state: Int32Array, { kind, values }: LogEvent): void {
  switch (kind) {
    case SET:
      state[values[0]] = values[1];
      break;
    case SWAP:
      [state[values[0]], state[values[1]]] = [state[values[1]], state[values[0]]];
      break;
    case TICK:
      break;
    default:
      throw new Error(`Unknown event kind ${kind}.`);
  }
}
