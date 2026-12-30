import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { STACKED } from "../src/story/stacked.ts";

test("scripts and style sheets agree when a picture lies above its texts", () => {
  for (const name of ["story", "placement", "results", "about"]) {
    const path = new URL(`../src/styles/${name}.css`, import.meta.url);
    const css = readFileSync(path, "utf8").replaceAll(/\s+/g, " ");
    expect(css, name).toContain(`@media ${STACKED} {`);
    expect(css, name).not.toContain("@media (max-width: 900px) {");
  }
});
