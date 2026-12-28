/**
 * The wire estimate, worked out from its definition and with none of the placer's code: for each net,
 * half the way around the box that holds the middles of its pins and its ports. A pin's middle is the
 * middle of the box around its landing points.
 */
import type { Design, Factory, Floorplan, Placement } from "../../src/core/types.ts";

export function recount(
  design: Design,
  factory: Factory,
  floorplan: Floorplan,
  { site, row }: Placement,
): number {
  let total = 0;
  for (const net of design.nets) {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const end of [net.driver, ...net.sinks]) {
      if ("port" in end) {
        const { at } = floorplan.ports.find(({ port }) => port === end.port)!;
        xs.push(at.x);
        ys.push(at.y);
        continue;
      }
      const { landings } = factory.cells[design.gates[end.gate].cell].pins[end.pin];
      const middle = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2;
      const x = middle(landings.map((point) => point.x));
      const y = middle(landings.map((point) => point.y));
      const isFlipped = row[end.gate] % 2 === 1;
      xs.push(site[end.gate] * 460 + x);
      ys.push(row[end.gate] * 2720 + (isFlipped ? 2720 - y : y));
    }
    total += Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys);
  }
  return total;
}
