/**
 * Draws a chip whose gates can lie between two places, seen by a camera that can come closer. It is made for the
 * time before any wire exists, so loose threads show which gates belong together.
 */
import type { NetId, Nm, Point, Rect } from "@siliconloom/engine";
import { prepare } from "../player/canvas.ts";
import {
  addLoose,
  type ChipColors,
  drawGround,
  drawPatch,
  drawPort,
  type Frame,
  NAMES,
  type Patch,
  patchAt,
  xIn,
  yIn,
} from "./parts.ts";
import { endsOf, type Positions } from "./places.ts";
import type { ChipRun } from "./run.ts";
import { factory } from "./factory.ts";

/** The point of the chip in the middle of the picture, and layout pixels per nanometer. */
export interface Camera extends Point {
  readonly scale: number;
}

/** Empty room between the edge of the picture and what the camera looks at, in layout pixels. */
export interface Room {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** A frame around a part of the chip, usually around the ends of a net. */
export interface Box {
  readonly rect: Rect;
  readonly color: string;
  readonly alpha?: number;
  readonly isDashed?: boolean;
  /** A single box gets a weak fill. Several on top of each other would hide the chip. */
  readonly isFilled?: boolean;
  /** How much of the half that counts has a thick line, from 0 to 1. */
  readonly half?: number;
  readonly label?: string;
}

/** What the picture shows. All lists count from the first gate or net on. */
export interface Scene {
  readonly positions: Positions;
  /** How clearly a gate shows, how far it is lifted off the chip, and how strongly it is marked. From 0 to 1. */
  readonly look?: (gate: number) => { alpha?: number; lift?: number; mark?: number };
  /** How clearly the threads of a net show, and whether they are marked. */
  readonly threads?: (net: NetId) => { alpha: number; isMarked?: boolean };
  readonly boxes?: readonly Box[];
}

/** Where on the way from one camera to another. The scale grows by the same factor in the same time. */
export const cameraBetween = (from: Camera, to: Camera, share: number): Camera => ({
  x: from.x + (to.x - from.x) * share,
  y: from.y + (to.y - from.y) * share,
  scale: from.scale * (to.scale / from.scale) ** share,
});

/** The camera that shows a part of the chip as large as possible, with some room around it. */
export function cameraFor(
  { x1, y1, x2, y2 }: Rect,
  { width, height }: { width: number; height: number },
  { top, right, bottom, left }: Room,
): Camera {
  const scale = Math.min((width - left - right) / (x2 - x1), (height - top - bottom) / (y2 - y1));
  return {
    scale,
    x: (x1 + x2) / 2 + (right - left) / 2 / scale,
    y: (y1 + y2) / 2 + (top - bottom) / 2 / scale,
  };
}

/** A label stays inside the picture, and at least this far from its edge. */
const EDGE = 10;

export class MovingChip {
  readonly #canvas: HTMLCanvasElement;
  readonly #colors: ChipColors;
  camera: Camera = { x: 0, y: 0, scale: 0.03 };

  constructor(canvas: HTMLCanvasElement, colors: ChipColors) {
    this.#canvas = canvas;
    this.#colors = colors;
  }

