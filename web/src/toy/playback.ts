/** Moves the time of a replay forward. The page passes in how much time went by on the clock. */

/** At normal speed the whole run takes 8 seconds. */
export const STEPS_PER_SECOND = 625;
/** How long the first run stays at the start, in milliseconds. */
export const WAIT = 700;
/** For people who asked for less motion: how long each still picture stays, in milliseconds. */
export const STILL_TIME = 500;
/** After a longer break, such as a hidden tab, it goes on from here instead of skipping ahead. */
const LONGEST_FRAME = 100;

export class Playback {
  readonly length: number;
  speed = 1;
  /** True shows a few still pictures instead of smooth motion. */
  stills = false;
  #exact = 0;
  #playing = false;
  #wait = 0;
  #still = 0;

  constructor(length: number) {
    this.length = length;
  }

  /** The current step, from 0 to `length`. */
  get time(): number {
    return Math.floor(this.#exact);
  }

  get playing(): boolean {
    return this.#playing;
  }

  play({ wait = false } = {}): void {
    if (this.time === this.length) this.#exact = 0;
    this.#wait = wait ? WAIT : 0;
    this.#still = 0;
    this.#playing = true;
  }

  pause(): void {
    this.#playing = false;
    this.#exact = this.time;
  }

  /** Goes to a step and stops there. */
  jump(time: number): void {
    this.#playing = false;
    this.#exact = Math.min(this.length, Math.max(0, Math.round(time)));
  }

  advance(milliseconds: number): void {
    if (!this.#playing) return;
    let passed = Math.min(milliseconds, LONGEST_FRAME);
    const waited = Math.min(this.#wait, passed);
    this.#wait -= waited;
    passed -= waited;
    if (this.stills) {
      this.#still += passed;
      if (this.#still < STILL_TIME) return;
      passed = this.#still;
      this.#still = 0;
    }
    this.#exact += (passed / 1000) * STEPS_PER_SECOND * this.speed;
    if (this.#exact >= this.length) {
      this.#exact = this.length;
      this.#playing = false;
    }
  }
}
