/**
 * What the pages show about a chip at any moment. Everything comes from its recording and its result.
 * Nothing here draws or touches the page.
 */
import {
  ChipReplay,
  type ChipResult,
  type MetalLayer,
  type Moment,
  type Nm,
  type Piece,
  type Point,
  type Stage,
} from "@siliconloom/engine";
import { StageTrack } from "../player/track.ts";
import { factory } from "./factory.ts";

/** How long each stage takes at normal speed. The numbers of steps would give very uneven parts. */
const SECONDS: Record<Stage, number> = {
  read: 0,
  floorplan: 1.2,
  place: 6,
  route: 5.5,
  check: 1.2,
  signals: 3,
};

export const LAYERS = ["met1", "met2", "met3", "met4"] as const;

/** A place that several nets use at the same time. */
export interface Conflict {
  readonly layer: MetalLayer;
  readonly at: Point;
}

export interface Metal {
  /** All pieces of all nets, net by net. */
  readonly pieces: readonly Piece[];
  /** The length of all wires on each layer. */
  readonly lengths: Readonly<Record<MetalLayer, Nm>>;
  readonly conflicts: readonly Conflict[];
}

/** "20 nets have", "1 net has" */
const counted = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;
export const inMicrometers = (nm: Nm, digits = 1) => (nm / 1000).toFixed(digits);

/** The points of the routing grid from one end of a wire to the other. */
function gridPoints(from: Point, to: Point): Point[] {
  const { x, y } = factory.grid;
  const steps = Math.abs(to.x - from.x) / x.step + Math.abs(to.y - from.y) / y.step;
  return Array.from({ length: steps + 1 }, (_, i) => ({
    x: from.x + Math.sign(to.x - from.x) * i * x.step,
    y: from.y + Math.sign(to.y - from.y) * i * y.step,
  }));
}

export class ChipRun {
  readonly chip: ChipResult;
  readonly replay: ChipReplay;
  readonly track: StageTrack;

  constructor(chip: ChipResult) {
    if (chip.log === undefined) throw new Error("This chip has no recording.");
    this.chip = chip;
    this.replay = new ChipReplay(chip.layout.design, chip.log);
    this.track = new StageTrack(
      this.replay.stages.map(({ stage, start, end }) => ({ start, end, seconds: SECONDS[stage] })),
    );
  }

  /** Whether no check failed. Only then does a simulation of the design say something about the chip. */
  get isSound(): boolean {
    return this.chip.checks.every(({ status }) => status !== "failed");
  }

  metalAt(step: number): Metal {
    const moment = this.replay.momentAt(step);
    const pieces: Piece[] = [];
    const lengths = { met1: 0, met2: 0, met3: 0, met4: 0 };
    const users = new Map<string, Conflict & { nets: number }>();
    for (const { id } of this.chip.layout.design.nets) {
      const seen = new Set<string>(); // a net may use a place more than once
      const use = (layer: MetalLayer, at: Point) => {
        const key = `${layer} ${at.x} ${at.y}`;
        if (seen.has(key)) return;
        seen.add(key);
        users.set(key, { layer, at, nets: (users.get(key)?.nets ?? 0) + 1 });
      };
      for (const piece of this.replay.piecesOf(moment, id)) {
        pieces.push(piece);
        if ("via" in piece) {
          const { lower, at } = piece.via;
          if (lower !== "li1") use(lower, at);
          use(lower === "li1" ? "met1" : LAYERS[LAYERS.indexOf(lower) + 1], at);
          continue;
        }
        const { layer, from, to } = piece.wire;
        lengths[layer] += Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
        for (const at of gridPoints(from, to)) use(layer, at);
      }
    }
    const conflicts = [...users.values()]
      .filter(({ nets }) => nets > 1)
      .map(({ layer, at }) => ({ layer, at }));
    return { pieces, lengths, conflicts };
  }

  /** One sentence about a step. Screen readers get it, and the page shows it too. */
  describe(step: number): string {
    if (step === 0) return "Nothing has happened yet.";
    const moment = this.replay.momentAt(step);
    const { name, values } = this.replay.eventAt(step);
    const { design, floorplan } = this.chip.layout;
    switch (moment.stage) {
      case "place":
        return this.#describePlacing(moment, name === "stage");
      case "route": {
        if (name === "stage") return "Routing starts.";
        const round = `Routing round ${moment.round}`;
        if (name === "conflicts") {
          return moment.conflicts === 0
            ? `${round} is over, without a conflict.`
            : `${round} is over, with ${counted(moment.conflicts, "conflict", "conflicts")} left.`;
        }
        const wired = moment.path.filter((event) => event !== -1).length;
        return `${round}. ${wired} of ${design.nets.length} nets ${wired === 1 ? "has" : "have"} metal.`;
      }
      case "check":
        return this.#describeChecks();
      case "signals": {
        if (!this.isSound) return "The check found a fault, so no signals run through this chip.";
        if (moment.step === 0) return "A simulation gives the chip its first input values.";
        const start = `Input values ${moment.step} of ${this.#inputSets()}`;
        return name === "signal"
          ? `${start}. Net ${design.nets[values[0]].name} turns to ${values[1]}.`
          : `${start} arrive.`;
      }
      default: {
        const { x2, y2 } = floorplan.core;
        return `The empty chip: ${floorplan.rows.length} rows, ${inMicrometers(x2, 2)} by ${inMicrometers(y2, 2)} µm.`;
      }
    }
  }

  #describePlacing({ site, moves, estimate }: Moment, isFirst: boolean): string {
    if (isFirst) return "Placing starts.";
    const down = site.filter((value) => value !== -1).length;
    if (estimate === 0) {
      return `${down} of ${site.length} gates ${down === 1 ? "is down, at a random place" : "are down, at random places"}.`;
    }
    return `${counted(moves, "move", "moves")} kept. Wire estimate ${inMicrometers(estimate)} µm.`;
  }

  #describeChecks(): string {
    const count = (status: string) =>
      this.chip.checks.filter((check) => check.status === status).length;
    const [failed, passed, notRun] = ["failed", "passed", "not run"].map(count);
    return failed === 0
      ? `${counted(passed, "check", "checks")} passed and ${notRun} did not run.`
      : `${counted(failed, "check", "checks")} failed, ${passed} passed and ${notRun} did not run.`;
  }

  #inputSets(): number {
    return this.replay.momentAt(this.replay.length).step;
  }
}
