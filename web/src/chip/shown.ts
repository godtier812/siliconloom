/**
 * Builds the chips that a page shows without the visitor's device having to build them. This runs when the
 * site is built.
 */
import { buildChip, type ChipResult, inputBits, readDesign } from "@siliconloom/engine";
import adder4 from "../../../designs/adder4.json" with { type: "json" };
import mult8 from "../../../designs/mult8.json" with { type: "json" };
import shown from "../../../designs/shown.json" with { type: "json" };
import saved from "../../../engine/test/expected/chip-results.json" with { type: "json" };
import sky130 from "../../../pdk/sky130/sky130.json" with { type: "json" };
import { factory } from "./factory.ts";

const DESIGNS = { adder4, mult8 };

/** A chip with its recording, chosen by its use in designs/shown.json. */
export function shownChip(use: "studio" | "opening"): ChipResult {
  const { seed, inputs } = shown[use];
  const name = shown[use].design as keyof typeof DESIGNS;
  const design = readDesign(DESIGNS[name], factory);
  const signals = inputs.map((numbers) => inputBits(design, numbers));
  const chip = buildChip({ design: DESIGNS[name], factory: sky130, seed, record: true, signals });
  // A page must never show a chip that the tests do not know.
  const expected = (saved[name] as Record<string, string | undefined>)[`seed ${seed}`];
  if (chip.hash !== expected) {
    throw new Error(
      `${name} with seed ${seed} differs from the saved chip, so the site stops here.`,
    );
  }
  return chip;
}
