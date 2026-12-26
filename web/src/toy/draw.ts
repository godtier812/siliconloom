/** Draws the replay. Nothing moves here unless it moved in the recording. */
import { TOY_DOTS, TOY_RADIUS, TOY_STEPS } from "@siliconloom/engine";
import type { Replay } from "./replay.ts";

/** The number of the group "Close". */
const CLOSE = 2;

export interface Colors {
  background: string;
  text: string;
  quiet: string;
  /** One color per group, from far to near. */
  groups: readonly string[];
  pink: string;
}

/** The part of the page that a canvas covers, in the units the layout uses. */
export interface Area {
  context: CanvasRenderingContext2D;
  width: number;
  height: number;
  /** Real screen pixels per layout unit, such as 3 on many phones. */
  density: number;
}

/** Gives a canvas one pixel for every real screen pixel, and clears it. */
export function prepare(canvas: HTMLCanvasElement): Area {
  const { clientWidth: width, clientHeight: height } = canvas;
  const density = window.devicePixelRatio;
  const [across, down] = [Math.round(width * density), Math.round(height * density)];
  if (canvas.width !== across || canvas.height !== down) {
    canvas.width = across;
    canvas.height = down;
  }
  const context = canvas.getContext("2d")!;
  context.setTransform(density, 0, 0, density, 0, 0);
  context.clearRect(0, 0, width, height);
  return { context, width, height, density };
}

/**
 * Small pictures get thinner threads without glow, and no pink thread. Their dots are a little
 * smaller, but larger compared with the ring.
 */
interface Style {
  dot: number;
  glow: number;
  thread: number;
  threadGlow: number;
  threadStrength: number;
  pink: boolean;
}
const LARGE: Style = {
  dot: 4,
  glow: 12,
  thread: 1.5,
  threadGlow: 5,
  threadStrength: 0.8,
  pink: true,
};
const SMALL: Style = {
  dot: 3.4,
  glow: 7,
  thread: 1,
  threadGlow: 0,
  threadStrength: 0.55,
  pink: false,
};

/** Ready-made pictures of a glowing dot, so that no gradient is built while playing. */
function dotPictures(colors: Colors, style: Style, density: number): HTMLCanvasElement[] {
  const size = 2 * style.glow;
  return colors.groups.map((color) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.ceil(size * density);
    const context = canvas.getContext("2d")!;
    context.scale(canvas.width / size, canvas.height / size);
    context.translate(style.glow, style.glow);
    const glow = context.createRadialGradient(0, 0, style.dot * 0.8, 0, 0, style.glow);
    glow.addColorStop(0, color);
    glow.addColorStop(1, "transparent");
    context.globalAlpha = 0.4;
    context.fillStyle = glow;
    context.fillRect(-style.glow, -style.glow, size, size);
    context.globalAlpha = 1;
    // A thin dark edge keeps dots apart where they crowd.
    for (const [radius, fill] of [
      [style.dot + 0.8, colors.background],
      [style.dot, color],
    ] as const) {
      context.fillStyle = fill;
      context.beginPath();
      context.arc(0, 0, radius, 0, 2 * Math.PI);
      context.fill();
    }
    return canvas;
  });
}

export class Picture {
  readonly #canvas: HTMLCanvasElement;
  readonly #colors: Colors;
  #dots: { pictures: HTMLCanvasElement[]; density: number; style: Style } | undefined;

  constructor(canvas: HTMLCanvasElement, colors: Colors) {
    this.#canvas = canvas;
    this.#colors = colors;
  }

