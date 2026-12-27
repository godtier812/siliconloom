/**
 * The independent checker. It judges a finished chip by its metal: it gets the design, the floorplan,
 * the places of the gates and the wires, and it shares no code with the stages that made them.
 *
 * It is strict in both directions. Two nets that touch even at a corner are a short. Pieces of one net
 * are connected only if they share an area or an edge.
 */
import type {
  CheckResult,
  Factory,
  Fault,
  GateId,
  Layout,
  Lines,
  NetId,
  PinRef,
  PortRef,
  Rect,
  Via,
  Wire,
} from "../core/types.ts";
import { eachTouch, hasArea, isCovered, isPoint } from "./geometry.ts";
import { drawMetal, type Metal } from "./metal.ts";

export function checkLayout(layout: Layout, factory: Factory): CheckResult[] {
  const { design, routes } = layout;
  const metal = drawMetal(layout, factory);
  const meetings = findMeetings(metal);
  const wires = routes.reduce((sum, route) => sum + route.wires.length, 0);
  const vias = metal.vias.filter(({ via }) => via.lower !== "li1").length;

  const judge = (id: string, name: string, good: string, faults: Fault[]): CheckResult => {
    const bad = faults.length === 1 ? "1 fault." : `${faults.length} faults.`;
    const passed = faults.length === 0;
    return { id, name, status: passed ? "passed" : "failed", summary: passed ? good : bad, faults };
  };
  const later = (id: string, name: string, summary: string): CheckResult => ({
    id,
    name,
    status: "not run",
    summary,
    faults: [],
  });
  return [
    judge(
      "same-gates",
      "Same gates as the design",
      `All ${design.gates.length} gates are there, each one once.`,
      findWrongGates(layout),
    ),
    judge(
      "gate-position",
      "Gate positions",
      "Every gate stands on a site of a row.",
      findMisplacedGates(layout, factory),
    ),
    judge("gate-overlap", "Overlaps", "No two gates overlap.", findOverlaps(layout, factory)),
    judge(
      "illegal-wire",
      "Illegal wires",
      `All ${wires} wires and ${vias} vias lie on the grid, and every via joins two pieces of metal.`,
      findIllegalWires(layout, factory, metal, meetings),
    ),
    judge("short", "Shorts", "No two nets touch.", findShorts(layout, metal, meetings)),
    judge(
      "open",
      "Opens",
      `All ${design.nets.length} nets reach all of their pins.`,
      findOpens(layout, metal, meetings),
    ),
    later(
      "spacing",
      "Spacing",
      "Not checked. Some metal may be closer together than the factory allows. Planned for M4.",
    ),
    later(
      "drc",
      "DRC",
      "Not run. Can the factory make this? Planned for M4, with an outside tool.",
    ),
    later(
      "lvs",
      "LVS",
      "Not run. Does the drawing match the design? Planned for M4, with an outside tool.",
    ),
  ];
}

const gateName = ({ design }: Layout, id: GateId) => design.gates[id]?.name ?? `number ${id}`;
const netName = ({ design }: Layout, id: NetId) => design.nets[id]?.name ?? `number ${id}`;

function refName(layout: Layout, ref: PinRef | PortRef): string {
  return "port" in ref
    ? `port ${ref.port}`
    : `pin ${ref.pin} of gate ${gateName(layout, ref.gate)}`;
}

/** "a", "a and b" or "a, b and c" */
function listed(names: readonly string[]): string {
  const last = names.at(-1) ?? "";
  return names.length < 2 ? last : `${names.slice(0, -1).join(", ")} and ${last}`;
}

// --- gates ----------------------------------------------------------------------------------------

