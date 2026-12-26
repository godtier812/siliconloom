import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { sha256 } from "../../src/core/hash.ts";
import { RandomStream } from "../../src/core/random.ts";

test("SHA-256 agrees with Node's own version for every length from 0 to 300 and some long ones", () => {
  const stream = new RandomStream(1, "test.hash");
  const lengths = [...Array.from({ length: 301 }, (_, i) => i), 1000, 4096, 65_537, 300_000];
  for (const length of lengths) {
    const bytes = Uint8Array.from({ length }, () => stream.below(256));
    expect(sha256(bytes), `${length} bytes`).toBe(createHash("sha256").update(bytes).digest("hex"));
  }
});
