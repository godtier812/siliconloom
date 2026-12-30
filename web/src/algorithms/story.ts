/**
 * What the page about placement tells, worked out from the recording of a real build: the random start, the box
 * around a net, two moves that only help together, and the cooling. Nothing here draws or touches the page.
 */
import type { GateId, NetId, Nm, Rect } from "@siliconloom/engine";
import {
  boxAround,
  endsOf,
  type Position,
  type Positions,
  positionsOf,
  standingAt,
} from "../chip/places.ts";
import type { Room } from "../chip/moving.ts";
import type { ChipRun } from "../chip/run.ts";

/** One temperature: the step that begins it, and the wire estimate at that moment. */
export interface Cooling {
  readonly step: number;
  readonly temperature: Nm;
  readonly estimate: Nm;
}

/** A kept move: the gates that it moved, and how much longer it made the wires. */
export interface Move {
  readonly gates: readonly GateId[];
  readonly change: Nm;
}

/** Two kept moves in a row. Each one alone makes the wires longer, and only both together make them shorter. */
export interface WayOut {
  /** The step of the first move. The second one is the next step. */
  readonly step: number;
  /** How much longer each one made the wires at its turn. */
  readonly changes: readonly [Nm, Nm];
  /** How much longer the second one would have made them without the first. */
  readonly alone: Nm;
}

/** The chip counts as hot until the temperature has fallen to this part of the first one. */
const HOT = 1 / 4;

/**
 * The empty room around the chip in the picture, in layout pixels. It holds the names of the ports. On a narrow
 * screen, two steps have a thermometer below the chip, and the last step always writes something there.
 */
export function roomAround(step: string, isNarrow: boolean): Room {
  const [side, edge] = isNarrow ? [24, 32] : [30, 40];
  const heat = isNarrow && (step === "swap" || step === "cool") ? 46 : 0;
  const below = heat + (step === "result" ? 26 : 0);
  return { top: edge, right: side, bottom: edge + below, left: side };
}

/** Half the way around a box. */
export const halfAround = ({ x1, y1, x2, y2 }: Rect): Nm => x2 - x1 + (y2 - y1);

export class PlacingStory {
  readonly run: ChipRun;
  /** The step after which all gates stand at random places, and the last step of the stage. */
  readonly start: number;
  readonly end: number;
  /** The gates in the order in which they got their random places. */
  readonly order: readonly GateId[];
  readonly coolings: readonly Cooling[];
  readonly wayOut: WayOut;

  constructor(run: ChipRun) {
    this.run = run;
    const { replay } = run;
    const { start, end } = replay.stages.find(({ stage }) => stage === "place")!;
    const steps = Array.from({ length: end - start }, (_, i) => start + 1 + i);
    const named = (name: string) =>
      steps.flatMap((step) => {
        const event = replay.eventAt(step);
        return event.name === name ? [{ step, values: event.values }] : [];
      });
    this.order = named("put").map(({ values }) => values[0] as GateId);
    this.start = start + 1 + this.order.length;
    this.end = end;
    this.coolings = named("cool").map(({ step, values }) => ({
      step,
      temperature: values[0],
      estimate: values[1],
    }));
    this.wayOut = this.#findWayOut();
  }

  positionsAt(step: number): Positions {
    return positionsOf(this.run.chip.layout, this.run.replay.momentAt(step));
  }

  /** The box around all ends of a net that have a place. */
  boxAt(positions: Positions, net: NetId): Rect {
    return boxAround(endsOf(this.run.chip.layout, positions, net));
  }

  /** The placer's measure, also for gates between two places. A net counts once it has two ends. */
  estimateOf(positions: Positions): Nm {
    const { layout } = this.run.chip;
    return layout.design.nets.reduce((sum, { id }) => {
      const ends = endsOf(layout, positions, id);
      return ends.length < 2 ? sum : sum + halfAround(boxAround(ends));
    }, 0);
  }