  get size(): { width: number; height: number } {
    return { width: this.#canvas.clientWidth, height: this.#canvas.clientHeight };
  }

  get frame(): Frame {
    const { width, height } = this.size;
    const { x, y, scale } = this.camera;
    return { scale, left: width / 2 - x * scale, bottom: height / 2 + y * scale };
  }

  /** The gate at a place in the picture, if there is one. */
  gateAt(run: ChipRun, positions: Positions, x: number, y: number): number | undefined {
    const { gates } = run.chip.layout.design;
    const found = positions.findIndex((position, id) => {
      if (position === undefined) return false;
      const { left, top, width, height } = patchAt(this.frame, gates[id].cell, position);
      return x >= left && x <= left + width && y >= top && y <= top + height;
    });
    return found === -1 ? undefined : found;
  }

  draw(run: ChipRun, scene: Scene): void {
    const { context } = prepare(this.#canvas);
    this.#draw(context, run, scene);
  }

  /** Two scenes side by side: left of a line at `x` the first one, and right of it the second one. */
  drawSplit(run: ChipRun, scenes: readonly [Scene, Scene], x: number): void {
    const { context: c, width, height } = prepare(this.#canvas);
    scenes.forEach((scene, i) => {
      c.save();
      c.beginPath();
      c.rect(i === 0 ? 0 : x, 0, i === 0 ? x : width - x, height);
      c.clip();
      this.#draw(c, run, scene);
      c.restore();
    });
  }

  #draw(c: CanvasRenderingContext2D, run: ChipRun, scene: Scene): void {
    const { frame } = this;
    const { floorplan, design } = run.chip.layout;
    const { dim, quiet } = this.#colors;
    c.lineCap = c.lineJoin = "round";
    drawGround(c, this.#colors, frame, floorplan);
    const isSmall = this.size.width < 560;
    for (const { port, at } of floorplan.ports) {
      const look = { text: port, color: dim, size: isSmall ? 11 : 13, tick: isSmall ? 5 : 7 };
      drawPort(c, quiet, frame, floorplan, at, look);
    }
    const looks = design.gates.map(({ id }) => {
      const { alpha = 1, lift = 0, mark = 0 } = scene.look?.(id) ?? {};
      return { id, alpha, lift, mark };
    });
    const resting = looks.filter(({ lift }) => lift === 0);
    for (const look of resting) this.#drawGate(c, run, scene, look);
    for (const box of scene.boxes ?? []) this.#fillBox(c, box);
    this.#drawThreads(c, run, scene);
    // Threads never cover a name.
    for (const look of resting) this.#drawName(c, run, scene, look);
    for (const look of looks) {
      if (look.lift === 0) continue;
      this.#drawGate(c, run, scene, look);
      this.#drawName(c, run, scene, look);
    }
    for (const box of scene.boxes ?? []) this.#drawBox(c, box);
  }

  /** The patch of a gate. A lifted one is a little larger and has a shadow. */
  #patchOf(run: ChipRun, { positions }: Scene, id: number, lift: number): Patch | undefined {
    const position = positions[id];
    if (position === undefined) return undefined;
    const { left, top, width, height } = patchAt(
      this.frame,
      run.chip.layout.design.gates[id].cell,
      position,
    );
    const [wider, higher] = [0.035 * lift * width, 0.035 * lift * height];
    return {
      left: left - wider,
      top: top - higher - 9 * lift,
      width: width + 2 * wider,
      height: height + 2 * higher,
    };
  }

  #drawGate(
    c: CanvasRenderingContext2D,
    run: ChipRun,
    scene: Scene,
    { id, alpha, lift, mark }: Look,
  ): void {
    const patch = this.#patchOf(run, scene, id, lift);
    if (patch === undefined || alpha === 0) return;
    const { scale } = this.frame;
    const { text, gold, patch: fill } = this.#colors;
    c.save();
    c.globalAlpha = alpha;
    if (lift > 0) {
      const density = this.#canvas.width / this.size.width; // shadows ignore the scale of a canvas
      c.shadowColor = "rgb(0 0 0 / 70%)";
      c.shadowBlur = 20 * lift * density;
      c.shadowOffsetY = 11 * lift * density;
    }
    drawPatch(c, run.chip.layout.design.gates[id].cell, patch, {
      fill,
      thread: text,
      every: Math.max(3.5, scale * 160),
      thin: Math.max(0.8, scale * 30),
      seam:
        mark > 0
          ? { color: gold, alpha: 0.42 + 0.58 * mark, width: 1.1 + 1.3 * mark, dash: [] }
          : { color: text, alpha: 0.42, width: Math.max(0.8, scale * 30), dash: this.#dash() },
    });
    c.restore();
  }

  #dash(): number[] {
    const { scale } = this.frame;
    return [Math.max(3, scale * 150), Math.max(2.5, scale * 105)];
  }

  #drawName(
    c: CanvasRenderingContext2D,
    run: ChipRun,
    scene: Scene,
    { id, alpha, lift }: Look,
  ): void {
    const patch = this.#patchOf(run, scene, id, lift);
    if (patch === undefined || patch.height < 22) return; // the weave still tells the kind
    const name = NAMES[run.chip.layout.design.gates[id].cell];
    const size = Math.max(9.5, Math.min(22, 0.27 * patch.height));
    const [x, y] = [patch.left + 0.42 * size + 3, patch.top + 1.05 * size + 3];
    c.save();
    c.globalAlpha = alpha;
    c.font = `500 ${size}px Jost`;
    c.textAlign = "left";
    c.fillStyle = this.#colors.patch;
    c.beginPath();
    c.roundRect(x - 2, y - 0.74 * size - 2, c.measureText(name).width + 4, 0.74 * size + 4, 2);
    c.fill();
    c.fillStyle = this.#colors.text;
    c.fillText(name, x, y);
    c.restore();
  }

