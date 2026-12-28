/**
 * Gives every gate a place in the rows, with short wires between them, by simulated annealing.
 *
 * The gates start at random. Then the placer tries many small moves: a gate goes into free space, or two
 * gates of the same width swap places. A move that shortens the wires is always kept. One that makes
 * them longer by d is kept with probability exp(-d / T), where T is the "temperature". It is high at
 * first, so the gates can leave a bad arrangement, and falls until almost only improvements remain.
 *
 * The method is from S. Kirkpatrick, C. D. Gelatt and M. P. Vecchi, "Optimization by Simulated
 * Annealing", Science 220 (1983).
 */
import { EngineError } from "../core/errors.ts";
import { exp, log } from "../core/math.ts";
import { RandomStream } from "../core/random.ts";
import type {
  Design,
  Factory,
  Floorplan,
  GateId,
  NetId,
  Nm,
  PlacedGate,
  Placement,
} from "../core/types.ts";
import { WireEstimate } from "./estimate.ts";

const MOVES_PER_GATE = 4000;
/** The temperature falls in this many steps. Each step has the same number of moves. */
const STEPS = 200;
const HOTTEST: Nm = 20_000;
/** The last temperature, as a part of the first one. */
const COLDEST = 0.002;
/** How far a gate may move, in rows: at first across most of the chip, in the end this far. */
const SHORTEST_REACH = 3;
/** One row of reach goes with this many sites sideways. */
const SITES_PER_ROW = 4;

const TWO_32 = 4294967296;
const FREE = -1;

/** Hears about every change while the placer works. It cannot influence the result. */
export interface PlaceWatcher {
  /** A gate got its random starting place. */
  put(gate: GateId, site: number, row: number): void;
  /** A new temperature begins. `total` is the wire estimate at that moment. */
  cooled(temperature: Nm, total: Nm): void;
  shifted(gate: GateId, site: number, row: number, total: Nm): void;
  swapped(one: GateId, other: GateId, total: Nm): void;
}

export interface PlaceInput {
  readonly design: Design;
  readonly factory: Factory;
  readonly floorplan: Floorplan;
  readonly seed: number;
}

export function placeGates(input: PlaceInput, watcher?: PlaceWatcher): Placement {
  const { design, factory, floorplan, seed } = input;
  const widths = design.gates.map(({ cell }) => factory.cells[cell].width / factory.site.width);
  const placement = startAtRandom(input, widths);
  // Row by row and from left to right, so that a recording shows the rows filling up.
  const inOrder = design.gates
    .map(({ id }) => id)
    .sort((a, b) => placement.row[a] - placement.row[b] || placement.site[a] - placement.site[b]);
  for (const id of inOrder) watcher?.put(id, placement.site[id], placement.row[id]);

  const annealing = new Annealing(input, widths, placement, watcher);
  const random = new RandomStream(seed, "place.moves");
  const widest = Math.max(floorplan.rows.length, floorplan.sitesPerRow / SITES_PER_ROW);
  for (let step = 0; step < STEPS; step++) {
    const progress = step / (STEPS - 1);
    const temperature = HOTTEST * exp(progress * log(COLDEST));
    const reach = Math.max(SHORTEST_REACH, Math.round(widest * (1 - progress)));
    watcher?.cooled(temperature, annealing.total);
    const moves = (MOVES_PER_GATE / STEPS) * design.gates.length;
    for (let i = 0; i < moves; i++) annealing.tryMove(random, temperature, reach);
  }
  return placement;
}

/** A legal start: each gate goes to a random row with enough room, and lands anywhere in it. */
function startAtRandom({ design, floorplan, seed }: PlaceInput, widths: number[]): Placement {
  const random = new RandomStream(seed, "place.start");
  const { sitesPerRow, rows } = floorplan;
  const free = rows.map(() => sitesPerRow);
  const members = rows.map((): GateId[] => []);

  // Wide gates first, because they need the largest gaps.
  const shuffled = shuffle(
    design.gates.map(({ id }) => id),
    random,
  );
  for (const id of shuffled.sort((a, b) => widths[b] - widths[a])) {
    const open = rows.map((_, r) => r).filter((r) => free[r] >= widths[id]);
    if (open.length === 0) {
      const { name } = design.gates[id];
      throw new EngineError(
        "no-room",
        `Gate ${name} needs ${widths[id]} sites, but no row has that many left.`,
        { gate: name },
      );
    }
    const row = open[random.below(open.length)];
    free[row] -= widths[id];
    members[row].push(id);
  }

  const site = new Int32Array(design.gates.length);
  const row = new Int32Array(design.gates.length);
  members.forEach((gates, r) => {
    // Each gate starts after the gates to its left and after a random part of the row's free sites.
    const gaps = gates.map(() => random.below(free[r] + 1)).sort((a, b) => a - b);
    let used = 0;
    shuffle(gates, random).forEach((id, i) => {
      site[id] = used + gaps[i];
      row[id] = r;
      used += widths[id];
    });
  });
  return { site, row };
}

