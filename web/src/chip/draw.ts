/**
 * Draws a chip as woven threads. Gates are stitched patches, wires are threads that pass over and under
 * each other as on the real chip, and vias are knots. Positions, lengths and the widths of wires are to
 * scale. Nothing moves here unless it moved in the recording.
 */
import {
  type GateId,
  type MetalLayer,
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
import { cornerOf, endPlace } from "./places.ts";
import { type ChipRun, LAYERS } from "./run.ts";

export interface ChipColors {
  background: string;
  /** The empty chip, the strips for the power rails, and the patches of the gates. */
  ground: string;
  rail: string;
  patch: string;
  text: string;
  dim: string;
  quiet: string;
  /** For what went wrong. No layer has this color. */
  pink: string;
  layers: Readonly<Record<MetalLayer, string>>;
}

/** Turns places on the chip into places in the picture. On the chip, y grows upward. */
export interface Frame {
  /** Layout pixels per nanometer. */
  readonly scale: number;
  readonly left: number;
  /** Where the lower edge of the chip lies. */
  readonly bottom: number;
}

export const xIn = ({ scale, left }: Frame, x: Nm) => left + scale * x;
export const yIn = ({ scale, bottom }: Frame, y: Nm) => bottom - scale * y;

const NAMES: Record<string, string> = { and2_1: "AND", or2_1: "OR", xor2_1: "XOR" };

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

    this.#drawGround(c, run, frame);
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

  #drawGround(c: CanvasRenderingContext2D, run: ChipRun, frame: Frame): void {
    const { core, rows } = run.chip.layout.floorplan;
    const { scale } = frame;
    const border = 6;
    c.fillStyle = this.#colors.ground;
    c.fillRect(
      xIn(frame, 0) - border,
      yIn(frame, core.y2) - border,
      scale * core.x2 + 2 * border,
      scale * core.y2 + 2 * border,
    );
    c.fillStyle = this.#colors.rail;
    for (const { y } of [...rows, { y: core.y2 }]) {
      const half = factory.rails[0].y2; // a rail lies half in the row below and half in the one above
      c.fillRect(xIn(frame, 0), yIn(frame, y + half), scale * core.x2, scale * 2 * half);
    }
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
    c.textAlign = "center";
    c.font = `400 ${style.port}px Jost`;
    c.strokeStyle = this.#colors.quiet;
    c.lineWidth = 1.5;
    const nets = new Map(design.ports.map(({ name, net }) => [name, net]));
    for (const { port, at } of floorplan.ports) {
      const isTop = at.y > floorplan.core.y2 / 2;
      const x = xIn(frame, at.x);
      const [edge, up] = isTop ? [yIn(frame, floorplan.core.y2) - 6, -1] : [yIn(frame, 0) + 6, 1];
      const tick = style.margin * 0.2;
      c.beginPath();
      c.moveTo(x, edge);
      c.lineTo(x, edge + up * tick);
      c.stroke();
      const now = ports?.[port] ?? value[nets.get(port)!];
      c.fillStyle =
        [this.#colors.dim, this.#colors.text, this.#colors.pink][now] ?? this.#colors.dim;
      const text = now === -1 ? port : `${port}=${now === UNKNOWN ? "?" : now}`;
      c.fillText(text, x, edge + up * (tick + 5) + (isTop ? 0 : style.port * 0.72));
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
    const { x, y } = cornerOf(run.chip.layout, moment, id);
    const half = factory.rails[0].y2;
    const gap = 1.5;
    const left = xIn(frame, x) + gap;
    const top = yIn(frame, y + factory.site.height - half) + gap;
    const width = frame.scale * factory.cells[cell].width - 2 * gap;
    const height = frame.scale * (factory.site.height - 2 * half) - 2 * gap;
    c.save();
    c.beginPath();
    c.roundRect(left, top, width, height, 5);
    c.fillStyle = this.#colors.patch;
    c.fill();
    c.clip();
    // Each kind of gate has its own weave, so that it can be told apart without reading its name.
    c.beginPath();
    const every = Math.max(3.5, frame.scale * 160);
    if (cell === "and2_1") {
      for (let at = every / 2; at < height; at += every) {
        c.moveTo(left, top + at);
        c.lineTo(left + width, top + at);
      }
    } else if (cell === "or2_1") {
      for (let at = every / 2; at < width; at += every) {
        c.moveTo(left + at, top);
        c.lineTo(left + at, top + height);
      }
    } else {
      for (let at = -height; at < width; at += every * 1.1) {
        c.moveTo(left + at, top + height);
        c.lineTo(left + at + height, top);
      }
    }
    c.strokeStyle = this.#colors.text;
    c.globalAlpha = 0.075;
    c.lineWidth = style.edge;
    c.stroke();
    c.restore();
    // The seam. The gate that just moved gets a solid one.
    c.strokeStyle = this.#colors.text;
    c.globalAlpha = isMarked ? 1 : 0.42;
    c.lineWidth = isMarked ? 2 : style.edge;
    c.setLineDash(isMarked ? [] : style.dash);
    c.beginPath();
    c.roundRect(left + 2, top + 2, width - 4, height - 4, 4);
    c.stroke();
    c.setLineDash([]);
    c.globalAlpha = 1;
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
    const [threads, ends] = [new Path2D(), new Path2D()];
    for (const { id, driver, sinks } of layout.design.nets) {
      const from = endPlace(layout, moment, driver);
      if (moment.path[id] !== -1 || from === undefined) continue;
      for (const sink of sinks) {
        const to = endPlace(layout, moment, sink);
        if (to === undefined) continue;
        const [x1, y1, x2, y2] = [
          xIn(frame, from.x),
          yIn(frame, from.y),
          xIn(frame, to.x),
          yIn(frame, to.y),
        ];
        const sag = Math.min(26, 0.09 * Math.hypot(x2 - x1, y2 - y1));
        threads.moveTo(x1, y1);
        threads.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2 + sag, x2, y2);
        for (const [x, y] of [
          [x1, y1],
          [x2, y2],
        ]) {
          ends.moveTo(x + 2 * style.thread, y);
          ends.arc(x, y, 2 * style.thread, 0, 2 * Math.PI);
        }
      }
    }
    c.strokeStyle = c.fillStyle = this.#colors.text;
    c.lineWidth = style.thread;
    c.globalAlpha = 0.32;
    c.stroke(threads);
    c.globalAlpha = 0.75;
    c.fill(ends);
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
      const width = Math.max(1.4, scale * factory.layers[layer].width);
      for (const { shows, alpha, isBroken } of looks) {
        const color = isBroken ? pink : isPlain ? text : layers[layer];
        const own = pieces.filter(({ net }) => shows(value[net]));
        if (own.length === 0) continue;
        const [threads, twists, cores] = [new Path2D(), new Path2D(), new Path2D()];
        for (const piece of own) {
          if (!("wire" in piece) || piece.wire.layer !== layer) continue;
          const { from, to } = piece.wire;
          const [x1, y1] = [xIn(frame, from.x), yIn(frame, from.y)];
          const [x2, y2] = [xIn(frame, to.x), yIn(frame, to.y)];
          threads.moveTo(x1, y1);
          threads.lineTo(x2, y2);
          if (value[piece.net] === 1 || piece === marked) {
            cores.moveTo(x1, y1);
            cores.lineTo(x2, y2);
          }
          if (width > 2.6) addTwists(twists, x1, y1, x2, y2, width);
        }
        // A dark edge keeps a thread apart from the ones below it.
        c.strokeStyle = background;
        c.lineWidth = width + Math.max(1.2, 0.7 * width);
        c.stroke(threads);
        c.globalAlpha = alpha;
        c.strokeStyle = color;
        c.lineWidth = width;
        if (isBroken) c.setLineDash([0.6 * width, 2 * width]);
        c.stroke(threads);
        c.setLineDash([]);
        c.globalAlpha = 0.34;
        c.lineCap = "butt";
        c.strokeStyle = background;
        c.lineWidth = Math.max(1, 0.2 * width);
        c.stroke(twists);
        c.lineCap = "round";
        c.globalAlpha = 1;
        c.strokeStyle = text;
        c.lineWidth = Math.max(1, 0.34 * width);
        c.stroke(cores);
        // The knots that hold this layer to the one below it. The lowest ones lead into the gates.
        const lower = l === 0 ? "li1" : LAYERS[l - 1];
        const radius = Math.max(1.5, scale * (l === 0 ? 120 : 160));
        for (const piece of own) {
          if (!("via" in piece) || piece.via.lower !== lower) continue;
          const [x, y] = [xIn(frame, piece.via.at.x), yIn(frame, piece.via.at.y)];
          const isBright = value[piece.net] === 1 || piece === marked || (l > 0 && !isPlain);
          drawKnot(c, x, y, radius, [background, color, isBright ? text : background], alpha);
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

/** Short slanted lines across a thread, so that it looks twisted. */
function addTwists(
  path: Path2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
): void {
  const length = Math.hypot(x2 - x1, y2 - y1);
  const [ux, uy] = [(x2 - x1) / length, (y2 - y1) / length];
  const half = 0.46 * width;
  for (let at = 0; at <= length; at += Math.max(5, 0.95 * width)) {
    const [x, y] = [x1 + ux * at, y1 + uy * at];
    const [along, across] = [0.8 * half, half];
    path.moveTo(x - ux * along - uy * across, y - uy * along + ux * across);
    path.lineTo(x + ux * along + uy * across, y + uy * along - ux * across);
  }
}

/** Three disks on top of each other, from the edge to the middle. */
function drawKnot(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  [edge, body, middle]: readonly [string, string, string],
  alpha: number,
): void {
  for (const [r, color, strength] of [
    [radius + 1.4, edge, 1],
    [radius, body, alpha],
    [0.42 * radius, middle, 1],
  ] as const) {
    c.globalAlpha = strength;
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    c.fill();
  }
  c.globalAlpha = 1;
}