  /**
   * Draws the state after some steps. `marked` is a dot that gets a white circle. The answer says
   * whether the picture has a pink thread, which then needs its caption.
   */
  draw(replay: Replay, state: Int32Array, marked: number | undefined): { pink: boolean } {
    const { context, width, height, density } = prepare(this.#canvas);
    const style = width < 560 ? SMALL : LARGE;
    if (this.#dots?.density !== density || this.#dots.style !== style) {
      const pictures = dotPictures(this.#colors, style, density);
      this.#dots = { pictures, density, style };
    }
    const start = replay.stateAt(0);
    const groups = replay.groupsIn(state);
    const { scale, x, y } = fit(start, width, height, style.glow);
    const across = (dot: number, from: Int32Array) => x + scale * from[2 * dot];
    const down = (dot: number, from: Int32Array) => y + scale * from[2 * dot + 1];
    context.lineCap = context.lineJoin = "round";

    // The ring that the dots are heading for.
    context.strokeStyle = this.#colors.quiet;
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(x, y, scale * TOY_RADIUS, 0, 2 * Math.PI);
    context.stroke();

    // The way each dot has come. The older half is fainter, which shows the direction.
    for (const [group, color] of this.#colors.groups.entries()) {
      const [older, newer] = [new Path2D(), new Path2D()];
      for (let dot = 0; dot < TOY_DOTS; dot++) {
        if (groups[dot] !== group) continue;
        const [x0, y0, x1, y1] = [
          across(dot, start),
          down(dot, start),
          across(dot, state),
          down(dot, state),
        ];
        const [middleX, middleY] = [(x0 + x1) / 2, (y0 + y1) / 2];
        older.moveTo(x0, y0);
        older.lineTo(middleX, middleY);
        newer.moveTo(middleX, middleY);
        newer.lineTo(x1, y1);
      }
      context.strokeStyle = color;
      if (style.threadGlow > 0) {
        context.globalAlpha = 0.12;
        context.lineWidth = style.threadGlow;
        context.stroke(newer);
      }
      context.lineWidth = style.thread;
      context.globalAlpha = 0.4 * style.threadStrength;
      context.stroke(older);
      context.globalAlpha = style.threadStrength;
      context.stroke(newer);
    }

    // The pink thread, in the dots' order around the ring. It only joins neighbors that are both
    // close to the ring, because in the middle its lines would hide the dots.
    if (style.pink) {
      context.globalAlpha = 0.8;
      context.strokeStyle = this.#colors.pink;
      context.lineWidth = 1.5;
      context.beginPath();
      for (const [i, dot] of replay.order.entries()) {
        const next = replay.order[(i + 1) % TOY_DOTS];
        if (Math.min(groups[dot], groups[next]) < CLOSE) continue;
        context.moveTo(across(dot, state), down(dot, state));
        context.lineTo(across(next, state), down(next, state));
      }
      context.stroke();
    }
    context.globalAlpha = 1;

    // The dots. Those at the ring come last, on top.
    for (const group of this.#colors.groups.keys()) {
      for (let dot = 0; dot < TOY_DOTS; dot++) {
        if (groups[dot] !== group) continue;
        context.drawImage(
          this.#dots.pictures[group],
          across(dot, state) - style.glow,
          down(dot, state) - style.glow,
          2 * style.glow,
          2 * style.glow,
        );
      }
    }
    if (marked !== undefined) {
      context.strokeStyle = this.#colors.text;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(across(marked, state), down(marked, state), style.dot + 5, 0, 2 * Math.PI);
      context.stroke();
    }
    return { pink: style.pink };
  }
}

/** The largest scale at which the ring and every start fit, and where the ring's center goes. */
export function fit(start: Int32Array, width: number, height: number, margin: number) {
  let [left, top, right, bottom] = [-TOY_RADIUS, -TOY_RADIUS, TOY_RADIUS, TOY_RADIUS];
  for (let dot = 0; dot < TOY_DOTS; dot++) {
    left = Math.min(left, start[2 * dot]);
    right = Math.max(right, start[2 * dot]);
    top = Math.min(top, start[2 * dot + 1]);
    bottom = Math.max(bottom, start[2 * dot + 1]);
  }
  const scale = Math.min(
    (width - 2 * margin) / (right - left),
    (height - 2 * margin) / (bottom - top),
  );
  return {
    scale,
    x: width / 2 - (scale * (left + right)) / 2,
    y: height / 2 - (scale * (top + bottom)) / 2,
  };
}

/** One stitch of the cloth stands for 10 dots, or for 20 where there is less room. */
const DOTS_PER_ROW = [10, 20, 25];
const STEPS_PER_STITCH = [25, 50, 100, 125, 200, 250];
const SMALLEST_STITCH = 5.4;

export interface ClothSize {
  dotsPerRow: number;
  stepsPerStitch: number;
}

/** The finest cloth whose stitches are still large enough to see. */
export function clothSize(width: number, height: number): ClothSize {
  const fits = (sizes: number[], room: number, total: number) =>
    sizes.find((size) => (room * size) / total >= SMALLEST_STITCH) ?? sizes.at(-1)!;
  return {
    dotsPerRow: fits(DOTS_PER_ROW, height, TOY_DOTS),
    stepsPerStitch: fits(STEPS_PER_STITCH, width, TOY_STEPS),
  };
}

export class Cloth {
  readonly #canvas: HTMLCanvasElement;
  readonly #colors: Colors;
  #woven: { canvas: HTMLCanvasElement; key: string; replay: Replay } | undefined;

  constructor(canvas: HTMLCanvasElement, colors: Colors) {
    this.#canvas = canvas;
    this.#colors = colors;
  }

  /**
   * Draws the cloth up to a step. `edge` is the empty space on both sides, where the threads go on
   * without stitches. A stitch appears once all of its steps are over.
   */
  draw(replay: Replay, time: number, edge: number): ClothSize {
    const { context, width, height, density } = prepare(this.#canvas);
    const inside = width - 2 * edge;
    const size = clothSize(inside, height);
    const rows = TOY_DOTS / size.dotsPerRow;
    const columns = TOY_STEPS / size.stepsPerStitch;
    const [across, down] = [inside / columns, height / rows];

    context.fillStyle = this.#colors.quiet;
    context.globalAlpha = 0.45;
    for (let row = 0; row < rows; row++) {
      context.fillRect(0, (row + 0.5) * down - 0.75, width, 1.5);
    }
    context.globalAlpha = 1;

    // The finished cloth is drawn once. Each picture then shows the part up to its step.
    const key = [width, height, density, edge].join();
    if (this.#woven?.key !== key || this.#woven.replay !== replay) {
      this.#woven = {
        canvas: this.#weave(replay, rows, columns, across, down, density),
        key,
        replay,
      };
    }
    const done = Math.floor(time / size.stepsPerStitch) * across;
    if (done > 0) {
      context.save();
      context.beginPath();
      context.rect(edge, 0, done, height);
      context.clip();
      context.drawImage(this.#woven.canvas, edge, 0, inside, height);
      context.restore();
    }
    return size;
  }

  #weave(
    replay: Replay,
    rows: number,
    columns: number,
    across: number,
    down: number,
    density: number,
  ): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(columns * across * density);
    canvas.height = Math.round(rows * down * density);
    const context = canvas.getContext("2d")!;
    context.scale(canvas.width / (columns * across), canvas.height / (rows * down));
    const stitches = replay.cloth(rows, columns);
    for (let column = 0; column < columns; column++) {
      for (let row = 0; row < rows; row++) {
        const [x, y] = [column * across, row * down];
        context.fillStyle = this.#colors.background;
        context.fillRect(x, y, across, down);
        context.fillStyle = this.#colors.groups[stitches[column * rows + row]];
        context.fillRect(x + across * 0.16, y, across * 0.68, down);
        // A plain weave: the long thread goes over every second stitch. This part means nothing.
        if ((row + column) % 2 === 1) {
          context.fillStyle = this.#colors.background;
          context.fillRect(x, y + down * 0.22, across, down * 0.56);
          context.fillStyle = this.#colors.quiet;
          context.fillRect(x, y + down * 0.34, across, down * 0.32);
        }
      }
    }
    return canvas;
  }
}

/** Draws a hash as a woven square: an upright stitch for every 1, and a flat one for every 0. */
export function drawHash(canvas: HTMLCanvasElement, hash: string, colors: Colors): void {
  const { context, width } = prepare(canvas);
  const bits = [...hash].flatMap((digit) => [...parseInt(digit, 16).toString(2).padStart(4, "0")]);
  const perRow = Math.sqrt(bits.length);
  const size = width / perRow;
  for (const [i, bit] of bits.entries()) {
    const [x, y] = [(i % perRow) * size, Math.floor(i / perRow) * size];
    context.fillStyle = bit === "1" ? colors.text : colors.quiet;
    context.beginPath();
    if (bit === "1") context.roundRect(x + size * 0.22, y + 0.2, size * 0.56, size - 0.4, 1.6);
    else context.roundRect(x + 0.2, y + size * 0.22, size - 0.4, size * 0.56, 1.6);
    context.fill();
  }
}
