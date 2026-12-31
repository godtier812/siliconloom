/** Notices when the pictures of the opening shot come too slowly, so that the shot can save work. */

/** Most screens show 60 pictures per second. In low-power mode, phones show 30, however little there is to draw. */
const USUAL = 1000 / 60;
const LOW_POWER = 1000 / 30;
/** A picture is slow if it takes this much longer than the screen needs anyway. */
const SLOW = 1.26;
/** It judges after this many pictures, or after a second if at least a few have come by then. */
const MANY = 40;
const FEW = 8;
const SECOND = 1000;

export class Pace {
  readonly #limit: number;
  #times: number[] = [];

  /**
   * `resting` is the time from one picture to the next while nothing is drawn. Where it is longer than in
   * low-power mode, the computer itself is slow, and that must not pass for the best that its screen can do.
   */
  constructor(resting: number) {
    this.#limit = SLOW * Math.min(LOW_POWER, Math.max(USUAL, resting));
  }

  /** Takes the time since the last picture, in milliseconds. Now and then it says that they come too slowly. */
  isTooSlow(took: number): boolean {
    this.#times.push(took);
    const count = this.#times.length;
    const all = this.#times.reduce((sum, one) => sum + one, 0);
    if (count < FEW || (count < MANY && all < SECOND)) return false;
    // It takes more than a few slow ones. A single pause does not count, for example while another tab is open.
    const slow = this.#times.filter((one) => one > this.#limit).length;
    this.reset();
    return slow > count / 3;
  }

  /** Forgets all pictures so far. */
  reset(): void {
    this.#times = [];
  }
}

/**
 * Measures the time from one picture to the next while nothing is drawn, in milliseconds. Fewer pixels could not
 * make them come any faster. A page that still loads delays some of them, so the short times count. The very
 * shortest one may be a slip.
 */
export async function restingPace(
  nextPicture: (draw: (time: number) => void) => unknown = requestAnimationFrame,
): Promise<number> {
  const COUNT = 10;
  const times: number[] = [];
  while (times.length <= COUNT) {
    times.push(await new Promise<number>((resolve) => nextPicture(resolve)));
  }
  const gaps = times.slice(1).map((time, i) => time - times[i]);
  return gaps.sort((a, b) => a - b)[1];
}
