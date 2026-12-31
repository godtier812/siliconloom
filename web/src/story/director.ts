/**
 * Plays short scenes, one at a time: things move, wait and move on. A new scene ends the one before it at once,
 * so a visitor who scrolls on or touches something never has to wait.
 */

export interface Scene {
  /** Calls `draw` for every picture, with a number that goes from 0 to 1 in this time. */
  readonly move: (
    milliseconds: number,
    draw: (share: number) => void,
    ease?: (share: number) => number,
  ) => Promise<void>;
  readonly wait: (milliseconds: number) => Promise<void>;
  /** Whether somebody asked for less motion. Then nothing moves, and only the end of each movement shows. */
  readonly isStill: boolean;
}

/** Starts and ends slowly. */
export const softly = (share: number) => share * share * (3 - 2 * share);
export const evenly = (share: number) => share;

export interface Surroundings {
  /** Asks for the time of the next picture, as requestAnimationFrame does. */
  readonly nextPicture: (draw: (time: number) => void) => unknown;
  readonly wantsLess: () => boolean;
}
const browser: Surroundings = {
  nextPicture: (draw) => requestAnimationFrame(draw),
  wantsLess: () => matchMedia("(prefers-reduced-motion: reduce)").matches,
};

export class Director {
  readonly #surroundings: Surroundings;
  /** The number of the scene that may still move something. */
  #current = 0;
  #isPlaying = false;
  /** Called when something starts to play, and when nothing plays any more. */
  onChange: ((isPlaying: boolean) => void) | undefined;

  constructor(surroundings = browser) {
    this.#surroundings = surroundings;
  }

  get isPlaying(): boolean {
    return this.#isPlaying;
  }

  play(scene: (scene: Scene) => Promise<void> | void): void {
    const own = ++this.#current;
    const { nextPicture, wantsLess } = this.#surroundings;
    const isStill = wantsLess();
    // A scene that has ended never hears back from its last movement. So it cannot do anything any more.
    const run = (milliseconds: number, draw: (share: number) => void) =>
      new Promise<void>((resolve) => {
        if (isStill || milliseconds <= 0) {
          draw(1);
          resolve();
          return;
        }
        let start: number | undefined;
        const show = (time: number) => {
          if (own !== this.#current) return;
          start ??= time;
          const share = Math.min(1, Math.max(0, time - start) / milliseconds);
          draw(share);
          if (share < 1) nextPicture(show);
          else resolve();
        };
        nextPicture(show);
      });
    this.#tell(true);
    const over = scene({
      isStill,
      wait: (milliseconds) => run(milliseconds, () => undefined),
      move: (milliseconds, draw, ease = softly) =>
        run(milliseconds, (share) => {
          draw(ease(share));
        }),
    });
    void Promise.resolve(over).then(() => {
      if (own === this.#current) this.#tell(false);
    });
  }

  /** Ends the scene. Everything stays where it is. */
  stop(): void {
    this.#current++;
    this.#tell(false);
  }

  #tell(isPlaying: boolean): void {
    if (isPlaying === this.#isPlaying) return;
    this.#isPlaying = isPlaying;
    this.onChange?.(isPlaying);
  }
}