function findWrongGates(layout: Layout): Fault[] {
  const faults: Fault[] = [];
  const { design, gates } = layout;
  const cells = new Map<GateId, string[]>();
  for (const { gate, cell } of gates) cells.set(gate, [...(cells.get(gate) ?? []), cell]);
  for (const { id, name, cell } of design.gates) {
    const found = cells.get(id) ?? [];
    const wrong = found.find((other) => other !== cell);
    if (found.length === 0) faults.push({ message: `Gate ${name} is missing.`, gates: [id] });
    if (found.length > 1) {
      faults.push({ message: `Gate ${name} is there ${found.length} times.`, gates: [id] });
    }
    if (wrong !== undefined) {
      const message = `Gate ${name} is of type ${wrong} instead of ${cell}.`;
      faults.push({ message, gates: [id] });
    }
  }
  for (const id of cells.keys()) {
    if (!(id in design.gates)) {
      faults.push({ message: `Gate number ${id} is not in the design.`, gates: [id] });
    }
  }
  return faults;
}

/** The outline of each gate whose type is known, in the order of the layout. */
function outlines({ gates }: Layout, { cells }: Factory): { gate: GateId; rect: Rect }[] {
  return gates
    .filter(({ cell }) => Object.hasOwn(cells, cell))
    .map(({ gate, cell, x, y }) => {
      const { width, height } = cells[cell];
      return { gate, rect: { x1: x, y1: y, x2: x + width, y2: y + height } };
    });
}

function findMisplacedGates(layout: Layout, factory: Factory): Fault[] {
  const { core, rows } = layout.floorplan;
  const flipped = new Map(layout.gates.map((placed) => [placed.gate, placed.flipped]));
  return outlines(layout, factory).flatMap(({ gate, rect }) => {
    const row = rows.find(({ y }) => y === rect.y1);
    const isOnSite = (rect.x1 - core.x1) % factory.site.width === 0;
    const isInside = rect.x1 >= core.x1 && rect.x2 <= core.x2;
    const problem =
      row === undefined
        ? "does not stand in a row"
        : !isInside
          ? "sticks out of its row"
          : !isOnSite
            ? "stands between two sites"
            : row.flipped !== flipped.get(gate)
              ? "does not match its row, which is flipped the other way"
              : undefined;
    if (problem === undefined) return [];
    return [{ message: `Gate ${gateName(layout, gate)} ${problem}.`, at: rect, gates: [gate] }];
  });
}

function findOverlaps(layout: Layout, factory: Factory): Fault[] {
  const faults: Fault[] = [];
  const all = outlines(layout, factory);
  eachTouch(
    all.map(({ rect }) => rect),
    (a, b, shared) => {
      if (!hasArea(shared)) return; // gates may stand side by side
      const gates = [all[a].gate, all[b].gate].sort((one, other) => one - other);
      const names = gates.map((id) => gateName(layout, id));
      faults.push({ message: `Gates ${listed(names)} overlap.`, at: shared, gates });
    },
  );
  return faults;
}

// --- metal ----------------------------------------------------------------------------------------

/** Sorts things into groups. Joining two things joins their whole groups. */
class Groups {
  readonly #parent: Int32Array;

  constructor(size: number) {
    this.#parent = new Int32Array(size).map((_, i) => i);
  }

  /** One member that stands for the whole group. */
  of(member: number): number {
    let at = member;
    while (this.#parent[at] !== at) {
      this.#parent[at] = this.#parent[this.#parent[at]]; // shortens the way for the next time
      at = this.#parent[at];
    }
    return at;
  }

  join(a: number, b: number): void {
    this.#parent[this.of(a)] = this.of(b);
  }
}

interface Meetings {
  /** Shapes that are electrically one piece. */
  readonly groups: Groups;
  /** 1 for each shape that another shape of its net joins on the same layer. */
  readonly hasCompany: Uint8Array;
  /** One entry for each two owners that touch on a layer, with the first place. */
  readonly shorts: ReadonlyMap<string, { a: number; b: number; layer: string; at: Rect }>;
  /** Contacts that do not lie completely on a pin of their net. */
  readonly strayContacts: readonly { net: NetId; at: Rect }[];
}