  #drawThreads(c: CanvasRenderingContext2D, run: ChipRun, { positions, threads }: Scene): void {
    const { frame } = this;
    const { text, gold } = this.#colors;
    const thin = Math.max(0.9, Math.min(2.6, frame.scale * 42));
    const { layout } = run.chip;
    for (const { id, driver } of layout.design.nets) {
      const { alpha, isMarked = false } = threads?.(id) ?? { alpha: 1 };
      // A thread starts at the end that drives the net. Before that gate is there, it has no thread.
      if (alpha === 0 || ("gate" in driver && positions[driver.gate] === undefined)) continue;
      const [from, ...to] = endsOf(layout, positions, id).map(
        ({ x, y }) => [xIn(frame, x), yIn(frame, y)] as const,
      );
      const width = isMarked ? 1.9 * thin : thin;
      const paths = { threads: new Path2D(), ends: new Path2D() };
      for (const end of to) addLoose(paths, from, end, 2 * width);
      c.strokeStyle = c.fillStyle = isMarked ? gold : text;
      c.lineWidth = width;
      c.globalAlpha = (isMarked ? 0.95 : 0.36) * alpha;
      c.stroke(paths.threads);
      c.globalAlpha = (isMarked ? 1 : 0.75) * alpha;
      c.fill(paths.ends);
    }
    c.globalAlpha = 1;
  }

  /** The place of a box in the picture: its upper left corner and its size. */
  #placeOf({ x1, y1, x2, y2 }: Rect): [x: number, y: number, width: number, height: number] {
    const { frame } = this;
    return [xIn(frame, x1), yIn(frame, y2), frame.scale * (x2 - x1), frame.scale * (y2 - y1)];
  }

  #fillBox(c: CanvasRenderingContext2D, { rect, color, alpha = 1, isFilled = false }: Box): void {
    if (!isFilled) return;
    c.globalAlpha = 0.08 * alpha;
    c.fillStyle = color;
    c.fillRect(...this.#placeOf(rect));
    c.globalAlpha = 1;
  }

  #drawBox(c: CanvasRenderingContext2D, box: Box): void {
    const { rect, color, alpha = 1, isDashed = false, half = 0, label } = box;
    const [x, y, width, height] = this.#placeOf(rect);
    c.globalAlpha = alpha;
    c.strokeStyle = color;
    c.lineWidth = 1.6;
    c.setLineDash(isDashed ? [6, 6] : []);
    c.strokeRect(x, y, width, height);
    c.setLineDash([]);
    if (half > 0) {
      // One height and one width: up the left side, then along the top.
      const long = half * (width + height);
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(x, y + height);
      c.lineTo(x, y + height - Math.min(long, height));
      if (long > height) c.lineTo(x + long - height, y);
      c.stroke();
    }
    if (label !== undefined) this.#drawLabel(c, label, color, [x, y, width, height]);
    c.globalAlpha = 1;
  }

  /** Above the box, or below it if there is no room, and always inside the picture. */
  #drawLabel(
    c: CanvasRenderingContext2D,
    text: string,
    color: string,
    [x, y, width, height]: readonly [number, number, number, number],
  ): void {
    const picture = this.size;
    const [size, padding] = [19, 9];
    c.font = `500 ${size}px Jost`;
    c.textAlign = "left";
    const [wide, high] = [c.measureText(text).width + 2 * padding, size + padding];
    const clamp = (value: number, most: number) => Math.max(EDGE, Math.min(most - EDGE, value));
    const left = clamp(x + width / 2 - wide / 2, picture.width - wide);
    const above = y - high - 8;
    const top = clamp(above < EDGE ? y + height + 10 : above, picture.height - high);
    const alpha = c.globalAlpha;
    c.fillStyle = this.#colors.background;
    c.globalAlpha = 0.88 * alpha;
    c.beginPath();
    c.roundRect(left, top, wide, high, 7);
    c.fill();
    c.globalAlpha = alpha;
    c.fillStyle = color;
    c.fillText(text, left + padding, top + high / 2 + 0.36 * size);
  }
}

interface Look {
  readonly id: number;
  readonly alpha: number;
  readonly lift: number;
  readonly mark: number;
}

/** The whole chip. Its border and the names of its ports need room around it. */
export const wholeChip = (run: ChipRun): Rect => run.chip.layout.floorplan.core;

/** The part of the chip around some boxes, at least `least` wide and high. */
export function closeUp(boxes: readonly Rect[], around: Nm, least: Nm): Rect {
  const [x1, y1] = [Math.min(...boxes.map((b) => b.x1)), Math.min(...boxes.map((b) => b.y1))];
  const [x2, y2] = [Math.max(...boxes.map((b) => b.x2)), Math.max(...boxes.map((b) => b.y2))];
  const [wide, high] = [x2 - x1, y2 - y1].map((long) => Math.max(long + 2 * around, least));
  const [x, y] = [(x1 + x2) / 2, (y1 + y2) / 2];
  return { x1: x - wide / 2, y1: y - high / 2, x2: x + wide / 2, y2: y + high / 2 };
}

/** The place that a gate covers. */
export const areaOf = (cell: string, { x, y }: Point): Rect => ({
  x1: x,
  y1: y,
  x2: x + factory.cells[cell].width,
  y2: y + factory.site.height,
});
