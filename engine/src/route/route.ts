/**
 * Draws the wires. Each net grows like a tree: from the pin that drives it, the cheapest path leads to
 * the closest pin that is still missing, then from the whole tree to the next one, and so on.
 *
 * At first, nets may use the same node. After each round, every node that several nets want gets more
 * expensive, and the nets in conflict are routed again, until each node has at most one net. This is
 * the idea of L. McMurchie and C. Ebeling, "PathFinder: A Negotiation-Based Performance-Driven Router
 * for FPGAs" (1995).
 */
import { EngineError } from "../core/errors.ts";
import type {
  Design,
  Factory,
  Floorplan,
  NetId,
  NetRoute,
  Nm,
  PinRef,
  PlacedGate,
  PortRef,
  Via,
  Wire,
} from "../core/types.ts";
import { LAYERS, RoutingGrid } from "./grid.ts";
import { PathSearch } from "./search.ts";

/** The router gives up after this many rounds. It never looks at a clock. */
const MOST_ROUNDS = 60;
/** What a node costs extra for good, for each round and each net too many. */
const HISTORY: Nm = 500;
/** How much a node costs for each other net on it now, as a multiple. It grows with every round. */
const FIRST_PRESSURE = 0.6;
const PRESSURE_GROWTH = 1.5;
const MOST_PRESSURE = 200;

/** Hears about every step while the router works. It cannot influence the result. */
export interface RouteWatcher {
  roundStarted(round: number): void;
  /** All metal of this net is gone, because it was in conflict. */
  rippedUp(net: NetId): void;
  /** Straight pieces and vias, in the order in which the path runs from the tree to the new pin. */
  wireDrawn(net: NetId, wire: Wire): void;
  viaDrawn(net: NetId, via: Via): void;
  /** `conflicts` counts the nodes that more than one net uses. */
  roundEnded(round: number, conflicts: number): void;
}

export interface RouteInput {
  readonly design: Design;
  readonly factory: Factory;
  readonly floorplan: Floorplan;
  readonly gates: readonly PlacedGate[];
}

export interface RouteResult {
  /** One entry for each net, in the order of the design. */
  readonly routes: NetRoute[];
  readonly rounds: number;
}

/** A pin or port that a net must reach, and the nodes where that is possible. */
interface Terminal {
  readonly ref: PinRef | PortRef;
  readonly nodes: readonly number[];
}

interface Tree {
  readonly nodes: readonly number[];
  readonly wires: readonly Wire[];
  readonly vias: readonly Via[];
}

export function routeNets(input: RouteInput, watcher?: RouteWatcher): RouteResult {
  const { design, factory, floorplan } = input;
  const grid = new RoutingGrid(factory, floorplan);
  const search = new PathSearch(grid);
  const terminals = findTerminals(input, grid);
  const order = shortestFirst(terminals, grid);

  const users = new Uint16Array(grid.size); // how many nets use each node
  const history = new Float64Array(grid.size);
  const trees: (Tree | undefined)[] = design.nets.map(() => undefined);
  let pressure = FIRST_PRESSURE;

  for (let round = 1; round <= MOST_ROUNDS; round++) {
    watcher?.roundStarted(round);
    for (const net of order) {
      const old = trees[net];
      if (old !== undefined) {
        if (old.nodes.every((node) => users[node] === 1)) continue;
        for (const node of old.nodes) users[node]--;
        watcher?.rippedUp(net);
      }
      const price = (node: number, step: number) =>
        grid.usable[node] === 1 ? (step + history[node]) * (1 + pressure * users[node]) : Infinity;
      const tree = growTree(design, net, terminals[net], grid, search, price, watcher);
      for (const node of tree.nodes) users[node]++;
      trees[net] = tree;
    }

    let conflicts = 0;
    users.forEach((count, node) => {
      if (count < 2) return;
      conflicts++;
      history[node] += HISTORY * (count - 1);
    });
    watcher?.roundEnded(round, conflicts);
    if (conflicts === 0) {
      const routes = design.nets.map(({ id }) => ({ net: id, ...tidy(trees[id]!) }));
      return { routes, rounds: round };
    }
    pressure = Math.min(pressure * PRESSURE_GROWTH, MOST_PRESSURE);
  }
  throw stuck(design, grid, trees, users);
}

/** Every pin and port of each net, the one that drives it first. */
function findTerminals({ design, factory, floorplan, gates }: RouteInput, grid: RoutingGrid) {
  const ports = new Map(floorplan.ports.map(({ port, layer, at }) => [port, { layer, at }]));
  return design.nets.map(({ name, driver, sinks }) =>
    [driver, ...sinks].map((ref): Terminal => {
      if ("port" in ref) {
        const { layer, at } = ports.get(ref.port)!;
        return { ref, nodes: [grid.nodeAt(LAYERS.indexOf(layer), at)] };
      }
      const { cell, x, y, flipped } = gates[ref.gate];
      const { height, pins } = factory.cells[cell];
      const nodes = pins[ref.pin].landings
        .map((spot) =>
          grid.nodeAt(0, { x: x + spot.x, y: y + (flipped ? height - spot.y : spot.y) }),
        )
        .filter((node) => grid.usable[node] === 1);
      if (nodes.length === 0) throw noPath(design, name, ref);
      return { ref, nodes };
    }),
  );
}

