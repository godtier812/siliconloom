/** Where the chips of the wall stand: in a grid, as the columns of a histogram, or as the heads of threads. */
import type { Size } from "@siliconloom/engine";

/** The upper left corner of a chip and the length of its sides, in layout pixels. */
export interface Tile {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}
/** How much of its cell a chip fills. The rest is the gap to its neighbors. */
const FILLED = 0.9;

/** Rows from left to right, one below the other. The grid stands in the middle of the area. */
export function grid(count: number, perRow: number, { width, height }: Size): Tile[] {
  const rows = Math.ceil(count / perRow);
  const cell = Math.min(width / perRow, height / rows);
  const gap = ((1 - FILLED) / 2) * cell;
  const [left, top] = [(width - perRow * cell) / 2 + gap, (height - rows * cell) / 2 + gap];
  return Array.from({ length: count }, (_, i) => ({
    x: left + (i % perRow) * cell,
    y: top + Math.floor(i / perRow) * cell,
    size: FILLED * cell,
  }));
}

export interface Histogram {
  /** One tile for each value, in the order of the values. */
  readonly tiles: readonly Tile[];
  /** Where the first column begins, as a value, and how many values wide each one is. */
  readonly first: number;
  readonly step: number;
  readonly columns: number;
  /** Where the first column begins in the picture, and how wide each one is there. */
  readonly left: number;
  readonly cell: number;
}

/** One column for each step. A value on the border of two columns belongs to the right one. */
export function histogram(
  values: readonly number[],
  step: number,
  { width, height }: Size,
): Histogram {
  const columnOf = (value: number) => Math.floor(value / step);
  const [low, high] = [Math.min(...values), Math.max(...values)].map(columnOf);
  const columns = high - low + 1;
  // Within a column, the smallest value stands at the bottom.
  const order = [...values.keys()].sort((a, b) => values[a] - values[b] || a - b);
  const heights = new Array<number>(columns).fill(0);
  const levels = new Array<number>(values.length);
  for (const i of order) levels[i] = heights[columnOf(values[i]) - low]++;
  const cell = Math.min(width / columns, height / Math.max(...heights));
  const left = (width - columns * cell) / 2;
  const gap = ((1 - FILLED) / 2) * cell;
  const tiles = values.map((value, i) => ({
    x: left + (columnOf(value) - low) * cell + gap,
    y: height - (levels[i] + 1) * cell + gap,
    size: FILLED * cell,
  }));
  return { tiles, first: low * step, step, columns, left, cell };
}

/** One small tile at the start of each line, from the top to the bottom. */
export function lines(count: number, { height }: Size): Tile[] {
  const line = height / count;
  return Array.from({ length: count }, (_, i) => ({ x: 0, y: i * line, size: 0.86 * line }));
}
