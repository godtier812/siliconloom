/// <reference types="vite/types/importMeta.d.ts" />
import { expect, test } from "vitest";
import { type ToyHashes, toyResults } from "./toy-results.ts";

// A plain import would stop the whole file while the owner has not saved any results yet.
const files = import.meta.glob<Record<string, string | ToyHashes>>("../expected/toy-results.json", {
  eager: true,
  import: "default",
});

test("toy: every seed gives exactly the saved hashes", () => {
  const saved = Object.values(files).at(0);
  expect(
    saved,
    'No toy results are saved yet. The owner saves them with: pnpm expected:update --reason "..."',
  ).toBeDefined();
  expect({ about: saved!["about"], ...toyResults() }).toEqual(saved);
});
