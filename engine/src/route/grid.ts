/**
 * The points that wires can use. All four metal layers share one grid, and a node is a point of it on
 * one layer. Layers count from 0 for met1. Wires run sideways on met1 and met3, up and down on met2 and
 * met4, and a via leads from a node to the one above it.
 */
import type { Factory, Floorplan, MetalLayer, Nm, Point } from "../core/types.ts";

export const LAYERS: readonly MetalLayer[] = ["met1", "met2", "met3", "met4"];

/**
 * What a via costs from each layer to the next, compared with a wire of that length. Vias take space on
 * two layers, so a small detour is better than another via.
 */
const VIA_PRICES: readonly Nm[] = [800, 1200, 1200];

export interface GridPlace {
  readonly layer: number;
  /** The vertical line from the left, and the horizontal line from the bottom. */
  readonly i: number;
  readonly j: number;
}

export class RoutingGrid {
  /** The number of vertical and horizontal lines. */
  readonly width: number;
  readonly height: number;
  /** Nodes per layer. The node above another one is this much further on in the numbering. */
  readonly layerSize: number;
  readonly size: number;
  /** 1 for every node that a wire may use. */
  readonly usable: Uint8Array;
  /** For each layer, whether its wires run sideways, and how long one step is. */
  readonly isSideways: readonly boolean[];
  readonly steps: readonly Nm[];
  readonly viaPrices = VIA_PRICES;
  readonly #factory: Factory;

  constructor(factory: Factory, floorplan: Floorplan) {
    const { grid, layers } = factory;
    this.#factory = factory;
    this.width = floorplan.core.x2 / grid.x.step;
    this.height = floorplan.core.y2 / grid.y.step;
    this.layerSize = this.width * this.height;
    this.size = LAYERS.length * this.layerSize;
    this.isSideways = LAYERS.map((layer) => layers[layer].direction === "horizontal");
    this.steps = this.isSideways.map((sideways) => (sideways ? grid.x.step : grid.y.step));

    const isFree = this.#linesBesideRails(floorplan);
    this.usable = Uint8Array.from({ length: this.size }, (_, node) => {
      const { layer, i, j } = this.place(node);
      const line = this.isSideways[layer] ? j : i;
      const { first, every } = layers[LAYERS[layer]].lines;
      const isUsed = line >= first && (line - first) % every === 0;
      return Number(isUsed && (layer > 0 || isFree[j]));
    });
  }

  /** For each horizontal line, whether met1 has enough room there next to the power rails. */
  #linesBesideRails({ rows }: Floorplan): boolean[] {
    const { grid, layers, rails, site, vias } = this.#factory;
    // The tallest piece of met1 that can lie on a line is a wire or the pad of a via.
    const heights = [
      layers.met1.width,
      ...vias.filter(({ upper }) => upper === "met1").map(({ upperPad }) => upperPad.height),
      ...vias.filter(({ lower }) => lower === "met1").map(({ lowerPad }) => lowerPad.height),
    ];
    const room = Math.max(...heights) / 2 + layers.met1.spacing;
    const edges = rows.flatMap(({ y, flipped }) =>
      rails.map(({ y1, y2 }) =>
        flipped
          ? { low: y + site.height - y2, high: y + site.height - y1 }
          : { low: y + y1, high: y + y2 },
      ),
    );
    return Array.from({ length: this.height }, (_, j) => {
      const y = grid.y.first + j * grid.y.step;
      return edges.every(({ low, high }) => y >= high + room || y <= low - room);
    });
  }

  node(layer: number, i: number, j: number): number {
    return (layer * this.height + j) * this.width + i;
  }

  place(node: number): GridPlace {
    const layer = Math.floor(node / this.layerSize);
    const rest = node - layer * this.layerSize;
    const j = Math.floor(rest / this.width);
    return { layer, i: rest - j * this.width, j };
  }

  /** The node at a point of the chip. */
  nodeAt(layer: number, { x, y }: Point): number {
    const { grid } = this.#factory;
    const i = (x - grid.x.first) / grid.x.step;
    const j = (y - grid.y.first) / grid.y.step;
    if (!Number.isInteger(i) || !Number.isInteger(j)) {
      throw new RangeError(`(${x}, ${y}) is not a point of the routing grid.`);
    }
    return this.node(layer, i, j);
  }

  point(node: number): Point {
    const { grid } = this.#factory;
    const { i, j } = this.place(node);
    return { x: grid.x.first + i * grid.x.step, y: grid.y.first + j * grid.y.step };
  }
}
