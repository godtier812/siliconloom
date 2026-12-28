/// <reference types="vite/types/importMeta.d.ts" />
import { expect, test } from "vitest";
import { CHIP_SEEDS, chipHash, type ChipHashes } from "./chip-results.ts";

// A plain import would stop the whole file while the owner has not saved any results yet.
const files = import.meta.glob<ChipHashes>("../expected/chip-results.json", {
  eager: true,
  import: "default",
});
const saved = Object.values(files).at(0);

test("the hashes of all chips are saved", () => {
  expect(
    saved,
    'No chips are saved yet. The owner saves them with: pnpm expected:update --reason "..."',
  ).toBeDefined();
  for (const [design, seeds] of Object.entries(CHIP_SEEDS)) {
    const names = seeds.map((seed) => `seed ${seed}`);
    expect(Object.keys(saved![design as keyof ChipHashes])).toEqual(names);
  }
});

// In groups, because one test may take 5 seconds at most. The test above fails if nothing is saved.
test.each(CHIP_SEEDS.adder4.filter((seed) => seed % 10 === 1))(
  "the adder is exactly the saved one, ten seeds from %i on",
  (first) => {
    for (let seed = first; seed < first + 10; seed++) {
      const hash = chipHash("adder4", seed);
      expect(hash, `seed ${seed}`).toBe(saved?.adder4[`seed ${seed}`] ?? hash);
    }
  },
);

test.each(CHIP_SEEDS.mult8)(
  "the multiplier is exactly the saved one, seed %i",
  (seed) => {
    const hash = chipHash("mult8", seed);
    expect(hash).toBe(saved?.mult8[`seed ${seed}`] ?? hash);
  },
  30_000,
); // enough for a slow computer that runs three browsers
