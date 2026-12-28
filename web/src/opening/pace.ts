/** Notices when the pictures of the opening shot come too slowly, so that the shot can save work. */

/** A picture that takes longer than this is slow, in milliseconds. At 60 pictures per second, each one takes 17. */
const SLOW = 21;
/** It judges after this many pictures, or after a second if at least a few have come by then. */
const MANY = 40;
const FEW = 8;
const SECOND = 1000;

export class Pace {
  #times: number[] = [];

  /** Takes the time since the last picture, in milliseconds. Now and then it says that they come too slowly. */
  isTooSlow(took: number): boolean {
    this.#times.push(took);
    const count = this.#times.length;
    const all = this.#times.reduce((sum, one) => sum + one, 0);
    if (count < FEW || (count < MANY && all < SECOND)) return false;
    // It takes more than a few slow ones. A single pause does not count, for example while another tab is open.
    const slow = this.#times.filter((one) => one > SLOW).length;
    this.reset();
    return slow > count / 3;
  }

  /** Forgets all pictures so far. */
  reset(): void {
    this.#times = [];
  }
}
