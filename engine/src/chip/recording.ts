/**
 * What the recording of a build holds, how it is written, and how it is played back.
 *
 * The state is one row of whole numbers: the site and row of every gate, the last piece of metal of every
 * net, the value of every net, and a few counters. A piece of metal is not part of the state. Its event
 * names the piece before it, so that a viewer can walk back from the last piece of a net to the first.
 */
import { type EventLog, type LogEvent, Player, Recorder } from "../core/eventlog.ts";
import type { Design, GateId, NetId, Nm, Via, Wire } from "../core/types.ts";
import type { PlaceWatcher } from "../place/place.ts";
import type { RouteWatcher } from "../route/route.ts";
import type { SignalChange } from "../simulate/logic.ts";

/** The stages in the order in which they run. Reading comes before the recording starts. */
export const STAGES = ["read", "floorplan", "place", "route", "check", "signals"] as const;
export type Stage = (typeof STAGES)[number];

/** Every kind of event, with the numbers that it holds. */
const KIND = {
  /** position in STAGES */
  stage: 0,
  /** gate, site, row */
  put: 1,
  /** temperature in nm, wire estimate in nm */
  cool: 2,
  /** gate, site, row, wire estimate in nm */
  shift: 3,
  /** gate, gate, wire estimate in nm */
  swap: 4,
  /** number of the round, counted from 1 */
  round: 5,
  /** net */
  ripUp: 6,
  /** net, event of the piece before it or -1, position in LAYERS, x and y of both ends */
  wire: 7,
  /** net, event of the piece before it or -1, position of the lower layer in LAYERS, x, y */
  via: 8,
  /** places that several nets use */
  conflicts: 9,
  /** number of the step, counted from 1 */
  step: 10,
  /** net, its new value, its logic level */
  signal: 11,
} as const;
export type EventName = keyof typeof KIND;
const NAMES = Object.keys(KIND) as EventName[];

const LAYERS = ["li1", "met1", "met2", "met3", "met4"] as const;
const COUNTERS = [
  "stage",
  "estimate",
  "temperature",
  "moves",
  "round",
  "conflicts",
  "step",
] as const;

/** Says where each number of the state lies. */
class StateMap {
  readonly #gates: number;
  readonly #nets: number;

  constructor({ gates, nets }: Design) {
    this.#gates = gates.length;
    this.#nets = nets.length;
  }

  get size(): number {
    return 2 * this.#gates + 2 * this.#nets + COUNTERS.length;
  }

  /** Nothing is placed, wired or known yet. */
  empty(): Int32Array {
    return new Int32Array(this.size).fill(-1).fill(0, this.size - COUNTERS.length);
  }

