/**
 * Tests the guards, not the engine: bad engine code must be refused, and good code must pass.
 * Files named *.node.test.ts need Node, so they will not run in browsers.
 */
import { resolve } from "node:path";
import { ESLint } from "eslint";
import ts from "typescript";
import { describe, expect, test } from "vitest";

const root = resolve(import.meta.dirname, "../..");
const engineFile = resolve(root, "engine/src/index.ts");

const eslint = new ESLint({ cwd: root });

/** Lints `code` as if it were an engine file, and returns the messages. */
async function lint(code: string): Promise<string[]> {
  const results = await eslint.lintText(code, { filePath: engineFile });
  return results.flatMap((result) =>
    result.messages.map((m) => `${m.ruleId ?? "error"}: ${m.message}`),
  );
}

/** Type-checks `code` as if it were an engine file, and returns the messages. */
function typeCheck(code: string): string[] {
  const configPath = resolve(root, "engine/src/tsconfig.json");
  const config = ts.parseJsonConfigFileContent(
    ts.readConfigFile(configPath, (path) => ts.sys.readFile(path)).config,
    ts.sys,
    resolve(root, "engine/src"),
  );
  const host = ts.createCompilerHost(config.options);
  const readFile = host.getSourceFile.bind(host);
  host.getSourceFile = (name, version) =>
    resolve(name) === engineFile
      ? ts.createSourceFile(name, code, version)
      : readFile(name, version);
  const program = ts.createProgram([engineFile], config.options, host);
  return ts
    .getPreEmitDiagnostics(program)
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
}

describe("the linter refuses results that could differ between runs or browsers", () => {
  test.each([
    ["Math.random", "export const x = Math.random();"],
    ["Math.random in brackets", 'export const x = Math["random"]();'],
    ["Math.random by destructuring", "const { random } = Math;\nexport const x = random();"],
    ["Math under another name", "const M = Math;\nexport const x = M.random();"],
    ["Math through globalThis", "export const x = globalThis.Math.random();"],
    ["Math.exp", "export const x = Math.exp(1);"],
    ["Math.log", "export const x = Math.log(2);"],
    ["Math.sin", "export const x = Math.sin(1);"],
    ["Math.cos", "export const x = Math.cos(1);"],
    ["Math.pow", "export const x = Math.pow(2, 0.5);"],
    ["Math.hypot", "export const x = Math.hypot(1, 2);"],
    ["the ** operator", "export const square = (n: number): number => n ** 2;"],
    ["the **= operator", "export let x = 3;\nx **= 2;"],
    ["Date.now", "export const x = Date.now();"],
    ["new Date", "export const x = new Date().getTime();"],
    ["performance.now", "export const x = performance.now();"],
    [
      "a comment that switches rules off",
      "// eslint-disable-next-line\nexport const x = Math.random();",
    ],
  ])("%s", async (_name, code) => {
    expect(await lint(code)).toContainEqual(expect.stringContaining("engine/"));
  });
});

test("the linter accepts exact math", async () => {
  const code = `
    export const area = (w: number, h: number): number => Math.max(0, w) * Math.abs(h);
    export const root = (n: number): number => Math.sqrt(n) + Math.floor(n) + Math.PI;
    export const mix = (a: number, b: number): number => Math.imul(a, b) >>> 0;
  `;
  expect(await lint(code)).toEqual([]);
});

describe("the type checker keeps the engine away from the page", () => {
  test.each([
    ["the page", 'document.title = "x";', "document"],
    ["a timer", "setTimeout(() => 1, 1);", "setTimeout"],
    ["a file", 'import { readFileSync } from "node:fs";\nreadFileSync("x");', "node:fs"],
    ["the console", 'console.log("x");', "console"],
  ])("%s", (_name, code, word) => {
    expect(typeCheck(code)).toContainEqual(expect.stringContaining(word));
  });

  test("plain engine code passes", () => {
    expect(typeCheck("export const twice = (n: number): number => n * 2;")).toEqual([]);
  });
});
