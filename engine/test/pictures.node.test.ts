/** The pictures for the README and for link previews have to show the current chip, and stay small. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "vitest";
import about from "../../docs/pictures/pictures.json" with { type: "json" };
import shown from "../../designs/shown.json" with { type: "json" };
import saved from "./expected/chip-results.json" with { type: "json" };

const root = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(resolve(root, path));

test("the pictures show the chip that the website shows", () => {
  const { design, seed } = shown.opening;
  expect(about.chip).toEqual({ design, seed, hash: saved.mult8[`seed ${seed}` as "seed 3"] });
});

describe.each(about.files)("$path", ({ path, sha256, width, height }) => {
  const bytes = read(path);

  test("is the file that pnpm pictures:make wrote", () => {
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(sha256);
  });

  test("has the size that it should have", () => {
    if (path.endsWith(".gif")) {
      expect(bytes.subarray(0, 6).toString("latin1")).toBe("GIF89a");
      expect([bytes.readUInt16LE(6), bytes.readUInt16LE(8)]).toEqual([width, height]);
      expect(bytes.length).toBeLessThan(5_000_000);
      // It plays again and again: this block says how often, and 0 means forever.
      const loop = bytes.indexOf(Buffer.from("NETSCAPE2.0", "latin1"));
      expect(loop).toBeGreaterThan(0);
      expect(bytes.readUInt16LE(loop + 13)).toBe(0);
    } else {
      expect(bytes.subarray(1, 4).toString("latin1")).toBe("PNG");
      expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([width, height]);
      expect([width, height]).toEqual([1280, 640]); // what GitHub asks for
      expect(bytes.length).toBeLessThan(1_000_000);
    }
  });
});

test("the README shows the moving picture, with words for those who cannot see it", () => {
  const readme = read("README.md").toString("utf8");
  expect(readme).toMatch(/!\[[^\]]{40,}\]\(docs\/pictures\/opening\.gif\)/);
});
