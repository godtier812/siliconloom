/**
 * Tests the guards, not the engine: bad engine code must be refused, and good code must pass.
 * Files named *.node.test.ts need Node, so they will not run in browsers.
 */
import { globSync } from "node:fs";
import { resolve } from "node:path";
import { ESLint } from "eslint";
import ts from "typescript";
import { describe, expect, test } from "vitest";

const root = resolve(import.meta.dirname, "../..");
const engineFile = resolve(root, "engine/src/index.ts");

const eslint = new ESLint({ cwd: root });

/** Lints `code` as if it were the engine file `path`, and returns the messages. */
async function lint(code: string, path = "engine/src/index.ts"): Promise<string[]> {
  const results = await eslint.lintText(code, { filePath: resolve(root, path) });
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

// A rule for engine/src/*.ts would miss every folder, so each case also runs inside one.
describe.each(["engine/src/index.ts", "engine/src/core/math.ts"])("as %s, the linter", (path) => {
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
    ["the clock in Intl", 'export const x = new Intl.DateTimeFormat("en").format();'],
    ["the order of a language", 'export const x = "a".localeCompare("B");'],
    ["the same in brackets", 'export const x = "a"["localeCompare"]("B");'],
    ["a number written for a language", "export const x = (1234.5).toLocaleString();"],
    ["capitals of a language", 'export const x = "i".toLocaleUpperCase();'],
    ["eval", 'export const x = eval("Math.random()") as number;'],
    ["eval under another name", 'const run = eval;\nexport const x = run("1") as number;'],
    ["a package", 'import { build } from "vite";\nexport const x = build;'],
    ["a type from a package", 'import type { Plugin } from "vite";\nexport type P = Plugin;'],
    ["a type from a package, inside a type", 'export type P = import("vite").Plugin;'],
    [
      "a file from outside",
      'import { fit } from "../../../web/src/toy/draw.ts";\nfit(0, 0, 0, 0);',
    ],
    ["a file passed on from outside", 'export { fit } from "../../../web/src/toy/draw.ts";'],
    ["everything from outside", 'export * from "../../../web/src/toy/draw.ts";'],
    ["a file loaded later", 'export const x = import("../../../web/src/toy/draw.ts");'],
    ["a file whose name is computed", "export const load = (name: string) => import(name);"],
    ["a neighbor with a similar name", 'export * from "../../src-old/math.ts";'],
    [
      "a comment that switches rules off",
      "// eslint-disable-next-line\nexport const x = Math.random();",
    ],
  ])("refuses %s", async (_name, code) => {
    expect(await lint(code, path)).toContainEqual(expect.stringContaining("engine/"));
  });
});

test("the linter refuses test code in the engine", async () => {
  const code = 'export { toBits } from "../test/core/math-errors.ts";';
  expect(await lint(code)).toContainEqual(expect.stringContaining("engine/"));
});

test("the linter refuses every function of Math that the standard leaves inexact", async () => {
  // The exact ones, from the text of the JavaScript standard. Anything else counts as inexact.
  const exact = /^(abs|ceil|clz32|floor|fround|imul|max|min|round|sign|sqrt|trunc)$/;
  const inexact = Object.getOwnPropertyNames(Math).filter(
    (name) => typeof Reflect.get(Math, name) === "function" && !exact.test(name),
  );
  expect(inexact).toEqual(
    expect.arrayContaining(["tan", "atan2", "cbrt", "expm1", "log2", "tanh"]),
  );
  for (const name of inexact) {
    expect(await lint(`export const f = Math.${name};`), name).toContainEqual(
      expect.stringContaining("engine/"),
    );
  }
});

test("every engine file has the same lint rules", async () => {
  const files = globSync("engine/src/**/*.ts", { cwd: root });
  expect(files.length).toBeGreaterThanOrEqual(6);
  const settings = async (path: string) => {
    const config = (await eslint.calculateConfigForFile(resolve(root, path))) as {
      rules: object;
      linterOptions: object;
    };
    return { rules: config.rules, linterOptions: config.linterOptions };
  };
  const expected = await settings("engine/src/index.ts");
  for (const file of files) expect(await settings(file), file).toEqual(expected);
});

test("the linter accepts exact math", async () => {
  const code = `
    export const area = (w: number, h: number): number => Math.max(0, w) * Math.abs(h);
    export const root = (n: number): number => Math.sqrt(n) + Math.floor(n) + Math.PI;
    export const mix = (a: number, b: number): number => Math.imul(a, b) >>> 0;
  `;
  expect(await lint(code)).toEqual([]);
});

test("the linter accepts imports from inside the engine", async () => {
  expect(await lint('export { exp } from "./core/math.ts";')).toEqual([]);
  const code = 'export { runToy } from "../toy/settling-dots.ts";\nexport * from "./random.ts";';
  expect(await lint(code, "engine/src/core/math.ts")).toEqual([]);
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

describe("the type checker tells IDs apart", () => {
  const check = (line: string) =>
    typeCheck(
      `import { type GateId, gateId, type Net, type NetId, netId } from "./core/types.ts";
       export type Used = GateId | Net | NetId;
       export const made = [gateId(0), netId(0)];
       ${line}`,
    );

  test.each([
    ["a gate ID as a net ID", "export const net: NetId = gateId(3);"],
    ["a net ID as a gate ID", "export const gate: GateId = netId(3);"],
    ["a plain number as a net ID", "export const net: NetId = 3;"],
    [
      "a gate ID where a net's ID is asked for",
      "export const f = (nets: Map<NetId, Net>) => nets.get(gateId(3));",
    ],
  ])("it refuses %s", (_name, line) => {
    expect(check(line)).toEqual([expect.stringContaining("is not assignable")]);
  });

  test("the right ID passes, and an ID still works as a position in a list", () => {
    expect(check("export const net = (nets: readonly Net[], id: NetId): Net => nets[id];")).toEqual(
      [],
    );
  });
});