  // Parts of a state, without copying. Changing one changes the state.
  sites = (state: Int32Array) => state.subarray(0, this.#gates);
  rows = (state: Int32Array) => state.subarray(this.#gates, 2 * this.#gates);
  paths = (state: Int32Array) => this.#ofNets(state, 0);
  values = (state: Int32Array) => this.#ofNets(state, 1);
  counters = (state: Int32Array) => state.subarray(this.size - COUNTERS.length);

  #ofNets(state: Int32Array, part: number): Int32Array {
    const start = 2 * this.#gates + part * this.#nets;
    return state.subarray(start, start + this.#nets);
  }

  /** Carries out one event. Recording and playing back both use this. */
  apply(state: Int32Array, { index, kind, values }: LogEvent): void {
    const count = (name: (typeof COUNTERS)[number], value: number) => {
      this.counters(state)[COUNTERS.indexOf(name)] = value;
    };
    const [site, row] = [this.sites(state), this.rows(state)];
    const moved = (total: number) => {
      count("moves", this.counters(state)[COUNTERS.indexOf("moves")] + 1);
      count("estimate", total);
    };
    switch (NAMES[kind]) {
      case "stage":
        count("stage", values[0]);
        break;
      case "put":
        site[values[0]] = values[1];
        row[values[0]] = values[2];
        break;
      case "cool":
        count("temperature", values[0]);
        count("estimate", values[1]);
        break;
      case "shift":
        site[values[0]] = values[1];
        row[values[0]] = values[2];
        moved(values[3]);
        break;
      case "swap": {
        const [one, other] = values;
        [site[one], site[other]] = [site[other], site[one]];
        [row[one], row[other]] = [row[other], row[one]];
        moved(values[2]);
        break;
      }
      case "round":
        count("round", values[0]);
        break;
      case "ripUp":
        this.paths(state)[values[0]] = -1;
        break;
      case "wire":
      case "via":
        this.paths(state)[values[0]] = index;
        break;
      case "conflicts":
        count("conflicts", values[0]);
        break;
      case "step":
        count("step", values[0]);
        break;
      case "signal":
        this.values(state)[values[0]] = values[1];
        break;
      default:
        throw new Error(`A recorded build has no event of kind ${kind}.`);
    }
  }
}

/** Writes down what the stages report. */
export class ChipRecorder implements PlaceWatcher, RouteWatcher {
  readonly #map: StateMap;
  readonly #state: Int32Array;
  readonly #recorder: Recorder;
  #count = 0;

  constructor(design: Design) {
    this.#map = new StateMap(design);
    this.#state = this.#map.empty();
    this.#recorder = new Recorder({ state: () => this.#state });
  }

  #add(name: EventName, values: number[]): void {
    const kind = KIND[name];
    this.#map.apply(this.#state, { index: this.#count++, kind, values: Int32Array.from(values) });
    this.#recorder.add(kind, values);
  }

  stageStarted(stage: Stage): void {
    this.#add("stage", [STAGES.indexOf(stage)]);
  }
  put(gate: GateId, site: number, row: number): void {
    this.#add("put", [gate, site, row]);
  }
  cooled(temperature: Nm, total: Nm): void {
    this.#add("cool", [Math.round(temperature), total]);
  }
  shifted(gate: GateId, site: number, row: number, total: Nm): void {
    this.#add("shift", [gate, site, row, total]);
  }
  swapped(one: GateId, other: GateId, total: Nm): void {
    this.#add("swap", [one, other, total]);
  }
  roundStarted(round: number): void {
    this.#add("round", [round]);
  }
  rippedUp(net: NetId): void {
    this.#add("ripUp", [net]);
  }
  wireDrawn(net: NetId, { layer, from, to }: Wire): void {
    const before = this.#map.paths(this.#state)[net];
    this.#add("wire", [net, before, LAYERS.indexOf(layer), from.x, from.y, to.x, to.y]);
  }
  viaDrawn(net: NetId, { lower, at }: Via): void {
    const before = this.#map.paths(this.#state)[net];
    this.#add("via", [net, before, LAYERS.indexOf(lower), at.x, at.y]);
  }
  roundEnded(_round: number, conflicts: number): void {
    this.#add("conflicts", [conflicts]);
  }
  signals(steps: readonly (readonly SignalChange[])[]): void {
    steps.forEach((changes, i) => {
      this.#add("step", [i + 1]);
      for (const { net, value, level } of changes) this.#add("signal", [net, value, level]);
    });
  }

  finish(): EventLog {
    return this.#recorder.finish();
  }
}

/** Everything that was true after some number of events. */
export interface Moment {
  /** By gate ID, or -1 for a gate that is not placed yet. */
  readonly site: Int32Array;
  readonly row: Int32Array;
  /** By net ID: the event of its last piece of metal, or -1. */
  readonly path: Int32Array;
  /** By net ID: 0, 1, or -1 for a net that has no value yet. */
  readonly value: Int32Array;
  readonly stage: Stage;
  readonly estimate: Nm;
  readonly temperature: Nm;
  /** How many moves were kept so far. */
  readonly moves: number;
  /** The current routing round, and how many places several nets shared at the end of the last one. */
  readonly round: number;
  readonly conflicts: number;
  /** How many sets of input values have been applied. */
  readonly step: number;
}

/** A piece of metal, with the number of the event that drew it. */
export type Piece = { readonly event: number; readonly net: NetId } & (
  { readonly wire: Wire } | { readonly via: Via }
);

export interface NamedEvent {
  readonly index: number;
  readonly name: EventName;
  readonly values: Int32Array;
}

/** Plays a recorded build. "Time t" means after t events, so time 0 is the start. */
export class ChipReplay {
  /** The recorded stages. Each one ends where the next one starts. */
  readonly stages: readonly { stage: Stage; start: number; end: number }[];
  readonly #log: EventLog;
  readonly #map: StateMap;
  readonly #player: Player;

  constructor(design: Design, log: EventLog) {
    this.#map = new StateMap(design);
    if (log.stateSize !== this.#map.size) {
      throw new Error(`This recording belongs to another design than ${design.name}.`);
    }
    this.#log = log;
    this.#player = new Player(log, (state, event) => {
      this.#map.apply(state, event);
    });
    const starts = [...log.kinds.keys()].filter((index) => log.kinds[index] === KIND.stage);
    this.stages = starts.map((start, i) => ({
      stage: STAGES[log.values[log.starts[start]]],
      start,
      end: starts[i + 1] ?? log.eventCount,
    }));
  }

  /** The number of events, which is also the last time. */
  get length(): number {
    return this.#player.length;
  }

  momentAt(time: number): Moment {
    const state = this.#player.stateAt(time);
    const [stage, estimate, temperature, moves, round, conflicts, step] = this.#map.counters(state);
    return {
      site: this.#map.sites(state),
      row: this.#map.rows(state),
      path: this.#map.paths(state),
      value: this.#map.values(state),
      stage: STAGES[stage],
      ...{ estimate, temperature, moves, round, conflicts, step },
    };
  }

  /** The event that led to `time`. There is none for time 0. */
  eventAt(time: number): NamedEvent {
    const index = time - 1;
    if (!Number.isInteger(time) || index < 0 || index >= this.length) {
      throw new RangeError(`There is no event at time ${time}.`);
    }
    const { kinds, starts, values } = this.#log;
    const own = values.slice(starts[index], starts[index + 1]);
    return { index, name: NAMES[kinds[index]], values: own };
  }

  /** The piece of metal that was drawn in the step that led to `time`, if there was one. */
  pieceAt(time: number): Piece | undefined {
    const { index: event, name, values } = this.eventAt(time);
    if (name !== "wire" && name !== "via") return undefined;
    const net = values[0] as NetId;
    const layer = LAYERS[values[2]];
    const from = { x: values[3], y: values[4] };
    if (name === "via") return { event, net, via: { lower: layer as Via["lower"], at: from } };
    const to = { x: values[5], y: values[6] };
    return { event, net, wire: { layer: layer as Wire["layer"], from, to } };
  }

  /** The metal of a net at some moment, in the order in which it was drawn. */
  piecesOf({ path }: Moment, net: NetId): Piece[] {
    const pieces: Piece[] = [];
    // Each piece names the event of the one before it, and the first one names -1.
    for (let event = path[net]; event !== -1; event = this.eventAt(event + 1).values[1]) {
      pieces.push(this.pieceAt(event + 1)!);
    }
    return pieces.reverse();
  }
}
