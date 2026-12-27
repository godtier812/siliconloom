/** The checker's own geometry. All rectangles include their edges. */
import type { Rect } from "../core/types.ts";

/** What two rectangles have in common, or undefined if they do not touch. It may be a line or a point. */
export function overlap(a: Rect, b: Rect): Rect | undefined {
  const x1 = Math.max(a.x1, b.x1);
  const y1 = Math.max(a.y1, b.y1);
  const x2 = Math.min(a.x2, b.x2);
  const y2 = Math.min(a.y2, b.y2);
  return x1 <= x2 && y1 <= y2 ? { x1, y1, x2, y2 } : undefined;
}

export const isPoint = ({ x1, y1, x2, y2 }: Rect): boolean => x1 === x2 && y1 === y2;
export const hasArea = ({ x1, y1, x2, y2 }: Rect): boolean => x1 < x2 && y1 < y2;

/** Calls `visit` with the positions of every two rectangles that touch, and with what they share. */
export function eachTouch(
  rects: readonly Rect[],
  visit: (a: number, b: number, shared: Rect) => void,
): void {
  // A line sweeps from left to right. Only rectangles that it crosses right now can touch a new one.
  const order = rects.map((_, i) => i).sort((a, b) => rects[a].x1 - rects[b].x1 || a - b);
  let crossed: number[] = [];
  for (const i of order) {
    crossed = crossed.filter((j) => rects[j].x2 >= rects[i].x1);
    for (const j of crossed) {
      const shared = overlap(rects[i], rects[j]);
      if (shared !== undefined) visit(Math.min(i, j), Math.max(i, j), shared);
    }
    crossed.push(i);
  }
}

/** True if `rect` lies completely on the metal, which may consist of several pieces side by side. */
export function isCovered(rect: Rect, metal: readonly Rect[]): boolean {
  if (!hasArea(rect)) return true; // nothing is left to cover
  if (metal.length === 0) return false;
  const [piece, ...others] = metal;
  const shared = overlap(rect, piece);
  if (shared === undefined) return isCovered(rect, others);
  // The piece covers what it shares. The parts to the left, right, below and above are left over.
  return [
    { ...rect, x2: shared.x1 },
    { ...rect, x1: shared.x2 },
    { ...shared, y1: rect.y1, y2: shared.y1 },
    { ...shared, y1: shared.y2, y2: rect.y2 },
  ].every((part) => isCovered(part, others));
}