function findMeetings({ shapes, terminals, vias }: Metal): Meetings {
  const groups = new Groups(shapes.length);
  const hasCompany = new Uint8Array(shapes.length);
  const shorts = new Map<string, { a: number; b: number; layer: string; at: Rect }>();
  const strayContacts: { net: NetId; at: Rect }[] = [];

  // The pieces of one pin are connected inside the gate.
  for (const { shapes: own } of terminals.flat()) for (const i of own) groups.join(own[0], i);

  const contacts = new Set<number>();
  for (const { net, via, lower, upper } of vias) {
    if (via.lower !== "li1") {
      groups.join(lower, upper);
      continue;
    }
    // A contact works only if its whole square lies on the pin. Touching the pin is not enough.
    contacts.add(lower);
    const { rect } = shapes[lower];
    const pin = (terminals[net] ?? []).find(({ shapes: own }) =>
      isCovered(
        rect,
        own.filter((i) => shapes[i].layer === "li1").map((i) => shapes[i].rect),
      ),
    );
    if (pin === undefined) strayContacts.push({ net, at: rect });
    else groups.join(upper, pin.shapes[0]);
  }

  for (const layer of new Set(shapes.map((shape) => shape.layer))) {
    const here = shapes.map((_, i) => i).filter((i) => shapes[i].layer === layer);
    eachTouch(
      here.map((i) => shapes[i].rect),
      (first, second, shared) => {
        const [i, j] = [here[first], here[second]];
        if (shapes[i].owner !== shapes[j].owner) {
          const a = Math.min(shapes[i].owner, shapes[j].owner);
          const b = Math.max(shapes[i].owner, shapes[j].owner);
          const key = `${a} ${b} ${layer}`;
          if (!shorts.has(key)) shorts.set(key, { a, b, layer, at: shared });
        } else if (!isPoint(shared) && !contacts.has(i) && !contacts.has(j)) {
          groups.join(i, j);
          hasCompany[i] = hasCompany[j] = 1;
        }
      },
    );
  }
  return { groups, hasCompany, shorts, strayContacts };
}

function findShorts(layout: Layout, { owners }: Metal, { shorts }: Meetings): Fault[] {
  const describe = (position: number) => {
    const owner = owners[position];
    if ("net" in owner) return `net ${netName(layout, owner.net)}`;
    if ("power" in owner) return `power ${owner.power}`;
    return `the inside of gate ${gateName(layout, owner.inside)}`;
  };
  return [...shorts.values()]
    .sort((one, other) => one.a - other.a || one.b - other.b || (one.layer < other.layer ? -1 : 1))
    .map(({ a, b, layer, at }) => {
      const text = `${describe(a)} touches ${describe(b)} on ${layer}.`;
      const both = [owners[a], owners[b]];
      return {
        message: text.charAt(0).toUpperCase() + text.slice(1),
        at,
        nets: both.flatMap((owner) => ("net" in owner ? [owner.net] : [])),
        gates: both.flatMap((owner) => ("inside" in owner ? [owner.inside] : [])),
      };
    });
}

function findOpens(layout: Layout, metal: Metal, meetings: Meetings): Fault[] {
  const { shapes, terminals, vias } = metal;
  const { groups, strayContacts } = meetings;
  const contacts = new Set(vias.filter(({ via }) => via.lower === "li1").map(({ lower }) => lower));

  // Metal that hangs together with no pin or port of its net.
  const attached = new Set(
    terminals.flat().flatMap(({ shapes: own }) => own.map((i) => groups.of(i))),
  );
  const loose = new Map<number, Rect>();
  shapes.forEach(({ owner, rect }, i) => {
    if (owner >= terminals.length || contacts.has(i) || attached.has(groups.of(i))) return;
    if (!loose.has(owner)) loose.set(owner, rect);
  });

  return layout.design.nets.flatMap(({ id, name }) => {
    const faults: Fault[] = [];
    const [driver, ...readers] = terminals[id];
    const live = driver.shapes.map((i) => groups.of(i)); // all the same group, or none
    const cutOff = readers.filter(({ shapes: own }) =>
      own.length === 0 ? true : !live.includes(groups.of(own[0])),
    );
    if (cutOff.length > 0) {
      const refs = cutOff.map(({ ref }) => ref);
      const place = cutOff.flatMap(({ shapes: own }) => own.map((i) => shapes[i].rect)).at(0);
      faults.push({
        message: `Net ${name} does not reach ${listed(refs.map((ref) => refName(layout, ref)))}.`,
        ...(place === undefined ? {} : { at: place }),
        nets: [id],
        gates: [...new Set(refs.flatMap((ref) => ("gate" in ref ? [ref.gate] : [])))],
        cutOff: refs,
      });
    }
    for (const { at } of strayContacts.filter(({ net }) => net === id)) {
      const message = `A contact of net ${name} does not lie on a pin of that net.`;
      faults.push({ message, at, nets: [id] });
    }
    const piece = loose.get(id);
    if (piece !== undefined) {
      const message = `Net ${name} has a loose piece of metal.`;
      faults.push({ message, at: piece, nets: [id] });
    }
    return faults;
  });
}

