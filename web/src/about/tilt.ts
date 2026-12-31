/**
 * Shows a chip from the side, so that one can see its floors. They are pulled apart. On a real chip, the layers lie
 * close together.
 */
import type { Nm, Rect, Size } from "@siliconloom/engine";
import { flatScale } from "./weave.ts";

/** How high the gates and each layer of metal lie in the picture, in nanometers. */
export const FLOORS: readonly Nm[] = [0, 2300, 4600, 6900, 9200];
/** How far the chip leans back when it is tilted, in radians. */
const TILT = 1.02;

export interface Look {
  /** From 0, straight from above, to 1, fully tilted. */
  readonly lean: number;
  /** How far the chip is turned, in radians. */
  readonly turn: number;
}

export interface View {
  /** Layout pixels per nanometer. */
  readonly scale: number;
  /** The place in the picture of a point of the chip on some floor. */
  readonly at: (x: Nm, y: Nm, floor: Nm) => readonly [x: number, y: number];
}

/** A view without perspective: lines that are parallel on the chip stay parallel. */
export function viewOf(core: Rect, size: Size, { lean, turn }: Look): View {
  const { x2, y2 } = core;
  const { width, height } = size;
  const tilt = TILT * lean;
  const [side, up] = [Math.sin(tilt), Math.cos(tilt)];
  // Tilted, the chip can be turned all the way around. So its longest line, from corner to corner, has to fit.
  const [corner, high] = [1.08 * Math.hypot(x2, y2), FLOORS[2]];
  const least = Math.min(
    width / corner,
    height / (corner * Math.cos(TILT) + 1.2 * high * Math.sin(TILT)),
  );
  const flat = flatScale(core, size);
  const scale = flat * (least / flat) ** lean;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  return {
    scale,
    at: (x, y, floor) => {
      const [dx, dy] = [x - x2 / 2, y - y2 / 2];
      const across = dx * cos - dy * sin;
      const back = dx * sin + dy * cos;
      return [
        width / 2 + scale * across,
        height / 2 - scale * (back * up + (floor - high / 2) * side),
      ];
    },
  };
}
