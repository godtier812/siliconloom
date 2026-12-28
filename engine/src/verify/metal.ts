/**
 * Draws all metal of a chip as rectangles, from nothing but the finished layout and the factory data.
 * The checks look only at these rectangles, never at how a stage came up with them.
 */
import type {
  Factory,
  GateId,
  Layout,
  MetalLayer,
  NetId,
  PinRef,
  PortRef,
  Rect,
  Size,
  Via,
} from "../core/types.ts";

/** Whose metal it is. Pieces with different owners may never touch. */
export type Owner =
  | { readonly net: NetId }
  | { readonly power: string }
  /** Wiring between the parts inside a gate. */
  | { readonly inside: GateId };

export interface Shape {
  readonly layer: "li1" | MetalLayer;
  readonly rect: Rect;
  /** Its position in the list of owners. */
  readonly owner: number;
}

/** A pin or port of a net, with the positions of its shapes. A gate that is not there has none. */
export interface Terminal {
  readonly ref: PinRef | PortRef;
  readonly shapes: readonly number[];
}

export interface DrawnVia {
  readonly net: NetId;
  readonly via: Via;
  /** The positions of its pads in the list of shapes. */
  readonly lower: number;
  readonly upper: number;
}

export interface Metal {
  readonly owners: readonly Owner[];
  readonly shapes: readonly Shape[];
  /** For each net of the design: first what drives it, then everything that reads it. */
  readonly terminals: readonly (readonly Terminal[])[];
  readonly vias: readonly DrawnVia[];
}

/** A rectangle inside a gate or row, moved to where that stands. If flipped, it stands on its head. */
function inPlace(
  { x1, y1, x2, y2 }: Rect,
  { x, y, flipped }: { x: number; y: number; flipped: boolean },
  height: number,
): Rect {
  return flipped
    ? { x1: x + x1, y1: y + height - y2, x2: x + x2, y2: y + height - y1 }
    : { x1: x + x1, y1: y + y1, x2: x + x2, y2: y + y2 };
}

function around({ x, y }: { x: number; y: number }, { width, height }: Size): Rect {
  return { x1: x - width / 2, y1: y - height / 2, x2: x + width / 2, y2: y + height / 2 };
}

export function drawMetal({ design, floorplan, gates, routes }: Layout, factory: Factory): Metal {
  const { core, rows, ports } = floorplan;
  const owners: Owner[] = design.nets.map(({ id }) => ({ net: id }));
  const shapes: Shape[] = [];
  const draw = (layer: Shape["layer"], rect: Rect, owner: number) =>
    shapes.push({ layer, rect, owner }) - 1;
  const others = new Map<string, number>();
  /** The position of an owner that is not a net of the design. Each is added once. */
  const other = (key: string, owner: Owner) => {
    const known = others.get(key);
    if (known !== undefined) return known;
    others.set(key, owners.length);
    return owners.push(owner) - 1;
  };
  const power = (pin: string) => other(`power ${pin}`, { power: pin });

  // The rails run along whole rows, also where no gate stands. Filler gates close those gaps in M4.
  for (const { y, flipped } of rows) {
    const { width, height } = factory.site;
    const x2 = floorplan.sitesPerRow * width;
    for (const { pin, y1, y2 } of factory.rails) {
      const rail = inPlace({ x1: 0, y1, x2, y2 }, { x: core.x1, y, flipped }, height);
      draw("met1", rail, power(pin));
    }
  }

  const pinShapes = new Map<string, number[]>();
  for (const placed of gates) {
    if (!Object.hasOwn(factory.cells, placed.cell)) continue; // the check of the gates reports it
    const cell = factory.cells[placed.cell];
    const drawAll = (rects: readonly Rect[], owner: number) =>
      rects.map((rect) => draw("li1", inPlace(rect, placed, cell.height), owner));
    const inside = other(`inside ${placed.gate}`, { inside: placed.gate });
    const nets = design.gates[placed.gate]?.pins;
    for (const [pin, { metal }] of Object.entries(cell.pins)) {
      const drawn = drawAll(metal, nets?.[pin] ?? inside);
      const key = `${placed.gate} ${pin}`;
      if (!pinShapes.has(key)) pinShapes.set(key, drawn);
    }
    for (const [pin, metal] of Object.entries(cell.power)) drawAll(metal, power(pin));
    drawAll(cell.inside, inside);
  }

  const portShapes = new Map<string, number[]>();
  const netOfPort = new Map(design.ports.map(({ name, net }) => [name, net]));
  for (const { port, layer, at } of ports) {
    const { width } = factory.layers[layer];
    const net = netOfPort.get(port);
    if (net === undefined) continue;
    portShapes.set(port, [draw(layer, around(at, { width, height: width }), net)]);
  }

  const vias: DrawnVia[] = [];
  const seen = new Set<string>();
  for (const { net, wires, vias: all } of routes) {
    const owner = net in design.nets ? net : other(`net ${net}`, { net });
    for (const { layer, from, to } of wires) {
      const reach = factory.layers[layer].width / 2; // also past both ends
      const rect = {
        x1: Math.min(from.x, to.x) - reach,
        y1: Math.min(from.y, to.y) - reach,
        x2: Math.max(from.x, to.x) + reach,
        y2: Math.max(from.y, to.y) + reach,
      };
      draw(layer, rect, owner);
    }
    for (const via of all) {
      const key = `${net} ${via.lower} ${via.at.x} ${via.at.y}`;
      if (seen.has(key)) continue; // the same via drawn twice is still one via
      seen.add(key);
      const rules = factory.vias.find(({ lower }) => lower === via.lower)!;
      vias.push({
        net,
        via,
        lower: draw(rules.lower, around(via.at, rules.lowerPad), owner),
        upper: draw(rules.upper, around(via.at, rules.upperPad), owner),
      });
    }
  }

  const terminals = design.nets.map(({ driver, sinks }) =>
    [driver, ...sinks].map((ref) => ({
      ref,
      shapes:
        ("port" in ref ? portShapes.get(ref.port) : pinShapes.get(`${ref.gate} ${ref.pin}`)) ?? [],
    })),
  );
  return { owners, shapes, terminals, vias };
}
