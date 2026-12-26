/**
 * What the page shows about one run of the toy. Every position comes from the recording. The place
 * that each dot is heading for comes from the run's result. Nothing here draws or touches the page.
 */
import {
  applyToyEvent,
  type EventLog,
  Player,
  runToy,
  TOY_DOTS,
  TOY_RADIUS,
  TOY_STEPS,
  type ToyResult,
} from "@siliconloom/engine";

/**
 * How far a dot still has to go, as a share of the ring's radius. A dot is in the first group whose
 * limit it is above. The page chose these limits. The engine knows nothing about groups.
 */
export const GROUPS = [
  { name: "Far", range: "over 25%", abovePercent: 25 },
  { name: "Near", range: "10 to 25%", abovePercent: 10 },
  { name: "Close", range: "2 to 10%", abovePercent: 2 },
  { name: "At the ring", range: "2% or less", abovePercent: -1 },
] as const;

/** The group of a dot that is `x` and `y` units away from its place. */
export function groupOf(x: number, y: number): number {
  // Comparing squares of whole numbers keeps this exact.
  const distance = (x * x + y * y) * 100 * 100;
  return GROUPS.findIndex(({ abovePercent }) => {
    const limit = abovePercent * TOY_RADIUS;
    return abovePercent < 0 || distance > limit * limit;
  });
}

/** How many dots are in each group. */
export function count(groups: Uint8Array): number[] {
  const counts = GROUPS.map(() => 0);
  for (const group of groups) counts[group]++;
  return counts;
}

export class Replay {
  readonly seed: number;
  readonly result: ToyResult;
  /** Where each dot is heading. */
  readonly places: Int32Array;
  /** The dots in their order around the ring. */
  readonly order: readonly number[];
  readonly #log: EventLog;
  readonly #player: Player;

  constructor(seed: number) {
    this.seed = seed;
    this.result = runToy({ seed, record: true });
    this.places = this.result.places;
    this.#log = this.result.log!;
    this.#player = new Player(this.#log, applyToyEvent);

    const dots = [...Array(TOY_DOTS).keys()];
    this.order = dots.toSorted((a, b) => this.#around(a, b) || a - b);
  }

  /** The position of every dot after `time` steps. */
  stateAt(time: number): Int32Array {
    return this.#player.stateAt(time);
  }

  /** The dot whose turn it was in step `time`, or undefined at the start. */
  lastTurn(time: number): number | undefined {
    return time === 0 ? undefined : this.#log.values[this.#log.starts[time - 1]];
  }

  groupsIn(state: Int32Array): Uint8Array {
    return Uint8Array.from({ length: TOY_DOTS }, (_, dot) => groupOf(...this.#left(state, dot)));
  }

  /**
   * The counters over the whole run, as a cloth. Each column shows the end of some steps. Its
   * stitches stand for all dots, sorted by group from far to near, with a few dots per stitch. A
   * stitch has the group of the dot in its middle. The values go column by column.
   */
  cloth(rows: number, columns: number): Uint8Array {
    if (TOY_DOTS % rows !== 0 || TOY_STEPS % columns !== 0) {
      throw new RangeError(`${rows} rows and ${columns} columns do not divide the run evenly.`);
    }
    const stitches = new Uint8Array(rows * columns);
    const perStitch = TOY_DOTS / rows;
    for (let column = 0; column < columns; column++) {
      const time = ((column + 1) * TOY_STEPS) / columns;
      const sorted = this.groupsIn(this.stateAt(time)).sort();
      for (let row = 0; row < rows; row++) {
        stitches[column * rows + row] = sorted[Math.floor((row + 0.5) * perStitch)];
      }
    }
    return stitches;
  }

  /** From a dot to its place. */
  #left(state: Int32Array, dot: number): [number, number] {
    return [state[2 * dot] - this.places[2 * dot], state[2 * dot + 1] - this.places[2 * dot + 1]];
  }

  /** Below 0 if the place of dot a comes before that of dot b, going around the ring once. */
  #around(a: number, b: number): number {
    const [ax, ay, bx, by] = [
      this.places[2 * a],
      this.places[2 * a + 1],
      this.places[2 * b],
      this.places[2 * b + 1],
    ];
    const half = (x: number, y: number) => (y < 0 || (y === 0 && x < 0) ? 0 : 1);
    // Within one half, the cross product tells which comes first. Whole numbers keep it exact.
    return half(ax, ay) - half(bx, by) || bx * ay - by * ax;
  }
}
