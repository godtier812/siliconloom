/**
 * What the opening shot shows at any time. It turns the steps of the recording into seconds, and works out
 * where everything is. Nothing here draws. The scene draws what this says, and nothing else.
 */
import type { Numbers, OpeningData } from "./data.ts";

/** How long each part of the shot takes, in seconds. */
const SECONDS = {
  floorplan: 0.9,
  /** The gates get their random starting places. */
  puts: 0.9,
  place: 2.7,
  route: 4.2,
  /** Nothing moves while the metal is checked, but there has to be time to read about it. */
  check: 1.1,
  /** The first numbers arrive, then one bit changes. */
  signals: [0.9, 1.4],
  /** The camera comes to rest. */
  rest: 1.3,
};
/** A little more than the rounding errors of all sums below. */
const TINY = 1e-7;
export const NEVER = 1e9;

/** A piece of metal, in nanometers, and from when to when it exists, in seconds. */
export interface TimedPiece {
  readonly net: number;
  /** 1 for met1 and so on. A via counts for the upper one of its two layers. */
  readonly layer: number;
  readonly isVia: boolean;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly born: number;
  readonly died: number;
}

export interface TimedConflict {
  readonly layer: number;
  readonly x: number;
  readonly y: number;
  readonly born: number;
  readonly died: number;
}

/** A connection that has no metal yet, from the pin that drives a net to one that reads it. */
export interface Thread {
  readonly net: number;
  /** The gates at both ends, or -1 for a port. */
  readonly gates: readonly [number, number];
  readonly born: number;
  readonly died: number;
}

export interface GateNow {
  /** The lower left corner, in nanometers. */
  readonly x: number;
  readonly y: number;
  readonly isDown: boolean;
  /** From 0 for a gate that stands still to 1 in the middle of a long way. */
  readonly motion: number;
  /** 1 in a row that is upside down, 0 in the others, and in between on the way from one to the other. */
  readonly flip: number;
}

export class OpeningModel {
  readonly data: OpeningData;
  readonly duration: number;
  readonly pieces: readonly TimedPiece[];
  readonly conflicts: readonly TimedConflict[];
  readonly threads: readonly Thread[];
  /** When each gate is put down. */
  readonly puts: readonly number[];
  /** By net: the times and values of its changes. */
  readonly #changes: readonly { readonly time: number; readonly value: number }[][];
  /** Between two marks, time and steps grow evenly. */
  readonly #marks: { readonly time: number; readonly step: number }[] = [{ time: 0, step: 0 }];
  readonly #samples: readonly { readonly time: number; readonly step: number }[];

  constructor(data: OpeningData) {
    this.data = data;
    const stage = (name: string) => data.stages.find((one) => one.stage === name)!;
    const go = (seconds: number, step: number) => {
      this.#marks.push({ time: this.#marks.at(-1)!.time + seconds, step });
    };
    go(SECONDS.floorplan, stage("place").start);
    const [random, ...later] = data.samples;
    go(SECONDS.puts, random.step);
    for (const { step } of later) go(SECONDS.place / later.length, step);
    go(SECONDS.route, stage("route").end);
    go(SECONDS.check, stage("check").end);
    data.inputs.forEach((input, set) => {
      // Every logic level takes equally long, so that a change runs through the chip like a wave.
      const until = data.inputs[set + 1]?.step ?? stage("signals").end + 1;
      const own = data.signals.filter(([step]) => step > input.step && step < until);
      const levels = Math.max(...own.map(([, , , level]) => level)) + 1;
      for (let level = 0; level < levels; level++) {
        const last = own.findLast(([, , , its]) => its <= level);
        go(SECONDS.signals[set] / levels, last?.[0] ?? input.step);
      }
    });
    go(SECONDS.rest, stage("signals").end);
    this.duration = this.#marks.at(-1)!.time;

    this.puts = data.puts.map((step) => this.timeOf(step));
    this.#samples = data.samples.map(({ step }) => ({ step, time: this.timeOf(step) }));
    const { x: across, y: up } = data.grid;
    const [xOf, yOf] = [across, up].map(
      ({ first, step }) =>
        (place: number) =>
          first + place * step,
    );
    const ends = (died: number) => (died === -1 ? NEVER : this.timeOf(died));
    const { net, layer, i, j, di, dj, born, died } = data.pieces;
    this.pieces = net.map((own, k) => ({
      net: own,
      layer: Math.abs(layer[k]),
      isVia: layer[k] < 0,
      x1: xOf(i[k]),
      y1: yOf(j[k]),
      x2: xOf(i[k] + di[k]),
      y2: yOf(j[k] + dj[k]),
      born: this.timeOf(born[k]),
      died: ends(died[k]),
    }));
    this.conflicts = data.conflicts.map(([level, column, line, start, end]) => ({
      layer: level,
      x: xOf(column),
      y: yOf(line),
      born: this.timeOf(start),
      died: ends(end),
    }));
    /** The time at which each net gets its first piece of metal. */
    const wired = data.nets.map((_, own) => this.pieces[net.indexOf(own)].born);
    this.threads = data.nets.flatMap(([[driver], ...sinks], own) =>
      sinks.map(([sink]) => ({
        net: own,
        gates: [driver, sink] as const,
        born: Math.max(...[driver, sink].map((gate) => (gate === -1 ? 0 : this.puts[gate]))),
        died: wired[own],
      })),
    );
    this.#changes = data.nets.map(() => []);
    for (const [step, own, value] of data.signals) {
      this.#changes[own].push({ time: this.timeOf(step), value });
    }
  }

