/** Builds a chip: runs all stages one after another and returns the result, its checks and its hash. */
import { readDesign } from "../core/design.ts";
import { EngineError } from "../core/errors.ts";
import type { EventLog } from "../core/eventlog.ts";
import { readFactory } from "../core/factory.ts";
import { hashOf } from "../core/hash.ts";
import type { CheckResult, Factory, Layout, Nm } from "../core/types.ts";
import { makeFloorplan } from "../floorplan/floorplan.ts";
import { estimateOf } from "../place/estimate.ts";
import { placedGates, placeGates } from "../place/place.ts";
import { routeNets } from "../route/route.ts";
import { type SignalChange, signalChanges } from "../simulate/logic.ts";
import { checkLayout } from "../verify/check.ts";
import { ChipRecorder, type Stage } from "./recording.ts";

export interface BuildOptions {
  /** The contents of a design file and of the factory data. Both are checked first. */
  readonly design: unknown;
  readonly factory: unknown;
  /** The same seed always gives the same chip. */
  readonly seed: number;
  /** Whether to record what happened. This never changes the result. */
  readonly record?: boolean;
  /** Values for the input ports, one set after another. Only the recording shows what they cause. */
  readonly signals?: readonly (readonly number[])[];
  /** Called after each stage. The engine knows no clock, so whoever wants to measure does it here. */
  readonly onStage?: (finished: Stage) => void;
}

export interface ChipStats {
  /** The wire estimate that the placer reached. */
  readonly estimate: Nm;
  /** All wires together, measured along their middle lines. */
  readonly wireLength: Nm;
  /** Connections between two metal layers. */
  readonly vias: number;
  /** Connections from met1 down to the pins of the gates. */
  readonly contacts: number;
  /** How many rounds the router needed. */
  readonly rounds: number;
}

export interface ChipResult {
  readonly layout: Layout;
  readonly checks: readonly CheckResult[];
  readonly stats: ChipStats;
  readonly hash: string;
  readonly log: EventLog | undefined;
}

export function buildChip(options: BuildOptions): ChipResult {
  const { seed, signals = [], onStage } = options;
  if (!Number.isSafeInteger(seed) || seed < 0) {
    throw new EngineError(
      "bad-data",
      `seed should be a whole number from 0 to 2^53 - 1, but it is ${seed}.`,
    );
  }
  const factory = readFactory(options.factory);
  const design = readDesign(options.design, factory);
  onStage?.("read");

  const recorder = options.record === true ? new ChipRecorder(design) : undefined;
  const run = <T>(stage: Stage, work: () => T): T => {
    recorder?.stageStarted(stage);
    const result = work();
    onStage?.(stage);
    return result;
  };

  const floorplan = run("floorplan", () => makeFloorplan(design, factory));
  const placement = run("place", () => placeGates({ design, factory, floorplan, seed }, recorder));
  const gates = placedGates(design, factory, floorplan, placement);
  const { routes, rounds } = run("route", () =>
    routeNets({ design, factory, floorplan, gates }, recorder),
  );
  const layout = { design, floorplan, gates, routes };
  const checks = run("check", () => checkLayout(layout, factory));
  run("signals", () => recorder?.signals(signalsThrough(layout, checks, factory, signals)));

  const wires = routes.flatMap((route) => route.wires);
  const vias = routes.flatMap((route) => route.vias);
  const contacts = vias.filter(({ lower }) => lower === "li1").length;
  const stats = {
    estimate: estimateOf(design, factory, floorplan, placement),
    // Every wire runs along one axis, so one of the two differences is 0.
    wireLength: wires.reduce(
      (sum, { from, to }) => sum + Math.abs(to.x - from.x) + Math.abs(to.y - from.y),
      0,
    ),
    vias: vias.length - contacts,
    contacts,
    rounds,
  };
  const chip = { layout, checks, stats };
  return { ...chip, hash: hashOfChip(chip), log: recorder?.finish() };
}

/**
 * The signals in a finished chip. They are worked out from the gates and nets of its design. That says
 * something about the chip only if the checks have found that its metal joins exactly these. So if any check
 * failed, no signals run.
 */
export function signalsThrough(
  { design }: Layout,
  checks: readonly CheckResult[],
  factory: Factory,
  sets: readonly (readonly number[])[],
): SignalChange[][] {
  if (checks.some(({ status }) => status === "failed")) return [];
  return signalChanges(design, factory, sets);
}

/**
 * The fingerprint of a chip: the name of its design, its floorplan, the place of every gate, all metal,
 * the outcome of every check, and the numbers about it. It leaves out the seed, because two seeds should
 * only give two hashes if they give two chips, and the wording of the checks.
 */
export function hashOfChip({ layout, checks, stats }: Omit<ChipResult, "hash" | "log">): string {
  const { design, floorplan, gates, routes } = layout;
  const outcomes = checks.map(({ id, status }) => ({ id, status }));
  return hashOf({ design: design.name, floorplan, gates, routes, checks: outcomes, stats });
}
