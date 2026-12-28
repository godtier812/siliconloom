/**
 * Finds the cheapest path through the routing grid, with the A* method of P. E. Hart, N. J. Nilsson and
 * B. Raphael, "A Formal Basis for the Heuristic Determination of Minimum Cost Paths" (1968).
 *
 * The search spreads out from all starts at once, always from the most promising node: the one whose
 * cost so far, plus an estimate of what is still to come, is the lowest. The estimate is the plain
 * distance to the closest goal. It is never too high, so the first goal that is reached is the cheapest.
 */
import type { RoutingGrid } from "./grid.ts";

export interface Path {
  /** Which of the goals it reached. */
  readonly goal: number;
  /** From a start to a node of that goal. */
  readonly nodes: readonly number[];
  readonly cost: number;
}

/** The box around all nodes of one goal, including its layers. */
interface Box {
  readonly layers: readonly [number, number];
  readonly i: readonly [number, number];
  readonly j: readonly [number, number];
}

export class PathSearch {
  readonly #grid: RoutingGrid;
  /** The cheapest cost found so far for each node, and the node before it on that path. */
  readonly #costs: Float64Array;
  readonly #before: Int32Array;
  // The number of the search that last reached, finished or wanted each node. Counting the searches
  // saves clearing these lists every time.
  readonly #reached: Int32Array;
  readonly #finished: Int32Array;
  readonly #wanted: Int32Array;
  readonly #goalOf: Int32Array;
  #run = 0;

  constructor(grid: RoutingGrid) {
    this.#grid = grid;
    this.#costs = new Float64Array(grid.size);
    this.#before = new Int32Array(grid.size);
    this.#reached = new Int32Array(grid.size);
    this.#finished = new Int32Array(grid.size);
    this.#wanted = new Int32Array(grid.size);
    this.#goalOf = new Int32Array(grid.size);
  }

  /**
   * The cheapest path from any start to any goal, or undefined if there is none. `price` tells what it
   * costs to enter a node by a step of a given length. It must be at least that length, or Infinity for
   * a node that is closed. Between two equally good nodes, the one with the lower number goes first.
   */
  find(
    starts: Iterable<number>,
    goals: readonly (readonly number[])[],
    price: (node: number, step: number) => number,
  ): Path | undefined {
    const { width, layerSize, size, isSideways, steps, viaPrices } = this.#grid;
    const run = ++this.#run;
    goals.forEach((nodes, goal) => {
      for (const node of nodes) {
        this.#wanted[node] = run;
        this.#goalOf[node] = goal;
      }
    });
    const estimate = this.#distanceTo(goals);
    const open = new Heap();

    const reach = (node: number, cost: number, before: number) => {
      const isBetter = this.#reached[node] !== run || cost < this.#costs[node];
      if (!isBetter || cost === Infinity) return;
      this.#reached[node] = run;
      this.#costs[node] = cost;
      this.#before[node] = before;
      open.push(node, cost + estimate(node));
    };
    for (const start of starts) reach(start, 0, -1);

    while (open.size > 0) {
      const node = open.pop();
      if (this.#finished[node] === run) continue; // an older entry, from before a better path was found
      this.#finished[node] = run;
      if (this.#wanted[node] === run) return this.#pathTo(node);

      const cost = this.#costs[node];
      const layer = Math.floor(node / layerSize);
      const step = steps[layer];
      const enter = (next: number, length: number) => {
        if (this.#finished[next] !== run) reach(next, cost + price(next, length), node);
      };
      if (isSideways[layer]) {
        const i = node % width;
        if (i > 0) enter(node - 1, step);
        if (i < width - 1) enter(node + 1, step);
      } else {
        const start = layer * layerSize;
        if (node - width >= start) enter(node - width, step);
        if (node + width < start + layerSize) enter(node + width, step);
      }
      if (layer > 0) enter(node - layerSize, viaPrices[layer - 1]);
      if (node + layerSize < size) enter(node + layerSize, viaPrices[layer]);
    }
    return undefined;
  }

  /** A function that gives the distance from a node to the closest goal, counting vias too. */
  #distanceTo(goals: readonly (readonly number[])[]): (node: number) => number {
    const { width, height, layerSize, isSideways, steps, viaPrices } = this.#grid;
    const [stepX, stepY] = [steps[isSideways.indexOf(true)], steps[isSideways.indexOf(false)]];
    const boxes = goals
      .filter((nodes) => nodes.length > 0)
      .map((nodes): Box => {
        const places = nodes.map((node) => this.#grid.place(node));
        const range = (values: number[]) => [Math.min(...values), Math.max(...values)] as const;
        return {
          layers: range(places.map(({ layer }) => layer)),
          i: range(places.map(({ i }) => i)),
          j: range(places.map(({ j }) => j)),
        };
      });
    const outside = (value: number, [low, high]: readonly [number, number]) =>
      value < low ? low - value : value > high ? value - high : 0;
    /** The vias from each layer to the layers of each box. */
    const climbs = boxes.map(({ layers: [low, high] }) =>
      isSideways.map((_, layer) => {
        const [from, to] = layer < low ? [layer, low] : layer > high ? [high, layer] : [0, 0];
        return viaPrices.slice(from, to).reduce((sum, viaPrice) => sum + viaPrice, 0);
      }),
    );
    return (node) => {
      const layer = Math.floor(node / layerSize);
      const i = node % width;
      const j = Math.floor(node / width) - layer * height;
      let closest = Infinity;
      for (let b = 0; b < boxes.length; b++) {
        const distance =
          outside(i, boxes[b].i) * stepX + outside(j, boxes[b].j) * stepY + climbs[b][layer];
        if (distance < closest) closest = distance;
      }
      return closest;
    };
  }

  #pathTo(end: number): Path {
    const nodes = [end];
    for (let node = this.#before[end]; node !== -1; node = this.#before[node]) nodes.push(node);
    return { goal: this.#goalOf[end], nodes: nodes.reverse(), cost: this.#costs[end] };
  }
}

/** Hands out nodes by lowest key, and for equal keys by lowest node number. A binary heap. */
class Heap {
  readonly #nodes: number[] = [];
  readonly #keys: number[] = [];

  get size(): number {
    return this.#nodes.length;
  }

  push(node: number, key: number): void {
    let at = this.#nodes.length;
    while (at > 0) {
      const parent = (at - 1) >> 1;
      if (!this.#isBefore(node, key, parent)) break;
      this.#nodes[at] = this.#nodes[parent];
      this.#keys[at] = this.#keys[parent];
      at = parent;
    }
    this.#nodes[at] = node;
    this.#keys[at] = key;
  }

  pop(): number {
    const first = this.#nodes[0];
    const node = this.#nodes.pop()!;
    const key = this.#keys.pop()!;
    const { length } = this.#nodes;
    if (length === 0) return first;
    // The last entry moves down from the top until both entries below it come later.
    let at = 0;
    for (;;) {
      let child = 2 * at + 1;
      if (child >= length) break;
      const right = child + 1;
      if (right < length && this.#isBefore(this.#nodes[right], this.#keys[right], child)) {
        child = right;
      }
      if (this.#isBefore(node, key, child)) break;
      this.#nodes[at] = this.#nodes[child];
      this.#keys[at] = this.#keys[child];
      at = child;
    }
    this.#nodes[at] = node;
    this.#keys[at] = key;
    return first;
  }

  #isBefore(node: number, key: number, at: number): boolean {
    return key < this.#keys[at] || (key === this.#keys[at] && node < this.#nodes[at]);
  }
}