  /** How many steps of the recording are over at some time. */
  stepAt(time: number): number {
    const last = this.#marks.findLastIndex((mark) => mark.time <= time + TINY);
    const [from, to] = [this.#marks[Math.max(0, last)], this.#marks[last + 1]];
    if (to === undefined) return from.step;
    const share = (time - from.time) / (to.time - from.time);
    return from.step + Math.floor(share * (to.step - from.step) + TINY * 100);
  }

  /** The time at which a step of the recording is reached. */
  timeOf(step: number): number {
    const next = this.#marks.findIndex((mark) => mark.step >= step);
    if (next <= 0) return 0;
    const [from, to] = [this.#marks[next - 1], this.#marks[next]];
    const share = (step - from.step) / (to.step - from.step);
    return from.time + share * (to.time - from.time);
  }

  /** Where every gate is. Between two samples it glides from one place to the next. */
  gatesAt(time: number): GateNow[] {
    const { samples, rows, flipped, site: own, puts } = this.data;
    const i = Math.max(
      0,
      this.#samples.findLastIndex((sample) => sample.time <= time + TINY),
    );
    const j = Math.min(i + 1, samples.length - 1);
    const span = this.#samples[j].time - this.#samples[i].time;
    const share = span === 0 ? 0 : Math.max(0, (time - this.#samples[i].time) / span);
    const eased = share < TINY ? 0 : share * share * (3 - 2 * share);
    const step = this.stepAt(time);
    return puts.map((put, gate) => {
      const [x1, x2] = [i, j].map((k) => samples[k].site[gate] * own.width);
      const [y1, y2] = [i, j].map((k) => rows[samples[k].row[gate]]);
      const [flip1, flip2] = [i, j].map((k) => Number(flipped[samples[k].row[gate]]));
      const way = Math.min(1, Math.hypot(x2 - x1, y2 - y1) / 10_000);
      return {
        x: x1 + eased * (x2 - x1),
        y: y1 + eased * (y2 - y1),
        isDown: put <= step,
        motion: 4 * eased * (1 - eased) * way,
        flip: flip1 + eased * (flip2 - flip1),
      };
    });
  }

  /** Where the ends of every thread are, in nanometers, and how much their gates are moving. */
  threadsAt(time: number, gates = this.gatesAt(time)) {
    const { nets, site: own } = this.data;
    const place = ([gate, dx, dy]: readonly [number, number, number]) => {
      if (gate === -1) return { x: dx, y: dy, motion: 0 };
      const { x, y, motion, flip } = gates[gate];
      return { x: x + dx, y: y + dy + flip * (own.height - 2 * dy), motion };
    };
    return nets.flatMap(([driver, ...sinks]) => {
      const from = place(driver);
      return sinks.map((sink) => {
        const to = place(sink);
        return {
          ...{ x1: from.x, y1: from.y, x2: to.x, y2: to.y },
          ...{ motion1: from.motion, motion2: to.motion },
        };
      });
    });
  }

  /** The changes of a net's value, in the order in which they happen. */
  changesOf(net: number): readonly { readonly time: number; readonly value: number }[] {
    return this.#changes[net];
  }

  /** The value of a net: 0, 1, or -1 before any signal has reached it. */
  valueAt(net: number, time: number): number {
    return this.#changes[net].findLast((change) => change.time <= time + TINY)?.value ?? -1;
  }

  /** What the outputs read, or undefined while some of them have no value. */
  readsAt(time: number): number | undefined {
    const bits = this.data.outputs.map((net) => this.valueAt(net, time));
    return bits.includes(-1) ? undefined : bits.reduce((sum, bit, i) => sum + bit * 2 ** i, 0);
  }

  /** One sentence about what is happening. */
  describe(time: number): string {
    const step = this.stepAt(time);
    const { stages, rows, samples, rounds, inputs, failed } = this.data;
    // A stage begins when the one before it is over, also if its own first change comes later.
    const { stage } = stages.findLast(({ start }) => this.timeOf(start) <= time) ?? stages[0];
    switch (stage) {
      case "place":
        return step <= samples[0].step
          ? "Every gate starts at a random place."
          : "Gates find their places.";
      case "route": {
        const round = Math.max(
          0,
          rounds.findLastIndex((one) => one.step <= step),
        );
        if (round === 0) return "Wires grow, net by net. Round 1.";
        const { conflicts } = rounds[round];
        return `Round ${round + 1} starts with ${conflicts} ${conflicts === 1 ? "conflict" : "conflicts"}.`;
      }
      case "check":
        return failed === 0
          ? "Our own check finds no shorts and no torn nets."
          : "Our own check finds faults.";
      case "signals": {
        const set = Math.max(
          0,
          inputs.findLastIndex((one) => one.step <= step),
        );
        const sum = product(inputs[set].numbers);
        if (step === stages.at(-1)!.end) {
          return `Finished. A simulation gives ${sum} = ${this.readsAt(time)!.toLocaleString("en-US")}.`;
        }
        return set === 0 ? `Two numbers arrive: ${sum}.` : `One bit changes: ${sum}.`;
      }
      default:
        return `An empty chip with ${rows.length} rows.`;
    }
  }
}

const product = (numbers: Numbers) => Object.values(numbers).join(" × ");
