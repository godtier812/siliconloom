/**
 * Prepares the data of the opening shot from a recorded build. This runs when the site is built, so that the
 * page does not have to work it out. Everything here comes from the recording. The movement of the gates is
 * sampled, because the recording has far more moves than the shot has pictures.
 */
import type { Lines, Size } from "@siliconloom/engine";
import { factory } from "../chip/factory.ts";
import { pinMiddle } from "../chip/places.ts";
import { type ChipRun, LAYERS } from "../chip/run.ts";

/** The gates are shown at this many moments, spread evenly over all temperatures. */
const SAMPLES = 28;

export type Numbers = Readonly<Record<string, number>>;

/** A change of a net's value: the step, the net, its new value and its logic level. */
export type Signal = readonly [step: number, net: number, value: number, level: number];

/** A place that several nets used, on one layer, with the step that began it and the one that ended it. */
export type Conflict = readonly [layer: number, i: number, j: number, born: number, died: number];

export interface OpeningData {
  readonly seed: number;
  /** The size of the chip in nanometers, and the lower edge of each row. */
  readonly size: Size;
  readonly rows: readonly number[];
  readonly grid: { readonly x: Lines; readonly y: Lines };
  readonly site: Size;
  /** Every second row is upside down, so that neighbors share a power rail. */
  readonly flipped: readonly boolean[];
  /** The ends of each net, the one that drives it first. A pin is measured from the corner of its gate.
      A port has the gate -1 and is measured from the corner of the chip. */
  readonly nets: readonly (readonly (readonly [gate: number, x: number, y: number])[])[];
  /** The width of a wire on met1 to met4. */
  readonly widths: readonly number[];
  readonly ports: readonly { readonly x: number; readonly y: number }[];
  readonly stages: readonly {
    readonly stage: string;
    readonly start: number;
    readonly end: number;
  }[];
  /** The kinds of gates, and for each gate its kind and the step that puts it down. */
  readonly cells: readonly { readonly name: string; readonly width: number }[];
  readonly kinds: readonly number[];
  readonly puts: readonly number[];
  /** Where all gates stand after some steps: the site and the row of each. */
  readonly samples: readonly {
    readonly step: number;
    readonly site: readonly number[];
    readonly row: readonly number[];
  }[];
  /** All pieces of metal that were ever drawn, with one list per property. */
  readonly pieces: {
    readonly net: readonly number[];
    /** 1 for met1 and so on. A via counts for the upper one of its two layers, and is negative. */
    readonly layer: readonly number[];
    /** One end, as numbers of grid lines, and the way to the other end. */
    readonly i: readonly number[];
    readonly j: readonly number[];
    readonly di: readonly number[];
    readonly dj: readonly number[];
    /** The step that draws it, and the step that takes it away again or -1. */
    readonly born: readonly number[];
    readonly died: readonly number[];
  };
  readonly conflicts: readonly Conflict[];
  /** The step in which each routing round starts, and how many conflicts it has to settle. */
  readonly rounds: readonly { readonly step: number; readonly conflicts: number }[];
  /** How many checks of the finished metal failed. */
  readonly failed: number;
  readonly signals: readonly Signal[];
  /** The steps in which numbers arrive at the inputs, and those numbers. */
  readonly inputs: readonly { readonly step: number; readonly numbers: Numbers }[];
  /** The nets of the output ports, lowest bit first. */
  readonly outputs: readonly number[];
}

