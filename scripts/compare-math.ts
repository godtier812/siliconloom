/**
 * Counts how often the built-in Math functions differ between Node and the three test browsers,
 * over the same inputs as the saved math results. The engine never uses these built-in functions.
 */
import { chromium, firefox, webkit } from "playwright";
import { type FunctionName, fromBits, names, toBits } from "../engine/test/core/math-errors.ts";
import { inputs } from "../engine/test/core/math-results.ts";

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

for (const name of names) {
  const node = inNode[name];
  const i = node.findIndex((bits, i) => browsers.some(([, results]) => results[name][i] !== bits));
  if (i < 0) continue;
  console.log(`First difference: Math.${name}(${fromBits(allInputs[name][i])})`);
  for (const [place, results] of [["node", inNode] as const, ...browsers])
    console.log(`  ${results[name][i]}  ${fromBits(results[name][i])}  ${place}`);
}