  /** The nets that a gate belongs to. */
  netsOf(gate: GateId): NetId[] {
    return this.run.chip.layout.design.nets
      .filter(({ driver, sinks }) =>
        [driver, ...sinks].some((end) => "gate" in end && end.gate === gate),
      )
      .map(({ id }) => id);
  }

  /** From 0, the hottest, to 1: which temperature it is, and the last step that belongs to it. */
  coolingAt(share: number): { index: number; step: number } {
    const { length } = this.coolings;
    const index = Math.min(length - 1, Math.max(0, Math.floor(share * length)));
    return { index, step: index < length - 1 ? this.coolings[index + 1].step - 1 : this.end };
  }

  moveAt(step: number): Move | undefined {
    const { replay } = this.run;
    const { name, values } = replay.eventAt(step);
    if (name !== "swap" && name !== "shift") return undefined;
    const [before, after] = [step - 1, step].map((at) => replay.momentAt(at).estimate);
    const gates = (name === "swap" ? [values[0], values[1]] : [values[0]]) as GateId[];
    return { gates, change: after - before };
  }

  /** The step of the next kept move. After the last one it starts again. */
  nextMove(step: number): number {
    for (let at = step + 1; at <= this.end; at++) {
      if (this.moveAt(at) !== undefined) return at;
    }
    return this.nextMove(this.start);
  }

  /**
   * Of all swaps that follow each other, it takes the pair that shows best why bad moves are kept. That is the one
   * where the smallest of three numbers is the largest: how much longer each of the two moves alone makes the
   * wires, and how much shorter both together make them. The chip has to be hot, because a cold one keeps nearly
   * no bad moves.
   */
  #findWayOut(): WayOut {
    const { replay } = this.run;
    let now = [...this.positionsAt(this.start)];
    let estimate = this.coolings[0].estimate;
    let before: { positions: Positions; estimate: Nm } | undefined;
    let best: (WayOut & { score: Nm }) | undefined;
    for (let step = this.start + 1; step <= this.end; step++) {
      const { name, values } = replay.eventAt(step);
      if (name === "cool" && values[0] < HOT * this.coolings[0].temperature) break;
      const last = { positions: now, estimate };
      if (name === "swap") {
        now = swapped(now, values[0], values[1]);
        estimate = values[2];
        if (before !== undefined) {
          const changes = [last.estimate - before.estimate, estimate - last.estimate] as const;
          const least = Math.min(changes[0], -changes[0] - changes[1]);
          if (least > (best?.score ?? 0)) {
            const other = this.estimateOf(swapped(before.positions, values[0], values[1]));
            const alone = other - before.estimate;
            const score = Math.min(least, alone);
            if (score > (best?.score ?? 0)) best = { step: step - 1, changes, alone, score };
          }
        }
        before = last;
        continue;
      }
      before = undefined;
      if (name === "shift") {
        now = [...now];
        now[values[0]] = standingAt(this.run.chip.layout, values[1], values[2]);
        estimate = values[3];
      }
    }
    if (best === undefined) throw new Error("No two moves of this chip only help together.");
    const { step, changes, alone } = best;
    return { step, changes, alone };
  }
}

function swapped(positions: Positions, a: number, b: number): (Position | undefined)[] {
  const now = [...positions];
  [now[a], now[b]] = [now[b], now[a]];
  return now;
}

const mix = (a: number, b: number, share: number) => a + (b - a) * share;

/**
 * Gates on their way from one place to another. `share` goes from 0 to 1. With a `bow`, two gates that swap go
 * around each other instead of through each other. Without a first place, a gate is at its new one at once.
 */
export function between(from: Positions, to: Positions, share: number, bow = 0): Positions {
  if (share >= 1) return to;
  return to.map((end, id) => {
    const start = from[id];
    if (start === undefined || end === undefined) return end;
    const aside = bow * Math.sin(Math.PI * share);
    return {
      x: mix(start.x, end.x, share) + aside * (end.y - start.y),
      y: mix(start.y, end.y, share) - aside * (end.x - start.x),
      flip: mix(start.flip, end.flip, share),
    };
  });
}
