/** Chooses the size of the chip, its rows, and where its ports sit. */
import type { Design, Factory, Floorplan } from "../core/types.ts";

/** How much of the rows the gates fill, in percent. The rest leaves room to move gates and wires. */
const DENSITY = 55;

export function makeFloorplan(design: Design, factory: Factory): Floorplan {
  const { site, grid } = factory;
  const widths = design.gates.map(({ cell }) => factory.cells[cell].width / site.width);
  const sites = widths.reduce((sum, width) => sum + width, 0) * 100; // still to be divided by DENSITY

  // The fewest rows that make the chip at least as tall as it is wide, before its width is rounded up to
  // whole sites: rows x height >= (sites / density / rows) x width. Both sides below are whole numbers.
  let count = 1;
  while (count * count * site.height * DENSITY < sites * site.width) count++;

  // A chip with few gates can still need a longer row, for one wide gate or for many ports.
  const inputs = design.ports.filter(({ direction }) => direction === "in").length;
  const outputs = design.ports.length - inputs;
  const sitesPerRow = Math.max(Math.ceil(sites / (DENSITY * count)), ...widths, inputs, outputs);

  const core = { x1: 0, y1: 0, x2: sitesPerRow * site.width, y2: count * site.height };
  const rows = Array.from({ length: count }, (_, r) => ({
    y: r * site.height,
    flipped: r % 2 === 1,
  }));

  // Inputs along the top edge and outputs along the bottom, spread evenly, on the grid line closest to
  // the middle of each share. Halfway between two lines, the left one is taken.
  const spread = (k: number, total: number) =>
    Math.ceil(((2 * k + 1) * sitesPerRow - total) / (2 * total));
  const [bottom, top] = [grid.y.first, core.y2 - grid.y.step + grid.y.first];
  const placed = { in: 0, out: 0 };
  const ports = design.ports.map(({ name, direction }) => {
    const line = spread(placed[direction]++, direction === "in" ? inputs : outputs);
    const at = { x: grid.x.first + line * grid.x.step, y: direction === "in" ? top : bottom };
    return { port: name, layer: "met2" as const, at };
  });
  return { core, sitesPerRow, rows, ports };
}
