/**
 * A recording of what an algorithm did, for replaying it forward and backward.
 *
 * The state is a row of whole numbers, such as the position of every gate. The log holds one small
 * event per change, plus a snapshot (a full copy of the state) every `spacing` events. To show time
 * t, the player copies the nearest snapshot at or before t and applies the few events after it. There
 * is no separate code for going backward.
 *
 * "Time t" means "after t events", so time 0 is the start.
 */
import { hashOf } from "./hash.ts";

const FORMAT = 1;

/** Only for new recordings. The player always uses the spacing stored in the log. */
const DEFAULT_SPACING = 1024;

/** The finished recording. Plain arrays of numbers, so a worker can hand it over without copying. */
export interface EventLog {
  readonly format: number;
  /** True if only some of what happened was recorded. The viewer must then say so. */
  readonly sampled: boolean;
  /** Events between two snapshots. */
  readonly spacing: number;
  readonly eventCount: number;
  /** How many numbers the state has. */
  readonly stateSize: number;
  /** What happened, one number per event. Each algorithm defines its own kinds. */
  readonly kinds: Uint8Array;
  /** Event i owns values[starts[i]] up to, but not including, values[starts[i + 1]]. */
  readonly starts: Int32Array;
  readonly values: Int32Array;
  /** All snapshots, one after another, starting with time 0. */
  readonly snapshots: Int32Array;
  /** The hash of everything above. */
  readonly checksum: string;
}

export interface LogEvent {
  readonly index: number;
  readonly kind: number;
  readonly values: Int32Array;
}

export interface RecorderOptions {
  /** Events between two snapshots. The default is 1024. */
  spacing?: number;
  /** Returns the algorithm's current state. The recorder copies what it needs. */
  state: () => Int32Array;
  sampled?: boolean;
}

export class Recorder {
  readonly #options: RecorderOptions;
  readonly #spacing: number;
  readonly #stateSize: number;
  readonly #kinds: number[] = [];
  readonly #starts: number[] = [0];
  readonly #values: number[] = [];
  readonly #snapshots: Int32Array[] = [];
  #finished = false;

  constructor(options: RecorderOptions) {
    const spacing = options.spacing ?? DEFAULT_SPACING;
    if (!Number.isSafeInteger(spacing) || spacing < 1) {
      throw new RangeError(
        `The snapshot spacing must be a whole number above 0, but it is ${spacing}.`,
      );
    }
    this.#options = options;
    this.#spacing = spacing;
    this.#stateSize = options.state().length;
    this.#takeSnapshot();
  }

  /**
   * Records one event. Call it right after the change was made, so that snapshots include it.
   * `values` is a list and not separate arguments, because each browser limits those differently.
   */
  add(kind: number, values: readonly number[] = []): void {
    if (this.#finished) throw new Error("This recording is finished, so it takes no more events.");
    if (!Number.isInteger(kind) || kind < 0 || kind > 255) {
      throw new RangeError(
        `An event kind must be a whole number from 0 to 255, but it is ${kind}.`,
      );
    }
    for (const value of values) {
      if ((value | 0) !== value) {
        throw new RangeError(`Event values must be 32-bit whole numbers, but one is ${value}.`);
      }
    }
    this.#kinds.push(kind);
    for (const value of values) this.#values.push(value);
    this.#starts.push(this.#values.length);
    if (this.#kinds.length % this.#spacing === 0) this.#takeSnapshot();
  }

  finish(): EventLog {
    this.#finished = true;
    const snapshots = new Int32Array(this.#snapshots.length * this.#stateSize);
    this.#snapshots.forEach((snapshot, i) => {
      snapshots.set(snapshot, i * this.#stateSize);
    });
    const contents = {
      format: FORMAT,
      sampled: this.#options.sampled ?? false,
      spacing: this.#spacing,
      eventCount: this.#kinds.length,
      stateSize: this.#stateSize,
      kinds: Uint8Array.from(this.#kinds),
      starts: Int32Array.from(this.#starts),
      values: Int32Array.from(this.#values),
      snapshots,
    };
    return { ...contents, checksum: hashOf(contents) };
  }

  #takeSnapshot(): void {
    const state = this.#options.state();
    if (state.length !== this.#stateSize) {
      throw new Error(`The state changed its size from ${this.#stateSize} to ${state.length}.`);
    }
    // slice() copies. Without it, every snapshot would be the same live array.
    this.#snapshots.push(state.slice());
  }
}

/** Throws unless the log is complete and unchanged since it was recorded. */
function checkLog(log: EventLog): void {
  if (log.format !== FORMAT) {
    throw new Error(`This log uses format ${log.format}, but this version reads format ${FORMAT}.`);
  }
  const { checksum, ...contents } = log;
  const expected = {
    kinds: log.eventCount,
    starts: log.eventCount + 1,
    values: log.starts[log.eventCount],
    snapshots: log.stateSize * (Math.floor(log.eventCount / log.spacing) + 1),
  };
  for (const name of ["kinds", "starts", "values", "snapshots"] as const) {
    if (log[name].length !== expected[name]) {
      throw new Error(
        `This log is cut off or damaged: "${name}" has ${log[name].length} numbers instead of ${expected[name]}.`,
      );
    }
  }
  if (hashOf(contents) !== checksum) {
    throw new Error("This log is damaged: its contents do not match its checksum.");
  }
}

export class Player {
  readonly #log: EventLog;
  readonly #apply: (state: Int32Array, event: LogEvent) => void;

  /** Checks the whole log once. `apply` carries out one event by changing the state it is given. */
  constructor(log: EventLog, apply: (state: Int32Array, event: LogEvent) => void) {
    checkLog(log);
    this.#log = log;
    this.#apply = apply;
  }

  /** The number of events, which is also the last time. */
  get length(): number {
    return this.#log.eventCount;
  }

  /** The state after `time` events. It is a fresh copy, so the caller may change it. */
  stateAt(time: number): Int32Array {
    const { spacing, stateSize, kinds, starts, values, snapshots } = this.#log;
    if (!Number.isInteger(time) || time < 0 || time > this.length) {
      throw new RangeError(
        `The time must be a whole number from 0 to ${this.length}, but it is ${time}.`,
      );
    }
    const snapshot = Math.floor(time / spacing);
    const state = snapshots.slice(snapshot * stateSize, (snapshot + 1) * stateSize);
    for (let index = snapshot * spacing; index < time; index++) {
      const own = values.slice(starts[index], starts[index + 1]);
      this.#apply(state, { index, kind: kinds[index], values: own });
    }
    return state;
  }
}
