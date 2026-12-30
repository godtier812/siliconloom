/**
 * The parts that every drawn picture of a chip is made of: the empty chip, stitched patches, loose threads,
 * twisted wires and knots. Whoever draws them says where. All measures are in layout pixels.
 */
import type { Floorplan, MetalLayer, Nm, Point, Size } from "@siliconloom/engine";
import { factory } from "./factory.ts";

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
  /** For what the page points at. No layer has this color either. */
  gold: string;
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

/** What the kinds of gates are called in a picture. */
export const NAMES: Readonly<Record<string, string>> = {
  and2_1: "AND",
  or2_1: "OR",
  xor2_1: "XOR",
};

type Pen = CanvasRenderingContext2D;
export type Place = readonly [x: number, y: number];
export type Line = readonly [x1: number, y1: number, x2: number, y2: number];

/** The empty chip with the strips for its power rails, and a small border around it. */
export function drawGround(
  c: Pen,
  colors: Pick<ChipColors, "ground" | "rail">,
  frame: Frame,
  { core, rows }: Floorplan,
): void {
  const { scale } = frame;
  const border = 6;
  c.fillStyle = colors.ground;
  c.fillRect(
    xIn(frame, 0) - border,
    yIn(frame, core.y2) - border,
    scale * core.x2 + 2 * border,
    scale * core.y2 + 2 * border,
  );
  c.fillStyle = colors.rail;
  for (const { y } of [...rows, { y: core.y2 }]) {
    const half = factory.rails[0].y2; // a rail lies half in the row below and half in the one above
    c.fillRect(xIn(frame, 0), yIn(frame, y + half), scale * core.x2, scale * 2 * half);
  }
}

/** A port: a short line at the edge of the chip, with a text next to it. */
export function drawPort(
  c: Pen,
  line: string,
  frame: Frame,
  { core }: Floorplan,
  at: Point,
  { text, color, size, tick }: { text: string; color: string; size: number; tick: number },
): void {
  const isTop = at.y > core.y2 / 2;
  const x = xIn(frame, at.x);
  const [edge, up] = isTop ? [yIn(frame, core.y2) - 6, -1] : [yIn(frame, 0) + 6, 1];
  c.strokeStyle = line;
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(x, edge);
  c.lineTo(x, edge + up * tick);
  c.stroke();
  c.textAlign = "center";
  c.font = `400 ${size}px Jost`;
  c.fillStyle = color;
  c.fillText(text, x, edge + up * (tick + 5) + (isTop ? 0 : size * 0.72));
}

export interface Patch extends Size {
  readonly left: number;
  readonly top: number;
}

/** The place of a gate's patch, whose lower left corner lies at a point of the chip. */
export function patchAt(frame: Frame, cell: string, { x, y }: Point): Patch {
  const half = factory.rails[0].y2;
  const gap = 1.5;
  return {
    left: xIn(frame, x) + gap,
    top: yIn(frame, y + factory.site.height - half) + gap,
    width: frame.scale * factory.cells[cell].width - 2 * gap,
    height: frame.scale * (factory.site.height - 2 * half) - 2 * gap,
  };
}

export interface PatchLook {
  readonly fill: string;
  readonly thread: string;
  /** The distance between two threads of the weave, and how thick they are. */
  readonly every: number;
  readonly thin: number;
  readonly seam: { color: string; alpha: number; width: number; dash: readonly number[] };
}

/** A gate: a patch with a seam. Each kind has its own weave, so that it can be told apart without its name. */
export function drawPatch(
  c: Pen,
  cell: string,
  { left, top, width, height }: Patch,
  { fill, thread, every, thin, seam }: PatchLook,
): void {
  c.save();
  c.beginPath();
  c.roundRect(left, top, width, height, 5);
  c.fillStyle = fill;
  c.fill();
  c.shadowColor = "transparent"; // only the patch itself may have a shadow
  c.clip();
  c.beginPath();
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
  const strength = c.globalAlpha;
  c.strokeStyle = thread;
  c.globalAlpha = 0.075 * strength;
  c.lineWidth = thin;
  c.stroke();
  c.restore();
  c.save();
  c.shadowColor = "transparent";
  c.strokeStyle = seam.color;
  c.globalAlpha = seam.alpha * strength;
  c.lineWidth = seam.width;
  c.setLineDash([...seam.dash]);
  c.beginPath();
  c.roundRect(left + 2, top + 2, width - 4, height - 4, 4);
  c.stroke();
  c.restore();
}

/** Adds a loose thread that sags a little, and a dot at each of its ends. */
export function addLoose(
  { threads, ends }: { threads: Path2D; ends: Path2D },
  [x1, y1]: Place,
  [x2, y2]: Place,
  dot: number,
): void {
  const sag = Math.min(26, 0.09 * Math.hypot(x2 - x1, y2 - y1));
  threads.moveTo(x1, y1);
  threads.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2 + sag, x2, y2);
  for (const [x, y] of [
    [x1, y1],
    [x2, y2],
  ]) {
    ends.moveTo(x + dot, y);
    ends.arc(x, y, dot, 0, 2 * Math.PI);
  }
}

/** How thick a wire of this layer is drawn. It is to scale, but never so thin that it would vanish. */
export const wireWidth = (layer: MetalLayer, scale: number) =>
  Math.max(1.4, scale * factory.layers[layer].width);
/** The size of the knots that hold a layer to the one below it: 0 for met1 and the gates, and so on. */
export const knotRadius = (level: number, scale: number) =>
  Math.max(1.5, scale * (level === 0 ? 120 : 160));

/** Wires as twisted threads. A dark edge keeps them apart from the ones below. */
export function strokeWires(
  c: Pen,
  lines: readonly Line[],
  width: number,
  { edge, color, alpha = 1, dash = [] }: WireLook,
): void {
  const [threads, twists] = [new Path2D(), new Path2D()];
  for (const line of lines) {
    threads.moveTo(line[0], line[1]);
    threads.lineTo(line[2], line[3]);
    if (width > 2.6) addTwists(twists, line, width);
  }
  c.strokeStyle = edge;
  c.lineWidth = width + Math.max(1.2, 0.7 * width);
  c.stroke(threads);
  c.globalAlpha = alpha;
  c.strokeStyle = color;
  c.lineWidth = width;
  c.setLineDash([...dash]);
  c.stroke(threads);
  c.setLineDash([]);
  c.globalAlpha = 0.34;
  c.lineCap = "butt";
  c.strokeStyle = edge;
  c.lineWidth = Math.max(1, 0.2 * width);
  c.stroke(twists);
  c.lineCap = "round";
  c.globalAlpha = 1;
}
export interface WireLook {
  /** The color of the background, which also draws the twists. */
  readonly edge: string;
  readonly color: string;
  readonly alpha?: number;
  readonly dash?: readonly number[];
}

/** Short slanted lines across a thread, so that it looks twisted. */
function addTwists(path: Path2D, [x1, y1, x2, y2]: Line, width: number): void {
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

/** A via: three disks on top of each other, from the edge to the middle. */
export function drawKnot(
  c: Pen,
  [x, y]: Place,
  radius: number,
  [edge, body, middle]: readonly [string, string, string],
  alpha = 1,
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
