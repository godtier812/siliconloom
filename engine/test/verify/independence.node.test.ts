/**
 * The checker must not trust the stages it checks, so it may not share code with them. This reads the
 * imports of its files. The linter cannot do it, because every engine file has the same lint rules.
 */
import { globSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import ts from "typescript";
import { expect, test } from "vitest";

const source = resolve(import.meta.dirname, "../../src");

/** The files that a file imports, as paths inside engine/src. */
const importsOf = (file: string) =>
  ts
    .preProcessFile(readFileSync(resolve(source, file), "utf8"))
    .importedFiles.map(({ fileName }) =>
      relative(source, resolve(source, dirname(file), fileName)).replaceAll("\\", "/"),
    );

test("the checker imports only its own files and the plain data types", () => {
  const files = globSync("verify/**/*.ts", { cwd: source });
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    for (const path of importsOf(file)) {
      expect(path, `imported by ${file}`).toMatch(/^(verify\/.*|core\/types\.ts)$/);
    }
  }
});

test("the file with the data types imports nothing, so nothing else comes in through it", () => {
  expect(importsOf("core/types.ts")).toEqual([]);
});

test("this test would notice a forbidden import", () => {
  expect(importsOf("simulate/logic.ts")).toContain("core/design.ts");
});
