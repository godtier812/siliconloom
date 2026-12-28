/** The published numbers about the chips must belong to the engine as it is now. */
import { expect, test } from "vitest";
import adder4 from "../../../designs/adder4.json" with { type: "json" };
import mult8 from "../../../designs/mult8.json" with { type: "json" };
import shown from "../../../designs/shown.json" with { type: "json" };
import results from "../../../bench/results.json" with { type: "json" };
import sky130 from "../../../pdk/sky130/sky130.json" with { type: "json" };
import { buildChip } from "../../src/chip/build.ts";

// If this fails after a change of the engine, commit it and run "pnpm chips:measure".
test.each([
  ["the studio", shown.studio, adder4],
  ["the opening shot", shown.opening, mult8],
])(
  "bench/results.json describes the chip of %s",
  (_name, { design, seed }, file) => {
    const published = results.designs.find(({ name }) => name === design)!;
    const { layout, checks, stats, hash } = buildChip({ design: file, factory: sky130, seed });
    const { core, rows } = layout.floorplan;
    expect(published).toMatchObject({
      seed,
      hash,
      gates: layout.design.gates.length,
      nets: layout.design.nets.length,
      rows: rows.length,
      area_um2: (core.x2 * core.y2) / 1e6,
      wire_estimate_um: stats.estimate / 1000,
      wire_um: stats.wireLength / 1000,
      vias: stats.vias,
      contacts: stats.contacts,
      routing_rounds: stats.rounds,
      checks: Object.fromEntries(checks.map(({ id, status }) => [id, status])),
    });
    expect(published.seeds.with_a_failed_check).toBe(0);
  },
  30_000,
); // enough for a slow computer that runs three browsers

test("what nobody has measured is null, and never 0", () => {
  for (const { critical_path_ns, tools, checks } of results.designs) {
    expect(critical_path_ns).toBeNull();
    for (const tool of Object.values(tools)) expect(tool).toBeNull();
    for (const id of ["equivalence", "spacing", "drc", "lvs"] as const) {
      expect(checks[id]).toBe("not run");
    }
  }
});
