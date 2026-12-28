/** Tests the page about placement: its replay, its pictures, its code and its numbers. */
import { readFileSync } from "node:fs";
import { buildChip, readFactory } from "@siliconloom/engine";
import { expect, type Page, test } from "playwright/test";
import mult8 from "../../designs/mult8.json" with { type: "json" };
import sky130 from "../../pdk/sky130/sky130.json" with { type: "json" };
import { WireEstimate } from "../../engine/src/place/estimate.ts";
import results from "../../bench/results.json" with { type: "json" };
import { chipFor, playedTo, stageOf } from "./chip-played.ts";
import { goTo, openPage, problems } from "./open.ts";

const source = readFileSync(new URL("../../engine/src/place/place.ts", import.meta.url), "utf8");
const [adder, multiplier] = results.designs;
const write = (number: number) => number.toLocaleString("en-US");
const timeline = (page: Page) => page.getByRole("slider", { name: "Step of the placement" });
/** The page counts from the start of the stage, and the recording from the start of the build. */
const before = (seed: number) => stageOf(seed, "place").first - 1;
const stepsOf = (seed: number) => stageOf(seed, "place").last - before(seed);

async function openPaused(page: Page): Promise<void> {
  await openPage(page, "algorithms/placement/");
  await timeline(page).press("Home");
  await expect(page.locator("#step")).toHaveText(`Step 0 of ${write(stepsOf(1))}`);
}
async function jumpTo(page: Page, step: number): Promise<void> {
  await timeline(page).press("Home");
  for (let i = 0; i < Math.floor(step / 100); i++) await page.keyboard.press("PageUp");
  for (let i = 0; i < step % 100; i++) await page.keyboard.press("ArrowRight");
}

test.afterEach(({ page }) => {
  expect(problems.get(page) ?? []).toEqual([]);
});

test("the replay shows the numbers of the recording, read a second time", async ({ page }) => {
  await openPaused(page);
  await expect(page.locator("#there")).toHaveText("The empty chip.");
  await expect(page.locator("#estimate")).toHaveText("–");
  const last = stepsOf(1);
  const random = 22 + Math.floor(Math.random() * (last - 22));
  for (const step of [21, 22, 400, random, last]) {
    if (step === last) await timeline(page).press("End");
    else await jumpTo(page, step);
    await expect(page.locator("#step")).toHaveText(`Step ${write(step)} of ${write(last)}`);
    const { estimate, temperature, moves } = playedTo(1, before(1) + step);
    await expect(page.locator("#moves")).toHaveText(write(moves));
    if (step === 21) {
      // All gates are down, but the first temperature has not begun.
      await expect(page.locator("#there")).toHaveText("20 of 20 gates are down, at random places.");
      await expect(page.locator("#temperature")).toHaveText("–");
      continue;
    }
    await expect(page.locator("#estimate")).toHaveText(`${(estimate / 1000).toFixed(1)} µm`);
    const degrees = (temperature / 1000).toFixed(temperature < 1000 ? 2 : 1);
    await expect(page.locator("#temperature")).toHaveText(`${degrees} µm`);
    const chance = 100 * Math.exp(-5000 / temperature);
    await expect(page.locator("#chance")).toHaveText(
      chance < 1 ? "under 1%" : `${Math.round(chance)}%`,
    );
  }
  await expect(page.locator("#estimate")).toHaveText(`${adder.wire_estimate_um.toFixed(1)} µm`);
});

test("it plays by itself, and another seed gives another placement", async ({ page }) => {
  await openPage(page, "algorithms/placement/");
  await expect(page.locator("#play")).toHaveText("Pause");
  const box = page.getByRole("textbox", { name: "Seed" });
  await box.fill("7");
  await box.press("Enter");
  await expect(page.locator("#step")).toContainText(`of ${write(stepsOf(7))}`);
  await timeline(page).press("End");
  const { estimate } = chipFor(7).stats;
  await expect(page.locator("#estimate")).toHaveText(`${(estimate / 1000).toFixed(1)} µm`);

  await box.fill("seven");
  await box.press("Enter");
  await expect(page.locator("#seed-problem")).toContainText("The seed must be a whole number");
  await expect(page.locator("#step")).toContainText(`of ${write(stepsOf(7))}`);
});

