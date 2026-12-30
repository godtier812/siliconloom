/**
 * Draws a chip as woven threads. Gates are stitched patches, wires are threads that pass over and under
 * each other as on the real chip, and vias are knots. Positions, lengths and the widths of wires are to
 * scale. Nothing moves here unless it moved in the recording.
 */
import {
  type GateId,
  type Moment,
  type Nm,
  type Piece,
  type Point,
  type Size,
  UNKNOWN,
} from "@siliconloom/engine";
import { prepare } from "../player/canvas.ts";
import { factory } from "./factory.ts";
import { nameSpots, type Spot } from "./names.ts";
import {
  addLoose,
  type ChipColors,
  drawGround,
  drawKnot,
  drawPatch,
  drawPort,
  type Frame,
  knotRadius,
  type Line,
  NAMES,
  patchAt,
  strokeWires,
  wireWidth,
  xIn,
  yIn,
} from "./parts.ts";
import { cornerOf, endPlace } from "./places.ts";
import { type ChipRun, LAYERS } from "./run.ts";

/** Small pictures get smaller letters and finer stitches. */
const LARGE = { margin: 34, port: 13, name: 12.5, dash: [5, 3.5], thread: 1.3, edge: 1.1 };
const SMALL = { margin: 25, port: 11, name: 9.5, dash: [3, 2.5], thread: 0.9, edge: 0.8 };
/** Below this scale, in layout pixels per micrometer, a gate is too small to hold its name. */
const SMALLEST_NAMED = 16;

/** The largest scale at which the chip and the names of its ports fit. */
export function frameFor({ x2, y2 }: { x2: Nm; y2: Nm }, width: number, height: number): Frame {
  const { margin } = width < 560 ? SMALL : LARGE;
  const scale = Math.min((width - 2 * margin) / x2, (height - 2 * margin) / y2);
  return { scale, left: (width - scale * x2) / 2, bottom: (height + scale * y2) / 2 };
}

/** What the picture shows. Usually that is one step of a recording, but a page can also change things. */
export interface View {
  readonly moment: Moment;
  readonly pieces: readonly Piece[];
  readonly conflicts?: readonly { at: Point }[];
  /** What the last step changed, so that the picture can point at it. */
  readonly gates?: readonly number[];
  readonly piece?: Piece | undefined;
  /** Shows all metal in one color, so that the layers cannot be told apart. */
  readonly isPlain?: boolean;
  /** The values that the ports show, if they differ from those of their nets. */
  readonly ports?: Readonly<Record<string, number>>;
  /** Where a via was taken out, and the via under the pointer. */
  readonly gap?: Point | undefined;
  readonly pointed?: Point | undefined;
}

export class ChipPicture {
  readonly #canvas: HTMLCanvasElement;
  readonly #colors: ChipColors;
  #spots: { run: ChipRun; scale: number; spots: readonly Spot[] } | undefined;

  constructor(canvas: HTMLCanvasElement, colors: ChipColors) {
    this.#canvas = canvas;
    this.#colors = colors;
  }

  /** Draws the chip after some steps. If `points` is true, it marks what the last step changed. */
  draw(run: ChipRun, step: number, points: boolean): void {
    const { pieces, conflicts } = run.metalAt(step);
    const last = points ? this.#lastStep(run, step) : {};
    this.show(run, { moment: run.replay.momentAt(step), pieces, conflicts, ...last });
  }

  show(run: ChipRun, view: View): void {
    const { context: c, width, height } = prepare(this.#canvas);
    // For every line below. After a change of the canvas size, the browser has forgotten it.
    c.lineCap = c.lineJoin = "round";
    const frame = frameFor(run.chip.layout.floorplan.core, width, height);
    const style = width < 560 ? SMALL : LARGE;
    const { moment } = view;

    drawGround(c, this.#colors, frame, run.chip.layout.floorplan);
    this.#drawPorts(c, run, frame, style, view);
    moment.site.forEach((site, id) => {
      if (site === -1) return;
      const isMarked = view.gates?.includes(id) ?? false;
      this.#drawPatch(c, run, frame, style, moment, id as GateId, isMarked);
    });
    if (moment.stage === "place" || moment.stage === "route") {
      this.#drawLooseThreads(c, run, frame, style, moment);
    }
    this.#drawMetal(c, frame, view);
    this.#drawConflicts(c, frame, view.conflicts ?? []);
    this.#drawRings(c, frame, view);
    this.#drawNames(c, run, frame, style, moment);
  }

  #lastStep({ replay }: ChipRun, step: number): Pick<View, "gates" | "piece"> {
    if (step === 0) return {};
    const { name, values } = replay.eventAt(step);
    const gates =
      name === "swap"
        ? [values[0], values[1]]
        : name === "put" || name === "shift"
          ? [values[0]]
          : [];
    return { gates, piece: replay.pieceAt(step) };
  }

  /** The names of the ports, and their values once the finished chip gets signals. */
  #drawPorts(
    c: CanvasRenderingContext2D,
    run: ChipRun,
    frame: Frame,
    style: typeof LARGE,
    { moment: { value }, ports }: View,
  ): void {
    const { design, floorplan } = run.chip.layout;
    const { dim, text, pink, quiet } = this.#colors;
    const nets = new Map(design.ports.map(({ name, net }) => [name, net]));
    for (const { port, at } of floorplan.ports) {
      const now = ports?.[port] ?? value[nets.get(port)!];
      drawPort(c, quiet, frame, floorplan, at, {
        text: now === -1 ? port : `${port}=${now === UNKNOWN ? "?" : now}`,
        color: [dim, text, pink][now] ?? dim,
        size: style.port,
        tick: style.margin * 0.2,
      });
    }
  }