export function openingData(run: ChipRun, seed: number, inputs: readonly Numbers[]): OpeningData {
  const { replay, chip } = run;
  const { design, floorplan } = chip.layout;
  const { grid } = factory;
  const column = (x: number) => (x - grid.x.first) / grid.x.step;
  const line = (y: number) => (y - grid.y.first) / grid.y.step;
  const cells = [...new Set(design.gates.map(({ cell }) => cell))].sort();
  const place = replay.stages.find(({ stage }) => stage === "place")!;

  const puts: number[] = [];
  const cooled: number[] = [];
  const pieces = {
    net: [] as number[],
    layer: [] as number[],
    i: [] as number[],
    j: [] as number[],
    di: [] as number[],
    dj: [] as number[],
    born: [] as number[],
    died: [] as number[],
  };
  const rounds: { step: number; conflicts: number }[] = [];
  const signals: Signal[] = [];
  const arrivals: { step: number; numbers: Numbers }[] = [];
  const conflicts = new Conflicts();
  /** The pieces that each net has now. */
  const own = design.nets.map((): number[] => []);
  let left = 0;

  const add = (step: number, net: number, layer: number, ends: readonly number[]) => {
    const [x1, y1, x2, y2] = ends;
    const [i, j] = [column(x1), line(y1)];
    const [di, dj] = [column(x2) - i, line(y2) - j];
    own[net].push(pieces.net.length);
    pieces.net.push(net);
    pieces.layer.push(layer);
    pieces.i.push(i);
    pieces.j.push(j);
    pieces.di.push(di);
    pieces.dj.push(dj);
    pieces.born.push(step);
    pieces.died.push(-1);
    if (layer < 0) {
      // A via uses a place on both of its layers. Two nets never share the pin of a gate.
      if (layer < -1) conflicts.use(step, net, -layer - 1, i, j);
      conflicts.use(step, net, -layer, i, j);
      return;
    }
    const length = Math.abs(di) + Math.abs(dj);
    for (let k = 0; k <= length; k++) {
      conflicts.use(step, net, layer, i + Math.sign(di) * k, j + Math.sign(dj) * k);
    }
  };

  for (let step = 1; step <= replay.length; step++) {
    const { name, values } = replay.eventAt(step);
    const [first, second, third, ...rest] = values;
    if (name === "put") puts[first] = step;
    else if (name === "cool") cooled.push(step);
    else if (name === "round") rounds.push({ step, conflicts: left });
    else if (name === "conflicts") left = first;
    else if (name === "wire") add(step, first, third, rest);
    else if (name === "via") add(step, first, -third - 1, [...rest, ...rest]);
    else if (name === "ripUp") {
      for (const piece of own[first]) pieces.died[piece] = step;
      own[first] = [];
      conflicts.release(step, first);
    } else if (name === "step") arrivals.push({ step, numbers: inputs[first - 1] });
    else if (name === "signal") signals.push([step, first, second, third]);
  }

  // From the random start, over temperatures at equal distances, to the finished placement.
  const steps = Array.from({ length: SAMPLES }, (_, k) => {
    if (k === 0) return Math.max(...puts);
    if (k === SAMPLES - 1) return place.end;
    return cooled[Math.round((k * (cooled.length - 1)) / (SAMPLES - 1))];
  });

  return {
    seed,
    size: { width: floorplan.core.x2, height: floorplan.core.y2 },
    rows: floorplan.rows.map(({ y }) => y),
    flipped: floorplan.rows.map(({ flipped }) => flipped),
    nets: design.nets.map(({ driver, sinks }) =>
      [driver, ...sinks].map((end) => {
        if ("port" in end) {
          const { x, y } = floorplan.ports.find(({ port }) => port === end.port)!.at;
          return [-1, x, y] as const;
        }
        const { x, y } = pinMiddle(design.gates[end.gate].cell, end.pin);
        return [end.gate, x, y] as const;
      }),
    ),
    grid,
    site: factory.site,
    widths: LAYERS.map((layer) => factory.layers[layer].width),
    ports: floorplan.ports.map(({ at }) => at),
    stages: replay.stages,
    cells: cells.map((name) => ({ name, width: factory.cells[name].width })),
    kinds: design.gates.map(({ cell }) => cells.indexOf(cell)),
    puts,
    samples: steps.map((step) => {
      const { site, row } = replay.momentAt(step);
      return { step, site: [...site], row: [...row] };
    }),
    pieces,
    conflicts: conflicts.spans,
    rounds,
    failed: chip.checks.filter(({ status }) => status === "failed").length,
    signals,
    inputs: arrivals,
    outputs: design.ports.filter(({ direction }) => direction === "out").map(({ net }) => net),
  };
}

/** Finds out from when to when a place was used by more than one net. */
class Conflicts {
  readonly spans: [number, number, number, number, number][] = [];
  /** The nets on each place, and the open span of each place in conflict. */
  readonly #users = new Map<string, Set<number>>();
  readonly #open = new Map<string, number>();
  readonly #places = new Map<number, Set<string>>();

  use(step: number, net: number, layer: number, i: number, j: number): void {
    const place = `${layer} ${i} ${j}`;
    const users = this.#users.get(place) ?? new Set<number>();
    this.#users.set(place, users.add(net));
    this.#places.set(net, (this.#places.get(net) ?? new Set<string>()).add(place));
    if (users.size < 2 || this.#open.has(place)) return;
    this.#open.set(place, this.spans.length);
    this.spans.push([layer, i, j, step, -1]);
  }

  /** The net gives all of its places back. */
  release(step: number, net: number): void {
    for (const place of this.#places.get(net) ?? []) {
      const users = this.#users.get(place)!;
      users.delete(net);
      const span = this.#open.get(place);
      if (span === undefined || users.size > 1) continue;
      this.spans[span][4] = step;
      this.#open.delete(place);
    }
    this.#places.delete(net);
  }
}
