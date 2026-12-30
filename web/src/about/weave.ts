/**
 * How the wires of a finished chip are pulled in like threads on a loom. The wires are real. Only the order in which
 * they appear is made up: layer by layer, and in each layer from one side to the other.
 */
import type { Rect, Size } from "@siliconloom/engine";
import type { Frame } from "../chip/parts.ts";
import { softly } from "../story/director.ts";

/** How long it takes, in milliseconds. */
export const WEAVING = 8200;
/** When the first thread of each layer comes, as a part of the whole time. */
const BEGINS = [0.02, 0.24, 0.46, 0.46];
/** How much later the last thread of a layer comes, and how long each one takes. */
const SPREAD = 0.17;
const EACH = 0.07;
/** Empty room around the whole chip, compared with its size. */
const ROOM = 1.12;

const between0and1 = (value: number) => Math.min(1, Math.max(0, value));

/** How much of a thread is there, from 0 to 1. Threads are numbered inside their layer, and 0 is met1. */
export function grownAt(time: number, layer: number, index: number, count: number): number {
  return softly(between0and1((time - BEGINS[layer] - (SPREAD * index) / count) / EACH));
}

/** How clearly the gates below the threads show. They come last. */
export const showsGates = (time: number): number => softly(between0and1((time - 0.72) / 0.14));

/** The largest scale at which the whole chip fits, with some room around it. */
export const flatScale = ({ x2, y2 }: Rect, { width, height }: Size): number =>
  Math.min(width / (ROOM * x2), height / (ROOM * y2));

/** What the camera shows: a few threads from close by, and then the whole chip. */
export function cameraAt(time: number, core: Rect, size: Size): Frame {
  const { width, height } = size;
  const { x2, y2 } = core;
  const near = { x: 0.5 * x2, y: 0.7 * y2, scale: Math.max(width / 7200, height / 5200) };
  const far = { x: 0.5 * x2, y: 0.5 * y2, scale: flatScale(core, size) };
  const share = softly(between0and1((time - 0.52) / 0.3));
  const scale = near.scale * (far.scale / near.scale) ** share;
  const y = near.y + (far.y - near.y) * share;
  return { scale, left: width / 2 - scale * near.x, bottom: height / 2 + scale * y };
}