  #drawPatch(
    c: CanvasRenderingContext2D,
    run: ChipRun,
    frame: Frame,
    style: typeof LARGE,
    moment: Moment,
    id: GateId,
    isMarked: boolean,
  ): void {
    const { cell } = run.chip.layout.design.gates[id];
    const { patch, text } = this.#colors;
    drawPatch(c, cell, patchAt(frame, cell, cornerOf(run.chip.layout, moment, id)), {
      fill: patch,
      thread: text,
      every: Math.max(3.5, frame.scale * 160),
      thin: style.edge,
      // The gate that just moved gets a solid seam.
      seam: isMarked
        ? { color: text, alpha: 1, width: 2, dash: [] }
        : { color: text, alpha: 0.42, width: style.edge, dash: style.dash },
    });
  }

  /** A net without metal is a loose thread between its pins. It shows what still has to be joined. */
  #drawLooseThreads(
    c: CanvasRenderingContext2D,
    run: ChipRun,
    frame: Frame,
    style: typeof LARGE,
    moment: Moment,
  ): void {
    const { layout } = run.chip;
    const paths = { threads: new Path2D(), ends: new Path2D() };
    for (const { id, driver, sinks } of layout.design.nets) {
      const from = endPlace(layout, moment, driver);
      if (moment.path[id] !== -1 || from === undefined) continue;
      for (const sink of sinks) {
        const to = endPlace(layout, moment, sink);
        if (to === undefined) continue;
        const [start, end] = [from, to].map(({ x, y }) => [xIn(frame, x), yIn(frame, y)] as const);
        addLoose(paths, start, end, 2 * style.thread);
      }
    }
    c.strokeStyle = c.fillStyle = this.#colors.text;
    c.lineWidth = style.thread;
    c.globalAlpha = 0.32;
    c.stroke(paths.threads);
    c.globalAlpha = 0.75;
    c.fill(paths.ends);
    c.globalAlpha = 1;
  }

  /** Layer by layer from below, so that higher threads pass over lower ones. */
  #drawMetal(
    c: CanvasRenderingContext2D,
    frame: Frame,
    { moment: { value }, pieces, piece: marked, isPlain = false }: View,
  ): void {
    const { scale } = frame;
    const { background, text, pink, layers } = this.#colors;
    // Once the chip gets signals, a net at 0 is dark, and one at 1 has a bright core. A net that nobody
    // can read is a broken line in a color of its own.
    const looks = [
      { shows: (now: number) => now === 0, alpha: 0.4, isBroken: false },
      { shows: (now: number) => now === UNKNOWN, alpha: 1, isBroken: true },
      { shows: (now: number) => now === 1 || now === -1, alpha: 1, isBroken: false },
    ];
    LAYERS.forEach((layer, l) => {
      const width = wireWidth(layer, scale);
      for (const { shows, alpha, isBroken } of looks) {
        const color = isBroken ? pink : isPlain ? text : layers[layer];
        const own = pieces.filter(({ net }) => shows(value[net]));
        if (own.length === 0) continue;
        const lines: Line[] = [];
        const cores = new Path2D();
        for (const piece of own) {
          if (!("wire" in piece) || piece.wire.layer !== layer) continue;
          const { from, to } = piece.wire;
          const [x1, y1] = [xIn(frame, from.x), yIn(frame, from.y)];
          const [x2, y2] = [xIn(frame, to.x), yIn(frame, to.y)];
          lines.push([x1, y1, x2, y2]);
          if (value[piece.net] === 1 || piece === marked) {
            cores.moveTo(x1, y1);
            cores.lineTo(x2, y2);
          }
        }
        const dash = isBroken ? [0.6 * width, 2 * width] : [];
        strokeWires(c, lines, width, { edge: background, color, alpha, dash });
        c.strokeStyle = text;
        c.lineWidth = Math.max(1, 0.34 * width);
        c.stroke(cores);
        // The knots that hold this layer to the one below it. The lowest ones lead into the gates.
        const lower = l === 0 ? "li1" : LAYERS[l - 1];
        for (const piece of own) {
          if (!("via" in piece) || piece.via.lower !== lower) continue;
          const at = [xIn(frame, piece.via.at.x), yIn(frame, piece.via.at.y)] as const;
          const isBright = value[piece.net] === 1 || piece === marked || (l > 0 && !isPlain);
          const middle = isBright ? text : background;
          drawKnot(c, at, knotRadius(l, scale), [background, color, middle], alpha);
        }
      }
    });
  }

  /** A ring where a via is missing, and a smaller one around the via under the pointer. */
  #drawRings(c: CanvasRenderingContext2D, frame: Frame, { gap, pointed }: View): void {
    const { background, text, pink } = this.#colors;
    const reach = Math.max(9, frame.scale * 420);
    for (const [at, color, radius] of [
      [pointed, text, 0.8 * reach],
      [gap, pink, reach],
    ] as const) {
      if (at === undefined) continue;
      for (const [style, width] of [
        [background, 6],
        [color, 2.6],
      ] as const) {
        c.strokeStyle = style;
        c.lineWidth = width;
        c.beginPath();
        c.arc(xIn(frame, at.x), yIn(frame, at.y), radius, 0, 2 * Math.PI);
        c.stroke();
      }
    }
  }

  /** Every place that several nets want: a white diamond, which no other shape in the picture is. */
  #drawConflicts(
    c: CanvasRenderingContext2D,
    frame: Frame,
    conflicts: readonly { at: Point }[],
  ): void {
    const reach = Math.max(6, frame.scale * 520);
    const diamonds = new Path2D();
    for (const { at } of conflicts) {
      const [x, y] = [xIn(frame, at.x), yIn(frame, at.y)];
      diamonds.moveTo(x - reach, y);
      diamonds.lineTo(x, y - reach);
      diamonds.lineTo(x + reach, y);
      diamonds.lineTo(x, y + reach);
      diamonds.closePath();
    }
    c.strokeStyle = this.#colors.background;
    c.lineWidth = 5;
    c.stroke(diamonds);
    c.strokeStyle = "#ffffff";
    c.lineWidth = 2.2;
    c.stroke(diamonds);
  }

  /** The names come last. Where no free place exists, a tag in the color of the patch lies below. */
  #drawNames(
    c: CanvasRenderingContext2D,
    run: ChipRun,
    frame: Frame,
    style: typeof LARGE,
    moment: Moment,
  ): void {
    if (1000 * frame.scale < SMALLEST_NAMED) return; // the weave of the patch still tells its kind
    const { gates } = run.chip.layout.design;
    c.font = `500 ${style.name}px Jost`;
    c.textAlign = "left";
    const spots = this.#spotsFor(c, run, frame, style);
    for (const box of nameBoxes(run, frame, moment, spots, (cell) => nameSize(c, cell, style))) {
      c.fillStyle = this.#colors.patch;
      c.beginPath();
      c.roundRect(box.x - 2, box.y - 2, box.width + 4, box.height + 4, 2);
      c.fill();
      c.fillStyle = this.#colors.text;
      c.fillText(NAMES[gates[box.gate].cell], box.x, box.y + box.height);
    }
  }

  #spotsFor(
    c: CanvasRenderingContext2D,
    run: ChipRun,
    frame: Frame,
    style: typeof LARGE,
  ): readonly Spot[] {
    if (this.#spots?.run !== run || this.#spots.scale !== frame.scale) {
      const sizes: Record<string, Size> = {};
      for (const cell of Object.keys(NAMES)) {
        const { width, height } = nameSize(c, cell, style);
        sizes[cell] = { width: width / frame.scale, height: height / frame.scale };
      }
      this.#spots = { run, scale: frame.scale, spots: nameSpots(run, sizes) };
    }
    return this.#spots.spots;
  }
}

/** The size of a gate's name in layout pixels. Capital letters have no part below the line. */
function nameSize(c: CanvasRenderingContext2D, cell: string, style: typeof LARGE): Size {
  return { width: c.measureText(NAMES[cell]).width, height: 0.72 * style.name };
}

export interface NameBox extends Size {
  readonly gate: number;
  /** The upper left corner, in layout pixels. */
  readonly x: number;
  readonly y: number;
}

/** Where the name of every placed gate lies at some moment. */
export function nameBoxes(
  run: ChipRun,
  frame: Frame,
  { site, row }: Moment,
  spots: readonly Spot[],
  sizeOf: (cell: string) => Size,
): NameBox[] {
  const { design, floorplan } = run.chip.layout;
  return design.gates.flatMap(({ id, cell }) => {
    if (site[id] === -1) return [];
    const size = sizeOf(cell);
    const x = xIn(frame, site[id] * factory.site.width + spots[id].dx);
    const y = yIn(frame, floorplan.rows[row[id]].y + spots[id].dy) - size.height;
    return [{ gate: id, x, y, ...size }];
  });
}