test("the code on the page is the code in the file", async ({ page }) => {
  await goTo(page, "algorithms/placement/");
  const shown = await page.locator("pre code").innerText();
  const lines = shown.split("\n").map((line) => line.trim());
  expect(lines.length).toBeGreaterThan(25);
  const real = source.split("\n").map((line) => line.trim());
  // Every block has to appear in the file, line after line, without a gap.
  for (const block of shown.split(/\n\s*\n/)) {
    const part = block.split("\n").map((line) => line.trim());
    const starts = real.flatMap((line, i) => (line === part[0] ? [i] : []));
    const isThere = starts.some((start) => part.every((line, k) => real[start + k] === line));
    expect(isThere, block).toBe(true);
  }
  await expect(page.locator("pre")).toContainText("#isKept(nets");
});

test("the numbers in the math part are those of the code", async ({ page }) => {
  await goTo(page, "algorithms/placement/");
  const constant = (name: string) =>
    Number(new RegExp(`const ${name}.* = ([\\d_.]+);`).exec(source)![1].replaceAll("_", ""));
  const [hottest, coldest] = [constant("HOTTEST") / 1000, constant("COLDEST")];
  const text = (await page.locator("article").innerText()).replaceAll(/\s+/g, " ");
  expect(text).toContain(`Tk = ${hottest} µm · ${coldest}k / ${constant("STEPS") - 1}`);
  expect(text).toContain(`it falls in ${constant("STEPS")} steps`);
  expect(text).toContain(`tries ${write(constant("MOVES_PER_GATE"))} moves for each gate`);
  expect(text).toContain(
    `starts at ${hottest} µm and ends at ${Math.round(hottest * coldest * 1000)} nm`,
  );
  expect(text).toContain(`stays with ${Math.round(100 * Math.exp(-5 / hottest))}% probability`);
  // 1 × 2 × 3 × … × 20
  let orders = 1n;
  for (let i = 1n; i <= 20n; i++) orders *= i;
  expect(text).toContain(`can stand in ${orders.toLocaleString("en-US")} different orders`);
  const longer = Math.round(100 * (multiplier.wire_um / multiplier.wire_estimate_um - 1));
  expect(text).toContain(`In total, the wires are ${longer}% longer.`);
});

test("the formulas on the page are those that the code uses", async ({ page }) => {
  await goTo(page, "algorithms/placement/");
  const formulas = (await page.locator(".formula").allInnerTexts()).map((text) =>
    text.replaceAll(/\s+/g, " ").trim(),
  );
  expect(formulas).toEqual([
    "E = sum over all nets of (w + h)",
    "p = e−d / T",
    `Tk = 20 µm · 0.002k / 199`,
  ]);
  await expect(page.locator(".formula").nth(1).locator("sup")).toHaveText("−d / T");
  await expect(page.locator(".formula").nth(2).locator("sup")).toHaveText("k / 199");
  // The lines that they stand for. Whoever changes one of them has to change the page as well.
  // engine/test/place/acceptance.test.ts checks that the placer really behaves like this.
  expect(source).toContain("random.next() >= TWO_32 * exp(-longer / temperature)");
  expect(source).toContain("const temperature = HOTTEST * exp(progress * log(COLDEST));");
  expect(source).toContain("const progress = step / (STEPS - 1);");
  const estimate = readFileSync(
    new URL("../../engine/src/place/estimate.ts", import.meta.url),
    "utf8",
  );
  expect(estimate).toContain("return x2 - x1 + (y2 - y1);");
});