/** A new list in random order. Every order is equally likely. */
function shuffle<T>(items: readonly T[], random: RandomStream): T[] {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = random.below(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** Tries moves and keeps the books: which gate covers each site, and the wire estimate of each net. */
class Annealing {
  /** The wire estimate of all nets. It is a sum of whole numbers, so it never drifts. */
  total: Nm = 0;
  readonly #placement: Placement;
  readonly #widths: readonly number[];
  readonly #sitesPerRow: number;
  readonly #rows: number;
  /** The gate on each site, row after row, or FREE. */
  readonly #covered: Int32Array;
  readonly #estimate: WireEstimate;
  readonly #netsOf: readonly (readonly NetId[])[];
  /** The estimate of each net now, and for the move that is being tried. */
  readonly #now: Float64Array;
  readonly #next: Float64Array;
  readonly #watcher: PlaceWatcher | undefined;

  constructor(
    { design, factory, floorplan }: PlaceInput,
    widths: readonly number[],
    placement: Placement,
    watcher: PlaceWatcher | undefined,
  ) {
    this.#placement = placement;
    this.#widths = widths;
    this.#sitesPerRow = floorplan.sitesPerRow;
    this.#rows = floorplan.rows.length;
    this.#covered = new Int32Array(this.#sitesPerRow * this.#rows).fill(FREE);
    for (const { id } of design.gates) this.#cover(id, id);
    this.#estimate = new WireEstimate(design, factory, floorplan);
    this.#netsOf = design.gates.map(({ pins }) => [...new Set(Object.values(pins))]);
    this.#now = Float64Array.from(design.nets, ({ id }) => this.#estimate.ofNet(id, placement));
    this.#next = new Float64Array(design.nets.length);
    for (const length of this.#now) this.total += length;
    this.#watcher = watcher;
  }

  /** Tries one random move. `reach` limits how far a gate goes, in rows. */
  tryMove(random: RandomStream, temperature: Nm, reach: number): void {
    const { site, row } = this.#placement;
    const gate = random.below(this.#widths.length) as GateId;
    const width = this.#widths[gate];
    const between = (low: number, high: number) => low + random.below(high - low + 1);
    const toRow = between(
      Math.max(0, row[gate] - reach),
      Math.min(this.#rows - 1, row[gate] + reach),
    );
    const sideways = SITES_PER_ROW * reach;
    const toSite = between(
      Math.max(0, site[gate] - sideways),
      Math.min(this.#sitesPerRow - width, site[gate] + sideways),
    );
    if (toRow === row[gate] && toSite === site[gate]) return;

    const other = this.#inTheWay(gate, toSite, toRow);
    if (other === FREE) this.#shift(gate, toSite, toRow, random, temperature);
    else if (this.#widths[other] === width) this.#swap(gate, other, random, temperature);
  }

  /** The first other gate on the sites that `gate` would cover, or FREE. */
  #inTheWay(gate: GateId, toSite: number, toRow: number): GateId | typeof FREE {
    const start = toRow * this.#sitesPerRow + toSite;
    for (let at = start; at < start + this.#widths[gate]; at++) {
      const other = this.#covered[at];
      if (other !== FREE && other !== gate) return other as GateId;
    }
    return FREE;
  }

  #shift(gate: GateId, toSite: number, toRow: number, random: RandomStream, temperature: Nm) {
    const { site, row } = this.#placement;
    const [fromSite, fromRow] = [site[gate], row[gate]];
    this.#cover(gate, FREE);
    [site[gate], row[gate]] = [toSite, toRow];
    if (this.#isKept(this.#netsOf[gate], random, temperature)) {
      this.#watcher?.shifted(gate, toSite, toRow, this.total);
    } else {
      [site[gate], row[gate]] = [fromSite, fromRow];
    }
    this.#cover(gate, gate);
  }

  #swap(one: GateId, other: GateId, random: RandomStream, temperature: Nm) {
    const { site, row } = this.#placement;
    const exchange = () => {
      [site[one], site[other]] = [site[other], site[one]];
      [row[one], row[other]] = [row[other], row[one]];
    };
    exchange();
    const nets = this.#netsOf[one];
    const more = this.#netsOf[other].filter((net) => !nets.includes(net));
    if (this.#isKept([...nets, ...more], random, temperature)) {
      this.#cover(one, one);
      this.#cover(other, other);
      this.#watcher?.swapped(one, other, this.total);
    } else {
      exchange();
    }
  }

  /** Decides about the move that was just carried out, from the nets that it touched. */
  #isKept(nets: readonly NetId[], random: RandomStream, temperature: Nm): boolean {
    let longer = 0;
    for (const net of nets) {
      this.#next[net] = this.#estimate.ofNet(net, this.#placement);
      longer += this.#next[net] - this.#now[net];
    }
    if (longer > 0 && random.next() >= TWO_32 * exp(-longer / temperature)) return false;
    for (const net of nets) this.#now[net] = this.#next[net];
    this.total += longer;
    return true;
  }

  /** Marks the sites under a gate as covered by it, or as free. */
  #cover(gate: GateId, value: number): void {
    const start = this.#placement.row[gate] * this.#sitesPerRow + this.#placement.site[gate];
    this.#covered.fill(value, start, start + this.#widths[gate]);
  }
}

/** Where each gate stands in nanometers, from its site and row. */
export function placedGates(
  design: Design,
  factory: Factory,
  floorplan: Floorplan,
  { site, row }: Placement,
): PlacedGate[] {
  return design.gates.map(({ id, cell }) => {
    const { y, flipped } = floorplan.rows[row[id]];
    return { gate: id, cell, x: floorplan.core.x1 + site[id] * factory.site.width, y, flipped };
  });
}
