/**
 * Builds the chips that the website shows, and writes their numbers to bench/results.json.
 *
 *   pnpm chips:measure
 *
 * For each design it measures one chip in detail, with the time of every stage, and sums up many other
 * seeds. Whatever nobody has measured yet is null, never 0. Only a person may run it, so that published
 * numbers never change by themselves.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { resolve } from "node:path";
import { buildChip, type ChipResult } from "../engine/src/chip/build.ts";
import { ChipReplay, type Stage } from "../engine/src/chip/recording.ts";
import { tidyJson } from "./tidy-json.ts";

const root = resolve(import.meta.dirname, "..");
const json = (path: string) => JSON.parse(readFileSync(resolve(root, path), "utf8")) as unknown;
const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

if (process.env["CI"] || process.env["GITHUB_ACTIONS"]) {
  console.error("Published numbers change only by hand, never in automation.");
  process.exit(1);
}
if (git("status", "--porcelain", "--", "engine/src", "designs", "pdk") !== "") {
  console.error(
    "Commit the engine, the designs and the factory data first. The numbers name a commit.",
  );
  process.exit(1);
}

const shown = json("designs/shown.json") as Record<
  "studio" | "opening",
  { design: string; seed: number }
>;
const factory = json("pdk/sky130/sky130.json");

/** Runs before the clock counts, so that Node has finished optimizing the code. */
const WARM_UPS = 3;
const PLANS = [
  { ...shown.studio, seeds: 100, timedRuns: 25 },
  { ...shown.opening, seeds: 20, timedRuns: 9 },
];

/** The lowest value, the middle one and the highest one. */
function spread(values: readonly number[]) {
  const sorted = values.toSorted((a, b) => a - b);
  const [left, right] = [Math.floor((sorted.length - 1) / 2), Math.ceil((sorted.length - 1) / 2)];
  return { low: sorted[0], median: (sorted[left] + sorted[right]) / 2, high: sorted.at(-1)! };
}

const micrometers = (nm: number) => nm / 1000;

/** The wire estimate once all gates have their random starting places, taken from the recording. */
function estimateAtStart({ layout, log }: ChipResult): number {
  const replay = new ChipReplay(layout.design, log!);
  for (let step = 1; step <= replay.length; step++) {
    if (replay.eventAt(step).name === "cool") return replay.momentAt(step).estimate;
  }
  throw new Error("This recording has no placing.");
}
const failedChecks = ({ checks }: ChipResult) =>
  checks.filter(({ status }) => status === "failed").length;

/** The time of each stage in milliseconds, over several runs, with three digits that mean something. */
function timesOf(design: unknown, seed: number, runs: number) {
  const times: Partial<Record<Stage | "total", number[]>> = {};
  for (let run = -WARM_UPS; run < runs; run++) {
    const start = performance.now();
    let last = start;
    const note = (name: Stage | "total", since: number) => {
      const now = performance.now();
      // Without input values, the last stage has nothing to do.
      if (run >= 0 && name !== "signals") (times[name] ??= []).push(now - since);
      last = now;
    };
    buildChip({ design, factory, seed, onStage: (stage) => note(stage, last) });
    note("total", start);
  }
  const rounded = (value: number) => Number(value.toPrecision(3));
  return Object.fromEntries(
    Object.entries(times).map(([name, all]) => {
      const { low, median, high } = spread(all);
      return [name, { low: rounded(low), median: rounded(median), high: rounded(high) }];
    }),
  );
}

function measure({ design: name, seed, seeds, timedRuns }: (typeof PLANS)[number]) {
  const design = json(`designs/${name}.json`);
  const chip = buildChip({ design, factory, seed, record: true });
  const { layout, checks, stats, hash } = chip;
  const { core } = layout.floorplan;
  // Only the numbers of each chip are kept. A hundred recordings would fill the memory.
  const others = Array.from({ length: seeds }, (_, i) => {
    const other = buildChip({ design, factory, seed: i + 1, record: true });
    return { ...other.stats, atStart: estimateAtStart(other), failed: failedChecks(other) };
  });
  const over = (value: (chip: (typeof others)[number]) => number) => spread(others.map(value));
  const lengths = (value: (chip: (typeof others)[number]) => number) => {
    const { low, median, high } = over(value); // in whole nm first, so that nothing is rounded
    return { low: micrometers(low), median: micrometers(median), high: micrometers(high) };
  };
  return {
    name,
    seed,
    hash,
    gates: layout.design.gates.length,
    nets: layout.design.nets.length,
    rows: layout.floorplan.rows.length,
    area_um2: (core.x2 * core.y2) / 1e6,
    wire_estimate_at_start_um: micrometers(estimateAtStart(chip)),
    wire_estimate_um: micrometers(stats.estimate),
    wire_um: micrometers(stats.wireLength),
    vias: stats.vias,
    contacts: stats.contacts,
    routing_rounds: stats.rounds,
    critical_path_ns: null,
    checks: {
      equivalence: "not run",
      ...Object.fromEntries(checks.map(({ id, status }) => [id, status])),
    },
    runtime_runs: timedRuns,
    runtime_ms: timesOf(design, seed, timedRuns),
    seeds: {
      first: 1,
      last: seeds,
      with_a_failed_check: others.filter(({ failed }) => failed > 0).length,
      wire_estimate_at_start_um: lengths(({ atStart }) => atStart),
      wire_estimate_um: lengths(({ estimate }) => estimate),
      wire_um: lengths(({ wireLength }) => wireLength),
      vias: over(({ vias }) => vias),
      routing_rounds: over(({ rounds }) => rounds),
    },
    tools: { klayout: null, magic: null, netgen: null, opensta: null, openroad: null },
  };
}

const today = new Date();
const date = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
  .map((part) => String(part).padStart(2, "0"))
  .join("-");
const old = json("bench/results.json") as Record<string, unknown>;
const results = {
  ...old,
  schema: 1,
  about:
    "Numbers about the chips, written only by pnpm chips:measure. null means not measured yet.",
  commit: git("rev-parse", "--short", "HEAD"),
  date,
  machine: {
    cpu: cpus()[0].model,
    node: process.versions.node,
    os: `${process.platform} ${process.arch}`,
  },
  designs: PLANS.map(measure),
};
writeFileSync(resolve(root, "bench/results.json"), await tidyJson(results));

for (const { name, seed, wire_um, vias, runtime_ms, seeds } of results.designs) {
  const total = runtime_ms["total"];
  console.log(
    `${name}, seed ${seed}: ${wire_um} µm of wire, ${vias} vias, built in ${total.median} ms (${total.low} to ${total.high}).`,
  );
  console.log(
    `  Seeds ${seeds.first} to ${seeds.last}: median ${seeds.wire_um.median} µm of wire, ${seeds.with_a_failed_check} chips with a failed check.`,
  );
}
console.log("Saved the numbers in bench/results.json.");
