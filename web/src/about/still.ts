/** The tilted chip as a still SVG picture, made when the site is built. The start page shows it. */
import type { ChipResult } from "@siliconloom/engine";
import { factory } from "../chip/factory.ts";
import { LAYERS } from "../chip/run.ts";
import { FLOORS, viewOf } from "./tilt.ts";

/** The size of the picture. It can be shown at any other size, too. */
const SIZE = { width: 400, height: 400 };
const LOOK = { lean: 1, turn: (36 * Math.PI) / 180 };

export function tiltedPicture({ layout }: ChipResult, label: string): string {
  const { gates, floorplan, routes } = layout;
  const { x2, y2 } = floorplan.core;
  const { at } = viewOf(floorplan.core, SIZE, LOOK);
  const place = (x: number, y: number, floor: number) =>
    at(x, y, floor)
      .map((part) => part.toFixed(1))
      .join(" ");
  const plate = (x1: number, y1: number, x2: number, y2: number) =>
    `M${place(x1, y1, 0)}L${place(x2, y1, 0)}L${place(x2, y2, 0)}L${place(x1, y2, 0)}z`;
  const patches = gates.map(({ cell, x, y }) =>
    plate(x + 90, y + 330, x + factory.cells[cell].width - 90, y + factory.site.height - 330),
  );
  // Floor by floor from below: first the posts that lead up to it, then the wires on it.
  const floors = LAYERS.map((layer, l) => {
    const [below, floor] = [FLOORS[l], FLOORS[l + 1]];
    const lower = l === 0 ? "li1" : LAYERS[l - 1];
    const posts = routes
      .flatMap(({ vias }) => vias)
      .filter((via) => via.lower === lower)
      .map(({ at: { x, y } }) => `M${place(x, y, below)}L${place(x, y, floor)}`);
    const wires = routes
      .flatMap((route) => route.wires)
      .filter((wire) => wire.layer === layer)
      .map(({ from, to }) => `M${place(from.x, from.y, floor)}L${place(to.x, to.y, floor)}`);
    if (wires.length === 0) return "";
    return `<path class="post" d="${posts.join("")}"/><path class="${layer} side" d="${wires.join("")}"/>`;
  });
  // The view has room for every turn of the chip. This one stands still, so the picture ends where the chip does.
  const corners = [-300, x2 + 300].flatMap((x) =>
    [-300, y2 + 300].flatMap((y) => [FLOORS[0], FLOORS[2]].map((floor) => at(x, y, floor))),
  );
  const [xs, ys] = [corners.map(([x]) => x), corners.map(([, y]) => y)];
  const [left, top] = [Math.min(...xs), Math.min(...ys)].map(Math.floor);
  const [wide, high] = [Math.max(...xs) - left, Math.max(...ys) - top].map(Math.ceil);
  return [
    `<svg class="still" role="img" aria-label="${label}" viewBox="${left} ${top} ${wide} ${high}">`,
    `<path class="plate" d="${plate(-300, -300, x2 + 300, y2 + 300)}"/>`,
    `<path class="patches" d="${patches.join("")}"/>${floors.join("")}</svg>`,
  ].join("");
}
