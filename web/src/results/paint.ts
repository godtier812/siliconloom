/** Draws finished chips so small that only their gates and their wires show, each layer in its own color. */
import type { Nm } from "@siliconloom/engine";
import { factory } from "../chip/factory.ts";
import type { ChipColors } from "../chip/parts.ts";
import type { Tile } from "./places.ts";
import type { SmallChip } from "./small.ts";

type Metal = Pick<SmallChip, "gates" | "wires" | "width" | "height">;
const RAIL: Nm = factory.rails[0].y2;

/** A drawing that grows, wire by wire. */
export interface Drawn {
  /** Shows a share of all wires, from 0 to 1. The lower layers come first. */
  upTo(share: number): void;
}

/** Draws a chip with its upper left corner at a place. `scale` is in pixels per nanometer. */
export function drawSmall(
  c: CanvasRenderingContext2D,
  { gates, wires, width, height }: Metal,
  { x: left, y: top }: Tile,
  scale: number,
  colors: ChipColors,
): Drawn {
  const x = (nm: Nm) => left + scale * nm;
  const y = (nm: Nm) => top + scale * (height - nm);
  const count = wires.length / 5;
  const order = Array.from({ length: count }, (_, i) => i).sort(
    (a, b) => wires[5 * a] - wires[5 * b] || a - b,
  );
  const layers = Object.values(colors.layers);
  let shown = 0;
  return {
    upTo(share) {
      if (shown === 0) {
        c.fillStyle = colors.ground;
        c.fillRect(left, top, scale * width, scale * height);
        c.fillStyle = colors.patch;
        for (let i = 0; i < gates.length; i += 3) {
          const [wide, high] = [scale * gates[i + 2], scale * (factory.site.height - 2 * RAIL)];
          const gap = Math.min(1, 0.06 * wide);
          c.fillRect(x(gates[i]), y(gates[i + 1] + factory.site.height - RAIL), wide - gap, high);
        }
      }
      c.lineCap = "round";
      c.lineWidth = Math.max(1, scale * 300);
      const until = Math.round(share * count);
      for (; shown < until; shown++) {
        const [layer, x1, y1, x2, y2] = wires.subarray(5 * order[shown], 5 * order[shown] + 5);
        c.strokeStyle = layers[layer];
        c.beginPath();
        c.moveTo(x(x1), y(y1));
        c.lineTo(x(x2), y(y2));
        c.stroke();
      }
    },
  };
}

/** Fills a square canvas with a chip. `size` is the length of its sides in layout pixels. */
export function paintSmall(
  canvas: HTMLCanvasElement,
  chip: Metal,
  size: number,
  colors: ChipColors,
): void {
  const density = Math.min(2, devicePixelRatio); // more would not show at this size
  canvas.width = canvas.height = Math.round(size * density);
  const scale = canvas.width / Math.max(chip.width, chip.height);
  const c = canvas.getContext("2d")!;
  // A wire is never thinner than a pixel of the screen, or it would vanish.
  drawSmall(c, chip, { x: 0, y: 0, size }, scale, colors).upTo(1);
}