/** Short nets have few ways to go, so they choose first. Equally long nets go by ID. */
function shortestFirst(terminals: readonly (readonly Terminal[])[], grid: RoutingGrid): NetId[] {
  const lengths = terminals.map((all) => {
    const points = all.flatMap(({ nodes }) => nodes.map((node) => grid.point(node)));
    const span = (values: Nm[]) => Math.max(...values) - Math.min(...values);
    return span(points.map(({ x }) => x)) + span(points.map(({ y }) => y));
  });
  return lengths.map((_, net) => net as NetId).sort((a, b) => lengths[a] - lengths[b] || a - b);
}

function growTree(
  design: Design,
  net: NetId,
  [driver, ...others]: readonly Terminal[],
  grid: RoutingGrid,
  search: PathSearch,
  price: (node: number, step: number) => number,
  watcher: RouteWatcher | undefined,
): Tree {
  const nodes = new Set<number>();
  const wires: Wire[] = [];
  const vias: Via[] = [];
  const addWire = (from: number, to: number) => {
    const wire = {
      layer: LAYERS[grid.place(from).layer],
      from: grid.point(from),
      to: grid.point(to),
    };
    wires.push(wire);
    watcher?.wireDrawn(net, wire);
  };
  const addVia = (lower: Via["lower"], node: number) => {
    const via = { lower, at: grid.point(node) };
    vias.push(via);
    watcher?.viaDrawn(net, via);
  };
  const addContact = ({ ref }: Terminal, node: number) => {
    if ("pin" in ref) addVia("li1", node);
  };

  const missing = [...others];
  while (missing.length > 0) {
    // The first path may leave the driving pin at any of its landing points. The contact goes there.
    const starts = nodes.size === 0 ? driver.nodes : nodes;
    const path = search.find(
      starts,
      missing.map((terminal) => terminal.nodes),
      price,
    );
    if (path === undefined) throw noPath(design, design.nets[net].name, missing[0].ref);
    if (nodes.size === 0) addContact(driver, path.nodes[0]);

    let corner = path.nodes[0]; // where the current straight piece began
    path.nodes.forEach((node, k) => {
      nodes.add(node);
      const next = path.nodes.at(k + 1);
      const isUpOrDown = next !== undefined && Math.abs(next - node) === grid.layerSize;
      if (next !== undefined && !isUpOrDown) return;
      if (node !== corner) addWire(corner, node);
      if (next === undefined) return;
      addVia(LAYERS[grid.place(Math.min(node, next)).layer] as Via["lower"], node);
      corner = next;
    });
    addContact(missing[path.goal], path.nodes.at(-1)!);
    missing.splice(path.goal, 1);
  }
  return { nodes: [...nodes], wires, vias };
}

/**
 * The same metal in one fixed form: wires that continue each other become one, each runs to the right or
 * upward, and everything is sorted from the lowest layer up, then from the bottom left.
 */
function tidy({ wires, vias }: Tree): { wires: Wire[]; vias: Via[] } {
  const level = (layer: string) => ["li1", ...LAYERS].indexOf(layer);
  const forward = wires.map(({ layer, from, to }): Wire => {
    const isForward = from.x < to.x || from.y < to.y;
    return isForward ? { layer, from, to } : { layer, from: to, to: from };
  });
  // Along one line, a wire that continues another one now comes right after it.
  const isUpward = ({ from, to }: Wire) => from.x === to.x;
  forward.sort((a, b) => {
    const [x, y] = [a.from.x - b.from.x, a.from.y - b.from.y];
    return level(a.layer) - level(b.layer) || (isUpward(a) ? x || y : y || x);
  });
  const joined: Wire[] = [];
  for (const wire of forward) {
    const last = joined.at(-1);
    const continues =
      last?.layer === wire.layer && last.to.x === wire.from.x && last.to.y === wire.from.y;
    if (continues) joined[joined.length - 1] = { ...last, to: wire.to };
    else joined.push(wire);
  }
  const sorted = vias.toSorted(
    (a, b) => level(a.lower) - level(b.lower) || a.at.y - b.at.y || a.at.x - b.at.x,
  );
  return { wires: joined, vias: sorted };
}

function noPath(design: Design, net: string, ref: PinRef | PortRef): EngineError {
  if ("port" in ref) {
    return new EngineError("no-path", `Net ${net} cannot reach port ${ref.port}.`, {
      net,
      port: ref.port,
    });
  }
  const gate = design.gates[ref.gate].name;
  return new EngineError("no-path", `Net ${net} cannot reach pin ${ref.pin} of gate ${gate}.`, {
    net,
    gate,
    pin: ref.pin,
  });
}

function stuck(
  design: Design,
  grid: RoutingGrid,
  trees: readonly (Tree | undefined)[],
  users: Uint16Array,
): EngineError {
  const inConflict = trees.flatMap((tree, net) =>
    tree!.nodes.some((node) => users[node] > 1) ? [design.nets[net].name] : [],
  );
  const names = `${inConflict.slice(0, -1).join(", ")} and ${inConflict.at(-1)}`;
  return new EngineError(
    "too-many-rounds",
    `After ${MOST_ROUNDS} rounds, some nets still need the same place: ${names}.`,
    { net: inConflict[0], at: grid.point(users.findIndex((count) => count > 1)) },
  );
}
