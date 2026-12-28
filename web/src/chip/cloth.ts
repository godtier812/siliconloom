/**
 * The timeline of a build as a cloth: each column shows one moment of the recording. What its stitches
 * mean depends on the stage, and the page says it next to the cloth.
 */
import type { Nm } from "@siliconloom/engine";
import { prepare } from "../player/canvas.ts";
import { type ChipRun, LAYERS } from "./run.ts";

/** The kinds of stitches. The cloth stores their position in this list. */
export const STITCHES = [
  "none",
  "plain",
  "met1",
  "met2",
  "met3",
  "met4",
  "conflict",
  "one",
  "zero",
] as const;
type Stitch = (typeof STITCHES)[number];

export interface Woven {
  readonly rows: number;
  readonly columns: number;
  /** Column by column, and in each from the bottom up. */
  readonly stitches: Uint8Array;
  /** How much of the wire estimate, and how much wire, one stitch stands for. */
  readonly estimatePerStitch: Nm;
  readonly wirePerStitch: Nm;
  /** A white stitch stands for up to this many places in conflict. */
  readonly conflictsPerStitch: number;
}

/** While wires are drawn, conflicts get this part of the height, from the top. */
const CONFLICT_PART = 0.35;

/** `stepAt` turns a place on the cloth into a step. A page may show a part of a run only. */
export function weave(
  run: ChipRun,
  rows: number,
  columns: number,
  stepAt = (share: number) => run.track.stepAt(share),
): Woven {
  const { replay, chip } = run;
  // Each column shows the last step before its right end.
  const steps = Array.from({ length: columns }, (_, k) => stepAt((k + 1) / columns - 1e-9));
  const moments = steps.map((step) => {
    const moment = replay.momentAt(step);
    return { moment, metal: moment.stage === "route" ? run.metalAt(step) : undefined };
  });
  const highest = (values: number[]) => Math.max(...values, 0);
  const totals = moments.map(({ metal }) =>
    metal === undefined ? 0 : LAYERS.reduce((sum, layer) => sum + metal.lengths[layer], 0),
  );
  const conflictRows = Math.floor(rows * CONFLICT_PART);
  const estimatePerStitch = highest(moments.map(({ moment }) => moment.estimate)) / rows;
  const wirePerStitch = highest(totals) / (rows - conflictRows);
  const mostConflicts = highest(moments.map(({ metal }) => metal?.conflicts.length ?? 0));
  const conflictsPerStitch = Math.max(1, Math.ceil(mostConflicts / conflictRows));

  const stitches = new Uint8Array(rows * columns);
  moments.forEach(({ moment, metal }, k) => {
    /** Fills some rows of this column, given in rows from the bottom, with fractions. */
    const fill = (from: number, to: number, kind: Stitch) => {
      const [start, end] = [Math.round(from), Math.min(rows, Math.round(to))];
      if (end > start) stitches.fill(STITCHES.indexOf(kind), k * rows + start, k * rows + end);
    };
    if (moment.stage === "place") {
      fill(0, moment.estimate / estimatePerStitch, "plain");
    } else if (metal !== undefined) {
      let below = 0;
      for (const layer of LAYERS) {
        const top = below + metal.lengths[layer] / wirePerStitch;
        fill(below, top, layer);
        below = top;
      }
      fill(rows - Math.ceil(metal.conflicts.length / conflictsPerStitch), rows, "conflict");
    } else if (moment.stage === "check") {
      const passed = chip.checks.filter(({ status }) => status === "passed").length;
      fill(0, (rows * passed) / chip.checks.length, "plain");
    } else if (moment.stage === "signals") {
      const share = (value: number) =>
        (rows * moment.value.filter((one) => one === value).length) / moment.value.length;
      fill(0, share(1), "one");
      fill(share(1), share(1) + share(0), "zero");
    }
  });
  return { rows, columns, stitches, estimatePerStitch, wirePerStitch, conflictsPerStitch };
}

export interface ClothColors {
  background: string;
  quiet: string;
  /** One color for each kind of stitch. "none" is never drawn. */
  stitches: Readonly<Record<Exclude<Stitch, "none">, string>>;
}

export class ChipCloth {
  readonly #canvas: HTMLCanvasElement;
  readonly #colors: ClothColors;
  #ready: { key: string; run: ChipRun; picture: HTMLCanvasElement; woven: Woven } | undefined;

  constructor(canvas: HTMLCanvasElement, colors: ClothColors) {
    this.#canvas = canvas;
    this.#colors = colors;
  }

  /**
   * Draws the cloth up to a place on the timeline. `edge` is the empty space on both sides, where the
   * threads go on without stitches. A column appears once all of its steps are over.
   */
  draw(run: ChipRun, share: number, edge: number, stepAt?: (share: number) => number): Woven {
    const { context: c, width, height, density } = prepare(this.#canvas);
    const inside = width - 2 * edge;
    const key = [width, height, density, edge].join();
    if (this.#ready?.key !== key || this.#ready.run !== run) {
      const small = width < 560;
      const rows = Math.max(8, Math.round(height / (small ? 5.5 : 7)));
      const columns = Math.max(1, Math.round(inside / (small ? 6 : 10)));
      const woven = weave(run, rows, columns, stepAt);
      this.#ready = { key, run, woven, picture: this.#paint(woven, inside, height, density) };
    }
    const { woven, picture } = this.#ready;
    c.fillStyle = this.#colors.quiet;
    c.globalAlpha = 0.45;
    for (let row = 0; row < woven.rows; row++) {
      c.fillRect(0, ((row + 0.5) * height) / woven.rows - 0.75, width, 1.5);
    }
    c.globalAlpha = 1;
    const done = (Math.floor(share * woven.columns + 1e-9) * inside) / woven.columns;
    if (done > 0) {
      c.save();
      c.beginPath();
      c.rect(edge, 0, done, height);
      c.clip();
      c.drawImage(picture, edge, 0, inside, height);
      c.restore();
    }
    return woven;
  }

  /** The whole cloth, drawn once. */
  #paint({ rows, columns, stitches }: Woven, width: number, height: number, density: number) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    const c = canvas.getContext("2d")!;
    c.scale(canvas.width / width, canvas.height / height);
    const [across, down] = [width / columns, height / rows];
    const { background, quiet } = this.#colors;
    for (let column = 0; column < columns; column++) {
      for (let row = 0; row < rows; row++) {
        const kind = STITCHES[stitches[column * rows + row]];
        if (kind === "none") continue;
        const [x, y] = [column * across, height - (row + 1) * down];
        c.fillStyle = background;
        c.fillRect(x, y, across, down);
        c.fillStyle = this.#colors.stitches[kind];
        c.fillRect(x + across * 0.16, y, across * 0.68, down);
        // A plain weave: the long thread goes over every second stitch. This part means nothing.
        if ((row + column) % 2 === 1) {
          c.fillStyle = background;
          c.fillRect(x, y + down * 0.22, across, down * 0.56);
          c.fillStyle = quiet;
          c.fillRect(x, y + down * 0.34, across, down * 0.32);
        }
      }
    }
    return canvas;
  }
}
