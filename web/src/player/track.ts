/**
 * How the steps of a recording are spread over the timeline. A place on the timeline is a share, from 0
 * at its left end to 1 at its right end.
 */
export interface Track {
  /** The number of steps, which is also the last one. Step 0 is the start, before anything happened. */
  readonly length: number;
  /** How long the whole run takes at normal speed, in milliseconds. */
  readonly duration: number;
  /** The step that shows at a place. */
  stepAt(share: number): number;
  shareOf(step: number): number;
}

/** Every step takes equally long. */
export class EvenTrack implements Track {
  readonly length: number;
  readonly duration: number;

  constructor(length: number, duration: number) {
    this.length = length;
    this.duration = duration;
  }

  stepAt(share: number): number {
    return Math.floor(share * this.length);
  }

  shareOf(step: number): number {
    return step / this.length;
  }
}

/** A stage of a run. It holds the steps after `start`, up to and including `end`. */
export interface StageLength {
  readonly start: number;
  readonly end: number;
  /** How long it takes at normal speed. */
  readonly seconds: number;
}

/**
 * Every stage gets its own part of the timeline, however many steps it has. Otherwise a stage with
 * thousands of tiny steps would leave no room for the others. Inside its part, each step of the stage
 * gets an equal slice.
 */
export class StageTrack implements Track {
  readonly length: number;
  readonly duration: number;
  /** The part of the timeline that belongs to each stage. */
  readonly sections: readonly { from: number; to: number }[];
  readonly #stages: readonly StageLength[];

  constructor(stages: readonly StageLength[]) {
    if (stages.length === 0) throw new RangeError("A run needs at least one stage.");
    this.#stages = stages;
    this.length = stages.at(-1)!.end;
    const total = stages.reduce((sum, { seconds }) => sum + seconds, 0);
    this.duration = 1000 * total;
    let passed = 0;
    this.sections = stages.map(({ seconds }) => {
      const from = passed / total;
      passed += seconds;
      return { from, to: passed / total };
    });
  }

  stepAt(share: number): number {
    if (share <= 0) return 0;
    const i = this.sections.findIndex(({ to }) => share < to);
    if (i === -1) return this.length;
    const { from, to } = this.sections[i];
    const { start, end } = this.#stages[i];
    const slice = Math.floor(((share - from) / (to - from)) * (end - start));
    return Math.min(end, start + 1 + slice);
  }

  shareOf(step: number): number {
    if (step <= 0) return 0;
    if (step >= this.length) return 1;
    const i = this.#stages.findIndex(({ end }) => step <= end);
    const { from, to } = this.sections[i];
    const { start, end } = this.#stages[i];
    // The middle of its slice. At the edge, rounding could turn it into the step before.
    return from + ((step - start - 0.5) / (end - start)) * (to - from);
  }
}
