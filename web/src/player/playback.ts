/** Moves the time of a replay forward. The page passes in how much time went by on the clock. */
import type { Track } from "./track.ts";

/** How long the first run stays at the start, in milliseconds. */
export const WAIT = 700;
/** For people who asked for less motion: how long each still picture stays, in milliseconds. */
export const STILL_TIME = 500;
/** After a longer break, such as a hidden tab, it goes on from here instead of skipping ahead. */
const LONGEST_FRAME = 100;

export class Playback {
  readonly track: Track;
  speed = 1;
  /** True shows a few still pictures instead of smooth motion. */
  stills = false;
  /** The current step, and the place on the timeline in milliseconds of normal speed. */
  #time = 0;
  #passed = 0;
  #playing = false;
  #wait = 0;
  #still = 0;

  constructor(track: Track) {
    this.track = track;
  }

  /** The current step, from 0 to the length of the track. */
  get time(): number {
    return this.#time;
  }

  /** The place on the timeline, from 0 to 1. */
  get share(): number {
    return this.#passed / this.track.duration;
  }

  get playing(): boolean {
    return this.#playing;
  }

  play({ wait = false } = {}): void {
    if (this.#time === this.track.length) this.jump(0);
    this.#wait = wait ? WAIT : 0;
    this.#still = 0;
    this.#playing = true;
  }

  pause(): void {
    this.#playing = false;
  }

  /** Goes to a step and stops there. */
  jump(time: number): void {
    this.#playing = false;
    this.#time = Math.min(this.track.length, Math.max(0, Math.round(time)));
    this.#passed = this.track.shareOf(this.#time) * this.track.duration;
  }

  /** Goes to a place on the timeline and stops there. */
  seek(share: number): void {
    const place = Math.min(1, Math.max(0, share));
    this.jump(this.track.stepAt(place));
    this.#passed = place * this.track.duration;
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
    this.#passed += passed * this.speed;
    if (this.#passed >= this.track.duration) {
      this.jump(this.track.length);
      return;
    }
    // Rounding may put a step a hair behind its own place on the timeline. Time never goes back.
    this.#time = Math.max(this.#time, this.track.stepAt(this.share));
  }
}