// --- wires and vias on the grid -------------------------------------------------------------------

function findIllegalWires(
  layout: Layout,
  factory: Factory,
  { vias, shapes }: Metal,
  { hasCompany }: Meetings,
): Fault[] {
  const { core } = layout.floorplan;
  const { grid, layers } = factory;
  /** The number of the grid line at a distance from the core's corner, if there is a line at all. */
  const lineAt = (distance: number, { first, step }: Lines, end: number) => {
    const line = (distance - first) / step;
    return Number.isInteger(line) && line >= 0 && distance < end ? line : undefined;
  };
  const cross = ({ x, y }: { x: number; y: number }) => ({
    i: lineAt(x - core.x1, grid.x, core.x2 - core.x1),
    j: lineAt(y - core.y1, grid.y, core.y2 - core.y1),
  });
  const uses = (layer: Wire["layer"], line: number) => {
    const { first, every } = layers[layer].lines;
    return line >= first && (line - first) % every === 0;
  };

  const wrongWith = ({ layer, from, to }: Wire): string | undefined => {
    const [start, end] = [cross(from), cross(to)];
    if ([start.i, start.j, end.i, end.j].includes(undefined)) {
      return "does not start and end on grid points of the chip";
    }
    const isSideways = layers[layer].direction === "horizontal";
    const [along, across] = isSideways ? (["i", "j"] as const) : (["j", "i"] as const);
    if (start[across] !== end[across] || start[along] === end[along]) {
      return `does not run ${isSideways ? "sideways" : "up or down"}, as all wires there must`;
    }
    return uses(layer, start[across]!) ? undefined : `lies on a line that ${layer} does not use`;
  };
  const isOnGrid = ({ lower, at }: Via, upper: Wire["layer"]) => {
    const { i, j } = cross(at);
    if (i === undefined || j === undefined) return false;
    return [lower, upper].every(
      (layer) => layer === "li1" || uses(layer, layers[layer].direction === "horizontal" ? j : i),
    );
  };

  const faults: Fault[] = [];
  for (const { net, wires } of layout.routes) {
    if (!(net in layout.design.nets)) {
      faults.push({ message: `Net number ${net} is not in the design.`, nets: [net] });
      continue;
    }
    for (const wire of wires) {
      const problem = wrongWith(wire);
      if (problem === undefined) continue;
      faults.push({
        message: `A wire of net ${netName(layout, net)} on ${wire.layer} ${problem}.`,
        at: {
          x1: Math.min(wire.from.x, wire.to.x),
          y1: Math.min(wire.from.y, wire.to.y),
          x2: Math.max(wire.from.x, wire.to.x),
          y2: Math.max(wire.from.y, wire.to.y),
        },
        nets: [net],
      });
    }
  }
  for (const { net, via, lower, upper } of vias) {
    if (!(net in layout.design.nets)) continue;
    const [below, above] = [shapes[lower], shapes[upper]];
    const start = `A via of net ${netName(layout, net)} from ${below.layer} to ${above.layer}`;
    const add = (problem: string) => {
      faults.push({ message: `${start} ${problem}.`, at: above.rect, nets: [net] });
    };
    if (!isOnGrid(via, above.layer as Wire["layer"])) add("is not on a grid point that both use");
    // Below a contact is the pin of a gate, and the check for opens looks at that.
    if (below.layer !== "li1" && hasCompany[lower] === 0) add(`has no metal on ${below.layer}`);
    if (hasCompany[upper] === 0) add(`has no metal on ${above.layer}`);
  }
  return faults;
}