test("the page names the nets that make the wires longer than estimated", async ({ page }) => {
  await goTo(page, "algorithms/placement/");
  const factory = readFactory(sky130);
  const { layout } = buildChip({ design: mult8, factory: sky130, seed: 3 });
  const estimate = new WireEstimate(layout.design, factory, layout.floorplan);
  const places = {
    site: Int32Array.from(layout.gates, ({ x }) => x / 460),
    row: Int32Array.from(layout.gates, ({ y }) => y / 2720),
  };
  const sums = { many: 0, few: 0 };
  let count = 0;
  for (const { id, sinks } of layout.design.nets) {
    const drawn = layout.routes[id].wires.reduce(
      (sum, { from, to }) => sum + Math.abs(to.x - from.x + (to.y - from.y)),
      0,
    );
    sums[sinks.length > 2 ? "many" : "few"] += drawn - estimate.ofNet(id, places);
    if (sinks.length > 2) count++;
  }
  const text = (await page.locator("article").innerText()).replaceAll(/\s+/g, " ");
  expect(text).toContain(`${count} of the 336 nets of the multiplier have four ends or more.`);
  const um = (nm: number) =>
    `${(nm / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })} µm`;
  expect(text).toContain(`They come out ${um(sums.many)} longer than estimated.`);
  expect(text).toContain(`come out ${um(-sums.few)} shorter`);
});

test("the table holds the measured numbers, and says what is missing", async ({ page }) => {
  await goTo(page, "algorithms/placement/");
  const row = (name: string) =>
    page.getByRole("row", { name: new RegExp(`^${name}`) }).getByRole("cell");
  const micrometers = (value: number) =>
    `${value.toLocaleString("en-US", { maximumFractionDigits: 1 })} µm`;
  const both = [adder, multiplier].map(({ seeds }) => seeds);
  await expect(row("Gates at random places")).toHaveText(
    both.map((seeds) => micrometers(seeds.wire_estimate_at_start_um.median)),
  );
  await expect(row("Gates placed")).toHaveText(
    both.map((seeds) => micrometers(seeds.wire_estimate_um.median)),
  );
  await expect(row("Saved")).toHaveText(["53%", "82%"]);
  await expect(row("The same design, placed by OpenROAD")).toHaveText([
    "not measured yet",
    "not measured yet",
  ]);
});

test("each box is as large as its caption says", async ({ page }) => {
  await goTo(page, "algorithms/placement/");
  const figures = await page.locator(".boxes figure").all();
  expect(figures).toHaveLength(2);
  const halves: number[] = [];
  for (const figure of figures) {
    const box = figure.locator("rect.box");
    const [width, height] = await Promise.all(
      ["width", "height"].map(async (name) => Number(await box.getAttribute(name))),
    );
    const half = (width + height) / 100;
    halves.push(half);
    await expect(figure.locator("figcaption")).toContainText(
      `half the way around the box is ${half.toLocaleString("en-US", { maximumFractionDigits: 1 })} µm`,
    );
    // All ends of the net lie inside the box, and the net has more than two.
    const [x, y] = await Promise.all(
      ["x", "y"].map(async (name) => Number(await box.getAttribute(name))),
    );
    const ends = await figure
      .locator("circle")
      .evaluateAll((all) => all.map((one) => ["cx", "cy"].map((n) => Number(one.getAttribute(n)))));
    expect(ends.length).toBeGreaterThan(2);
    for (const [cx, cy] of ends) {
      expect(cx >= x && cx <= x + width && cy >= y && cy <= y + height).toBe(true);
    }
  }
  expect(halves[1]).toBeLessThan(halves[0] / 2);
});

test.describe("with reduced motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });
  test("it shows the finished placement at once", async ({ page }) => {
    await openPage(page, "algorithms/placement/");
    const last = write(stepsOf(1));
    await expect(page.locator("#step")).toHaveText(`Step ${last} of ${last}`);
    await expect(page.locator("#play")).toHaveText("Replay");
  });
});

test("if the engine cannot start, the page says so and the text stays", async ({ page }) => {
  await page.route(/worker.*\.js/, (route) => route.abort());
  await page.goto("algorithms/placement/");
  await expect(page.locator("#stopped")).toHaveText(
    "The build stopped. The engine stopped: it could not start",
  );
  await expect(page.locator("#player")).toBeHidden();
  await expect(page.locator("pre")).toBeVisible();
});

test("without JavaScript, everything but the replay can be read", async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.goto("algorithms/placement/");
  await expect(page.getByText("The replay needs JavaScript")).toBeVisible();
  await expect(page.locator("#player")).toBeHidden();
  await expect(page.locator(".boxes svg").first()).toBeVisible();
  await expect(page.locator("pre")).toBeVisible();
  await page.close();
});
