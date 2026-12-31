/** Draws a finished chip for the page about the project: as woven threads from above, and from the side. */
import type { ChipResult, Size } from "@siliconloom/engine";
import { factory } from "../chip/factory.ts";
import {
  type ChipColors,
  drawGround,
  drawKnot,
  drawPatch,
  knotRadius,
  type Line,
  patchAt,
  strokeWires,
  wireWidth,
  xIn,
  yIn,
} from "../chip/parts.ts";
import { LAYERS } from "../chip/run.ts";
import { prepare } from "../player/canvas.ts";
import { FLOORS, type Look, viewOf } from "./tilt.ts";
import { cameraAt, grownAt, showsGates } from "./weave.ts";

type Pen = CanvasRenderingContext2D;

export class WovenChip {
  readonly #canvas: HTMLCanvasElement;
  readonly #chip: ChipResult;
  readonly #colors: ChipColors;
  /** The wires and the vias of each layer, from the lower edge of the chip to the upper one. */
  readonly #layers;

  constructor(canvas: HTMLCanvasElement, chip: ChipResult, colors: ChipColors) {
    this.#canvas = canvas;
    this.#chip = chip;
    this.#colors = colors;
    const { routes } = chip.layout;
    const [wires, vias] = [routes.flatMap((r) => r.wires), routes.flatMap((r) => r.vias)];
    this.#layers = LAYERS.map((layer, l) => {
      const lower = l === 0 ? "li1" : LAYERS[l - 1];
      return {
        layer,
        wires: wires
          .filter((wire) => wire.layer === layer)
          .sort((a, b) => a.from.y - b.from.y || a.from.x - b.from.x),
        vias: vias.filter((via) => via.lower === lower).sort((a, b) => a.at.y - b.at.y),
      };
    });
  }

  /** The threads from above, at some time of the weaving, from 0 to 1. */
  drawWoven(time: number): void {
    const { context: c, width, height } = prepare(this.#canvas);
    c.lineCap = c.lineJoin = "round";
    const { core } = this.#chip.layout.floorplan;
    const frame = cameraAt(time, core, { width, height });
    const { background, text } = this.#colors;
    this.#drawGates(c, frame, showsGates(time));
    this.#layers.forEach(({ layer, wires, vias }, l) => {
      const color = this.#colors.layers[layer];
      const lines = wires.flatMap(({ from, to }, i): Line[] => {
        const grown = grownAt(time, l, i, wires.length);
        if (grown === 0) return [];
        const [x1, y1, x2, y2] = [from.x, from.y, to.x, to.y];
        const end = [x1 + (x2 - x1) * grown, y1 + (y2 - y1) * grown];
        return [[xIn(frame, x1), yIn(frame, y1), xIn(frame, end[0]), yIn(frame, end[1])]];
      });
      if (lines.length === 0) return;
      strokeWires(c, lines, wireWidth(layer, frame.scale), { edge: background, color });
      vias.forEach(({ at }, i) => {
        // A knot comes once the threads around it are there.
        const grown = Math.max(
          0,
          1.4 * grownAt(time, l, i + 0.6 * vias.length, 1.6 * vias.length) - 0.4,
        );
        if (grown === 0) return;
        const place = [xIn(frame, at.x), yIn(frame, at.y)] as const;
        const middle = l === 0 ? background : text;
        drawKnot(c, place, grown * knotRadius(l, frame.scale), [background, color, middle]);
      });
    });
  }

  #drawGates(c: Pen, frame: ReturnType<typeof cameraAt>, strength: number): void {
    if (strength === 0) return;
    const { gates, floorplan } = this.#chip.layout;
    const { patch, text } = this.#colors;
    c.globalAlpha = strength;
    drawGround(c, this.#colors, frame, floorplan);
    for (const { cell, x, y } of gates) {
      drawPatch(c, cell, patchAt(frame, cell, { x, y }), {
        fill: patch,
        thread: text,
        every: Math.max(3.5, frame.scale * 160),
        thin: 1,
        seam: { color: text, alpha: 0.42, width: 1.1, dash: [5, 3.5] },
      });
    }
    c.globalAlpha = 1;
  }

  /** The chip from some side, floor by floor from below. */
  drawTilted(look: Look): void {
    const { context: c, width, height } = prepare(this.#canvas);
    c.lineCap = c.lineJoin = "round";
    this.#drawTilted(c, { width, height }, look);
  }

  #drawTilted(c: Pen, size: Size, look: Look): void {
    const { gates, floorplan } = this.#chip.layout;
    const { x2, y2 } = floorplan.core;
    const { at, scale } = viewOf(floorplan.core, size, look);
    const { background, ground, patch, text } = this.#colors;
    const plate = (x1: number, y1: number, x2: number, y2: number, floor: number, fill: string) => {
      c.beginPath();
      c.moveTo(...at(x1, y1, floor));
      c.lineTo(...at(x2, y1, floor));
      c.lineTo(...at(x2, y2, floor));
      c.lineTo(...at(x1, y2, floor));
      c.closePath();
      c.fillStyle = fill;
      c.fill();
    };
    plate(-300, -300, x2 + 300, y2 + 300, 0, ground);
    const rail = factory.rails[0].y2;
    for (const { cell, x, y } of gates) {
      const [right, top] = [x + factory.cells[cell].width, y + factory.site.height];
      plate(x + 90, y + rail + 90, right - 90, top - rail - 90, 0, patch);
      c.strokeStyle = text;
      c.globalAlpha = 0.34;
      c.lineWidth = 1.1;
      c.stroke();
      c.globalAlpha = 1;
    }
    this.#layers.forEach(({ layer, wires, vias }, l) => {
      // First the posts that lead up to this floor, then the wires on it.
      const [below, floor] = [FLOORS[l], FLOORS[l + 1]];
      c.strokeStyle = "#8d8879";
      c.lineWidth = Math.max(1.5, 95 * scale);
      c.beginPath();
      for (const { at: via } of vias) {
        c.moveTo(...at(via.x, via.y, below));
        c.lineTo(...at(via.x, via.y, floor));
      }
      c.stroke();
      c.beginPath();
      for (const { from, to } of wires) {
        c.moveTo(...at(from.x, from.y, floor));
        c.lineTo(...at(to.x, to.y, floor));
      }
      const wide = Math.max(2, 1.5 * scale * factory.layers[layer].width);
      c.strokeStyle = background;
      c.lineWidth = wide + 3.2;
      c.stroke();
      c.strokeStyle = this.#colors.layers[layer];
      c.lineWidth = wide;
      c.stroke();
    });
  }

  /** The step from one way of drawing to the other: the woven picture fades, and the same chip lies below it. */
  drawBetween(share: number): void {
    const { context: c, width, height } = prepare(this.#canvas);
    c.lineCap = c.lineJoin = "round";
    this.drawWoven(1);
    const still = document.createElement("canvas");
    [still.width, still.height] = [this.#canvas.width, this.#canvas.height];
    still.getContext("2d")!.drawImage(this.#canvas, 0, 0);
    prepare(this.#canvas);
    this.#drawTilted(c, { width, height }, { lean: 0, turn: 0 });
    c.globalAlpha = 1 - share;
    c.drawImage(still, 0, 0, width, height);
    c.globalAlpha = 1;
  }
}
