/** Builds one chip and keeps only what the wall of the results page shows. This runs in a worker. */
import {
  buildChip,
  ChipReplay,
  type CheckResult,
  type ChipResult,
  type ErrorReport,
  type Nm,
  reportOf,
} from "@siliconloom/engine";
import adder4 from "../../../designs/adder4.json" with { type: "json" };
import mult8 from "../../../designs/mult8.json" with { type: "json" };
import sky130 from "../../../pdk/sky130/sky130.json" with { type: "json" };
import { factory } from "../chip/factory.ts";

const DESIGNS = { adder4, mult8 };
const LAYERS = ["met1", "met2", "met3", "met4"];

/** From the page to a worker. */
export interface WallOrder {
  readonly design: keyof typeof DESIGNS;
  readonly seed: number;
}

export interface SmallChip extends WallOrder {
  readonly hash: string;
  /** How long the build took on this device. */
  readonly milliseconds: number;
  /** The wire estimate with all gates at random places, and with the gates placed. */
  readonly atRandom: Nm;
  readonly placed: Nm;
  /** The length of all wires, and the number of vias between two layers of metal. */
  readonly wire: Nm;
  readonly vias: number;
  /** How many checks came out this way. */
  readonly checks: Readonly<Record<CheckResult["status"], number>>;
  readonly width: Nm;
  readonly height: Nm;
  /** For each gate: the lower left corner and the width. One long list is quick to hand over. */
  readonly gates: Int32Array;
  /** For each wire: its layer, 0 for met1 and so on, and both ends. */
  readonly wires: Int32Array;
}

/** From a worker to the page. */
export type WallNews =
  | { readonly kind: "chip"; readonly chip: SmallChip }
  | { readonly kind: "failed"; readonly order: WallOrder; readonly report: ErrorReport };

export interface Surroundings {
  /** The time in milliseconds. The engine has no clock. */
  readonly clock: () => number;
  readonly tell: (news: WallNews, transfer?: Transferable[]) => void;
  readonly build?: typeof buildChip;
}

export function buildSmall(order: WallOrder, surroundings: Surroundings): void {
  const { clock, tell, build = buildChip } = surroundings;
  try {
    const start = clock();
    const { design, seed } = order;
    const real = build({ design: DESIGNS[design], factory: sky130, seed, record: true });
    const chip = smallOf(order, real, clock() - start);
    tell({ kind: "chip", chip }, [chip.gates.buffer, chip.wires.buffer] as ArrayBuffer[]);
  } catch (error) {
    tell({ kind: "failed", order, report: reportOf(error) });
  }
}

function smallOf(order: WallOrder, chip: ChipResult, milliseconds: number): SmallChip {
  const { layout, stats, checks, hash } = chip;
  const count = (status: CheckResult["status"]) =>
    checks.filter((check) => check.status === status).length;
  return {
    ...order,
    hash,
    milliseconds,
    atRandom: estimateAtRandom(chip),
    placed: stats.estimate,
    wire: stats.wireLength,
    vias: stats.vias,
    checks: { passed: count("passed"), failed: count("failed"), "not run": count("not run") },
    width: layout.floorplan.core.x2,
    height: layout.floorplan.core.y2,
    gates: Int32Array.from(
      layout.gates.flatMap(({ x, y, cell }) => [x, y, factory.cells[cell].width]),
    ),
    wires: Int32Array.from(
      layout.routes.flatMap(({ wires }) =>
        wires.flatMap(({ layer, from, to }) => [
          LAYERS.indexOf(layer),
          ...[from.x, from.y, to.x, to.y],
        ]),
      ),
    ),
  };
}

/** The recording notes the estimate with each temperature. The first one comes right after the random start. */
function estimateAtRandom({ layout, log }: ChipResult): Nm {
  const replay = new ChipReplay(layout.design, log!);
  for (let step = 1; step <= replay.length; step++) {
    const { name, values } = replay.eventAt(step);
    if (name === "cool") return values[1];
  }
  throw new Error("This recording has no placing.");
}
