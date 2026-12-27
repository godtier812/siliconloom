/**
 * The wire estimate, which the placer makes as small as it can. For each net, it is half the way around
 * the box that holds the net's pins and ports. No wire that joins them all can be shorter, apart from
 * one detail: a pin counts with the middle of the box around its landing points, and a real wire may
 * end at any of them.
 */
import type { Design, Factory, Floorplan, NetId, Nm, Placement } from "../core/types.ts";

export class WireEstimate {
  /** Net n owns the pins from starts[n] up to, but not including, starts[n + 1]. */
  readonly #starts: Int32Array;
  readonly #gates: Int32Array;
  /** The middle of each pin, from the corner of its gate, for upright and for flipped gates. */
  readonly #x: Int32Array;
  readonly #upright: Int32Array;
  readonly #flipped: Int32Array;
  /** The box around the ports of each net, which never move: x1, y1, x2, y2. */
  readonly #ports: Float64Array;
  readonly #rowY: Int32Array;
  readonly #isFlipped: Uint8Array;
  readonly #siteWidth: Nm;

  constructor(design: Design, factory: Factory, floorplan: Floorplan) {
    const at = new Map(floorplan.ports.map((port) => [port.port, port.at]));
    const starts = [0];
    const pins: { gate: number; x: Nm; upright: Nm; flipped: Nm }[] = [];
    this.#ports = new Float64Array(4 * design.nets.length);
    design.nets.forEach(({ driver, sinks }, net) => {
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      for (const end of [driver, ...sinks]) {
        if ("port" in end) {
          const { x, y } = at.get(end.port)!;
          box[0] = Math.min(box[0], x);
          box[1] = Math.min(box[1], y);
          box[2] = Math.max(box[2], x);
          box[3] = Math.max(box[3], y);
          continue;
        }
        const cell = factory.cells[design.gates[end.gate].cell];
        const { landings } = cell.pins[end.pin];
        const middle = (values: Nm[]) => (Math.min(...values) + Math.max(...values)) / 2;
        const upright = middle(landings.map(({ y }) => y));
        pins.push({
          gate: end.gate,
          x: middle(landings.map(({ x }) => x)),
          upright,
          flipped: cell.height - upright,
        });
      }
      this.#ports.set(box, 4 * net);
      starts.push(pins.length);
    });
    this.#starts = Int32Array.from(starts);
    this.#gates = Int32Array.from(pins, ({ gate }) => gate);
    this.#x = Int32Array.from(pins, ({ x }) => x);
    this.#upright = Int32Array.from(pins, ({ upright }) => upright);
    this.#flipped = Int32Array.from(pins, ({ flipped }) => flipped);
    this.#rowY = Int32Array.from(floorplan.rows, ({ y }) => y);
    this.#isFlipped = Uint8Array.from(floorplan.rows, ({ flipped }) => Number(flipped));
    this.#siteWidth = factory.site.width;
  }

  ofNet(net: NetId, { site, row }: Placement): Nm {
    let x1 = this.#ports[4 * net];
    let y1 = this.#ports[4 * net + 1];
    let x2 = this.#ports[4 * net + 2];
    let y2 = this.#ports[4 * net + 3];
    const end = this.#starts[net + 1];
    for (let i = this.#starts[net]; i < end; i++) {
      const gate = this.#gates[i];
      const r = row[gate];
      const x = site[gate] * this.#siteWidth + this.#x[i];
      const y = this.#rowY[r] + (this.#isFlipped[r] === 1 ? this.#flipped[i] : this.#upright[i]);
      if (x < x1) x1 = x;
      if (x > x2) x2 = x;
      if (y < y1) y1 = y;
      if (y > y2) y2 = y;
    }
    return x2 - x1 + (y2 - y1);
  }
}

/** The wire estimate of all nets together. */
export function estimateOf(
  design: Design,
  factory: Factory,
  floorplan: Floorplan,
  placement: Placement,
): Nm {
  const estimate = new WireEstimate(design, factory, floorplan);
  return design.nets.reduce((sum, { id }) => sum + estimate.ofNet(id, placement), 0);
}
