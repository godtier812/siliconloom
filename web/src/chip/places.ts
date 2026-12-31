/** Where the gates and the ends of the nets are at some moment of a recording. */
import type {
  GateId,
  Layout,
  Moment,
  NetId,
  Nm,
  PinRef,
  Point,
  PortRef,
  Rect,
} from "@siliconloom/engine";
import { factory } from "./factory.ts";

type Places = Pick<Moment, "site" | "row">;

/** The places of the gates in a finished chip, in the form of a moment of its recording. */
export function finishedPlaces({ gates, floorplan }: Layout): Places {
  return {
    site: Int32Array.from(gates, ({ x }) => x / factory.site.width),
    row: Int32Array.from(gates, ({ y }) => floorplan.rows.findIndex((row) => row.y === y)),
  };
}

/** The lower left corner of a gate. */
export function cornerOf({ floorplan }: Layout, { site, row }: Places, id: GateId): Point {
  return { x: site[id] * factory.site.width, y: floorplan.rows[row[id]].y };
}

/** The middle of the grid points inside a pin of an upright gate, from the corner of the gate. */
export function pinMiddle(cell: string, pin: string): Point {
  const { landings } = factory.cells[cell].pins[pin];
  const middle = (values: Nm[]) => (Math.min(...values) + Math.max(...values)) / 2;
  return { x: middle(landings.map(({ x }) => x)), y: middle(landings.map(({ y }) => y)) };
}

/**
 * Where a gate is, in a form that can also lie between two places, for a gate that glides from one to the other.
 * `flip` is 0 where gates stand upright and 1 where they stand upside down.
 */
export interface Position extends Point {
  readonly flip: number;
}
/** One for each gate, or nothing while it has no place yet. */
export type Positions = readonly (Position | undefined)[];

/** The position of a gate that stands on a site of a row. */
export function standingAt({ floorplan }: Layout, site: number, row: number): Position {
  const { y, flipped } = floorplan.rows[row];
  return { x: site * factory.site.width, y, flip: Number(flipped) };
}
const positionOf = (layout: Layout, { site, row }: Places, id: GateId): Position | undefined =>
  site[id] === -1 ? undefined : standingAt(layout, site[id], row[id]);
export const positionsOf = (layout: Layout, now: Places): Positions =>
  layout.design.gates.map(({ id }) => positionOf(layout, now, id));

/** Where a net ends: the middle of a pin, or a port. Undefined while the gate has no place yet. */
export const endPlace = (layout: Layout, now: Places, end: PinRef | PortRef): Point | undefined =>
  endOf(layout, end, "port" in end ? undefined : positionOf(layout, now, end.gate));

/** The same, with the position of the gate. */
function endOf(
  { design, floorplan }: Layout,
  end: PinRef | PortRef,
  position: Position | undefined,
): Point | undefined {
  if ("port" in end) return floorplan.ports.find(({ port }) => port === end.port)!.at;
  if (position === undefined) return undefined;
  const pin = pinMiddle(design.gates[end.gate].cell, end.pin);
  const { x, y, flip } = position;
  return { x: x + pin.x, y: y + pin.y + flip * (factory.site.height - 2 * pin.y) };
}

/** All ends of a net that have a place. The one that drives it comes first, if it is there. */
export function endsOf(layout: Layout, positions: Positions, net: NetId): Point[] {
  const { driver, sinks } = layout.design.nets[net];
  return [driver, ...sinks].flatMap(
    (end) => endOf(layout, end, "port" in end ? undefined : positions[end.gate]) ?? [],
  );
}

/** The smallest box around some places. */
export function boxAround(places: readonly Point[]): Rect {
  const [xs, ys] = [places.map(({ x }) => x), places.map(({ y }) => y)];
  return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
}

/** The box around all ends of a net. Half the way around it is the net's wire estimate. */
export const boxOf = (layout: Layout, now: Places, net: NetId): Rect =>
  boxAround(endsOf(layout, positionsOf(layout, now), net));
