/**
 * Counts how often the built-in Math functions differ between Node and the three test browsers,
 * over the same inputs as the saved math results. The engine never uses these built-in functions.
 *
 * Writes the counts to bench/results.json, with the versions they belong to. The website reads them.
 * Only a person may run it, so that published numbers never change by themselves.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { chromium, firefox, webkit } from "playwright";
import { type FunctionName, fromBits, names, toBits } from "../engine/test/core/math-errors.ts";
import { inputs } from "../engine/test/core/math-results.ts";

if (process.env["CI"] || process.env["GITHUB_ACTIONS"]) {
  console.error("Published numbers change only by hand, never in automation.");
  process.exit(1);
}

/** Takes inputs and gives results as raw bits. Playwright sends this into each browser as text. */
function builtIn({ name, inputBits }: { name: FunctionName; inputBits: string[] }): string[] {
  const view = new DataView(new ArrayBuffer(8));
  return inputBits.map((bits) => {
    view.setBigUint64(0, BigInt(`0x${bits}`));
    view.setFloat64(0, Math[name](view.getFloat64(0)));
    return view.getBigUint64(0).toString(16).padStart(16, "0");
  });
}

type Results = Record<FunctionName, string[]>;

const allInputs = Object.fromEntries(
  names.map((name) => [name, inputs(name).map(toBits)]),
) as Results;

async function inBrowser(type: typeof chromium): Promise<[string, Results]> {
  const browser = await type.launch();
  try {
    const page = await browser.newPage();
    const results: Partial<Results> = {};
    for (const name of names)
      results[name] = await page.evaluate(builtIn, { name, inputBits: allInputs[name] });
    return [`${type.name()} ${browser.version()}`, results as Results];
  } finally {
    await browser.close();
  }
}

const inNode = Object.fromEntries(
  names.map((name) => [name, builtIn({ name, inputBits: allInputs[name] })]),
) as Results;
const browsers = await Promise.all([chromium, firefox, webkit].map(inBrowser));

console.log(`Built-in Math functions in node ${process.versions.node} and three browsers.`);
console.table(
  names.map((name) => {
    const node = inNode[name];
    const differs = (i: number) => browsers.some(([, results]) => results[name][i] !== node[i]);
    return {
      function: name,
      inputs: node.length,
      "not the same in all four": node.filter((_, i) => differs(i)).length,
      ...Object.fromEntries(
        browsers.map(([place, results]) => [
          `${place} differs from node`,
          node.filter((bits, i) => results[name][i] !== bits).length,
        ]),
      ),
    };
  }),
);

const versions = Object.fromEntries([
  ["node", process.versions.node],
  ...browsers.map(([place]) => place.split(" ")),
]) as Record<string, string>;
const functions = Object.fromEntries(
  names.map((name) => {
    const differs = (bits: string, i: number) =>
      browsers.some(([, results]) => results[name][i] !== bits);
    return [name, { inputs: inNode[name].length, different: inNode[name].filter(differs).length }];
  }),
);
const total = (key: "inputs" | "different") =>
  Object.values(functions).reduce((sum, counts) => sum + counts[key], 0);

const file = new URL("../bench/results.json", import.meta.url);
const others = existsSync(file)
  ? (JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>)
  : {};
const today = new Date();
const date = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
  .map((part) => String(part).padStart(2, "0"))
  .join("-");
const builtInMath = {
  about:
    "How many inputs do not give the same result in all of these places, for the built-in Math functions. Written only by pnpm math:compare.",
  date,
  machine: { os: process.platform, processor: process.arch },
  versions,
  inputs: total("inputs"),
  different: total("different"),
  functions,
};
writeFileSync(file, `${JSON.stringify({ ...others, schema: 1, builtInMath }, null, 2)}\n`);
console.log("Saved the counts in bench/results.json.");

for (const name of names) {
  const node = inNode[name];
  const i = node.findIndex((bits, i) => browsers.some(([, results]) => results[name][i] !== bits));
  if (i < 0) continue;
  console.log(`First difference: Math.${name}(${fromBits(allInputs[name][i])})`);
  for (const [place, results] of [["node", inNode] as const, ...browsers])
    console.log(`  ${results[name][i]}  ${fromBits(results[name][i])}  ${place}`);
}
