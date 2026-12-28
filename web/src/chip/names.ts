/**
 * Finds a place for the name of each gate that no wire covers. It stays the same for the whole run, also
 * while gates move, so that names do not jump around inside them.
 */
import type { Nm, Piece, Rect, Size } from "@siliconloom/engine";
import { factory } from "./factory.ts";
import type { ChipRun } from "./run.ts";

export interface Spot {
  /** From the lower left corner of the gate to that of the name. */
  readonly dx: Nm;
  readonly dy: Nm;
  /** False if some wire of the finished chip runs there. Then the name has to lie on top of it. */
  readonly isFree: boolean;
}

/** How far apart two places are that get tried. */
const STEP: Nm = 40;
/** The empty space around a name: next to wires, and at least to the edge of the gate. */
const GAP: Nm = 40;
const EDGE: Nm = 80;
/** This far inside, the patch of the gate has its seam. A name should lie within it, if it can. */
const SEAM: Nm = 200;

/** The rectangle that a piece of metal covers in the picture. */
function areaOf(piece: Piece): Rect {
  const [from, to, half] =
    "via" in piece
      ? [piece.via.at, piece.via.at, 160]
      : [piece.wire.from, piece.wire.to, factory.layers[piece.wire.layer].width / 2];
  const reach = half + GAP;
  return {
    x1: Math.min(from.x, to.x) - reach,
    y1: Math.min(from.y, to.y) - reach,
    x2: Math.max(from.x, to.x) + reach,
    y2: Math.max(from.y, to.y) + reach,
  };
}

/** `sizes` says how large the name of each kind of gate is. */
export function nameSpots(run: ChipRun, sizes: Readonly<Record<string, Size>>): Spot[] {
  const { replay, chip } = run;
  const lasting = run.metalAt(replay.length).pieces.map(areaOf);
  // Metal that the router took out again crosses names only for a while, so it matters less.
  const brief: Rect[] = [];
  const route = replay.stages.find(({ stage }) => stage === "route")!;
  for (let step = route.start + 1; step <= route.end; step++) {
    const piece = replay.pieceAt(step);
    if (piece !== undefined) brief.push(areaOf(piece));
  }
  const [low, high] = [factory.rails[0].y2, factory.rails[1].y1];

  return chip.layout.gates.map(({ cell, x, y }) => {
    const { width, height } = sizes[cell];
    const gate = { x1: x, y1: y, x2: x + factory.cells[cell].width, y2: y + factory.site.height };
    const touches = (area: Rect) =>
      area.x1 < gate.x2 && area.x2 > gate.x1 && area.y1 < gate.y2 && area.y2 > gate.y1;
    const [near, nearBriefly] = [lasting.filter(touches), brief.filter(touches)];
    const covered = (areas: readonly Rect[], left: Nm, bottom: Nm) => {
      let sum = 0;
      for (const { x1, y1, x2, y2 } of areas) {
        const across = Math.min(left + width, x2) - Math.max(left, x1);
        const up = Math.min(bottom + height, y2) - Math.max(bottom, y1);
        if (across > 0 && up > 0) sum += across * up;
      }
      return sum;
    };

    let best = { dx: EDGE, dy: low + EDGE, isFree: false, cost: Infinity };
    const right = gate.x2 - x - width;
    for (let dy = high - EDGE - height; dy >= low + EDGE; dy -= STEP) {
      for (let dx = EDGE; dx <= right - EDGE; dx += STEP) {
        const lastingly = covered(near, x + dx, y + dy);
        const isOnSeam =
          dx < SEAM || dx > right - SEAM || dy < low + SEAM || dy > high - SEAM - height;
        // From most to least important: no wire, inside the seam, no wire even for a while, and close
        // to the upper left corner, where a name is the easiest to find.
        const briefly = 0.01 * covered(nearBriefly, x + dx, y + dy);
        const cost = 1e6 * lastingly + (isOnSeam ? 1e5 : 0) + briefly + dx + (high - dy);
        if (cost < best.cost) best = { dx, dy, isFree: lastingly === 0, cost };
      }
    }
    const { dx, dy, isFree } = best;
    return { dx, dy, isFree };
  });
}
