/**
 * TOY: settling dots. This is not a chip stage, and no chip uses it.
 *
 * It tests the tools that every real stage will share: random streams, math, the hash and the event
 * log. A round cloud of dots drifts onto a ring. At each step one random dot has its turn and moves
 * straight toward the nearest point of the ring. No move is ever tried and taken back.
 *
 * What each math function is for:
 *
 *   log       how far from the center a dot starts: often about halfway to the ring, sometimes far
 *             outside it
 *   cos, sin  turn an angle and a distance into x and y
 *   exp       how much of the way a dot has drifted since its last turn: fast at first, then slower
 *
 * Making a round cloud with log, cos and sin is the method of G. E. P. Box and M. E. Muller,
 * "A Note on the Generation of Random Normal Deviates" (1958).
 */
import { type EventLog, type LogEvent, Recorder } from "../core/eventlog.ts";
import { hashOf } from "../core/hash.ts";
import { cos, exp, log, sin } from "../core/math.ts";
import { RandomStream } from "../core/random.ts";

export const TOY_NAME = "Toy: settling dots";
export const TOY_DOTS = 200;
/** The toy always stops after this many steps, however long they take. */
export const TOY_STEPS = 5000;
/** In whole units. A power of two, because multiplying by one never loses a digit. */
export const TOY_RADIUS = 16384;

const CLOUD_SIZE = TOY_RADIUS / 2;
/** After this many steps, a dot has 1/e (about 37%) of its way left. */
const DRIFT_STEPS = 1024;
const TWO_32 = 4294967296;

/** The only kind of event. Its values are the dot, its new x and its new y. */
const MOVE = 0;

export interface ToyResult {
  readonly name: typeof TOY_NAME;
  /** Where the dots end, in whole units: x and y of dot 0, x and y of dot 1, and so on. */
  readonly positions: Int32Array;
  readonly positionsHash: string;
  /** Where each dot is heading: its nearest point on the ring, in the same order as `positions`. */
  readonly places: Int32Array;
  /**
   * Every value from just before it was rounded: for each dot its start and its place on the ring,
   * then for each step the move. Rounding hides a difference in the last digits. These show it,
   * except that the square root hides about half of the single differences in `log`. The saved math
   * results cover `log` directly.
   */
  readonly exact: Float64Array;
  readonly exactHash: string;
  /** What happened, or undefined if it was not recorded. */
  readonly log: EventLog | undefined;
}

export function runToy({ seed, record }: { seed: number; record: boolean }): ToyResult {
  const cloud = new RandomStream(seed, "toy.cloud");
  const turns = new RandomStream(seed, "toy.turns");
  const positions = new Int32Array(2 * TOY_DOTS);
  const places = new Int32Array(2 * TOY_DOTS);
  const exact = new Float64Array(4 * TOY_DOTS + 2 * TOY_STEPS);
  let exactCount = 0;

  /** Rounds a value to a whole number, and keeps the exact one for the hash. */
  const rounded = (value: number): number => {
    exact[exactCount++] = value;
    return Math.round(value);
  };

  for (let dot = 0; dot < TOY_DOTS; dot++) {
    const angle = 2 * Math.PI * (cloud.next() / TWO_32);
    const evenDraw = (cloud.next() + 1) / TWO_32; // above 0 and up to 1, because log(0) has no value
    const distance = CLOUD_SIZE * Math.sqrt(-2 * log(evenDraw));
    const [x, y] = [cos(angle), sin(angle)];
    positions[2 * dot] = rounded(distance * x);
    positions[2 * dot + 1] = rounded(distance * y);
    places[2 * dot] = rounded(TOY_RADIUS * x);
    places[2 * dot + 1] = rounded(TOY_RADIUS * y);
  }

  const recorder = record ? new Recorder({ state: () => positions }) : undefined;
  const lastTurn = new Int32Array(TOY_DOTS);
  for (let step = 1; step <= TOY_STEPS; step++) {
    const dot = turns.below(TOY_DOTS);
    // All dots drift all the time, but only one is updated per step. This catches up on its drift.
    const share = 1 - exp((lastTurn[dot] - step) / DRIFT_STEPS);
    lastTurn[dot] = step;
    for (const at of [2 * dot, 2 * dot + 1]) {
      positions[at] += rounded(share * (places[at] - positions[at]));
    }
    recorder?.add(MOVE, [dot, positions[2 * dot], positions[2 * dot + 1]]);
  }

  return {
    name: TOY_NAME,
    positions,
    positionsHash: hashOf(positions),
    places,
    exact,
    exactHash: hashOf(exact),
    log: recorder?.finish(),
  };
}

/** Replays one event of the toy: puts the dot at its new place. */
export function applyToyEvent(state: Int32Array, { kind, values: [dot, x, y] }: LogEvent): void {
  if (kind !== MOVE) throw new Error(`The toy has no event of kind ${kind}.`);
  state[2 * dot] = x;
  state[2 * dot + 1] = y;
}
