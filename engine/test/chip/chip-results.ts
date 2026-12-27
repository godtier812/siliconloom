/** The chips that must come out exactly the same everywhere, by their hashes. */
import adder4 from "../../../designs/adder4.json" with { type: "json" };
import mult8 from "../../../designs/mult8.json" with { type: "json" };
import shown from "../../../designs/shown.json" with { type: "json" };
import sky130 from "../../../pdk/sky130/sky130.json" with { type: "json" };
import { buildChip } from "../../src/chip/build.ts";

const FILES = { adder4, mult8 };
type DesignName = keyof typeof FILES;

/** The adder for seeds 1 to 100, and the multiplier for the seed of the opening shot. */
export const CHIP_SEEDS: Record<DesignName, number[]> = {
  adder4: Array.from({ length: 100 }, (_, i) => i + 1),
  mult8: [shown.opening.seed],
};

/** For each design, the hash of each chip, by "seed 1" and so on. */
export type ChipHashes = Record<DesignName, Record<string, string>>;

export function chipHash(design: DesignName, seed: number): string {
  return buildChip({ design: FILES[design], factory: sky130, seed }).hash;
}

/** All of them. This takes a few seconds, so the tests build the chips in groups instead. */
export function chipResults(): ChipHashes {
  const ofDesign = (design: DesignName) =>
    Object.fromEntries(CHIP_SEEDS[design].map((seed) => [`seed ${seed}`, chipHash(design, seed)]));
  return { adder4: ofDesign("adder4"), mult8: ofDesign("mult8") };
}
