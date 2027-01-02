/** Tests the page about the project: the chip that is woven and then tilts, and the road from code to a chip. */
import { expect, type Page, test } from "playwright/test";
import { viewOf, FLOORS } from "../src/about/tilt.ts";
import { cameraAt } from "../src/about/weave.ts";
import { chipFor } from "./chip-played.ts";
import { letPass, stopClock } from "./clock.ts";
import { EXACT_DRAWINGS, goTo, openPage, problems } from "./open.ts";
import { colorsAt, countColor } from "./pixels.ts";

const PATH = "about/";
const { layout, checks } = chipFor(1);
const { core } = layout.floorplan;
const wires = layout.routes.flatMap((route) => route.wires);
const COLORS: Record<string, number[]> = { met1: [47, 155, 255], met2: [244, 81, 44] };
const stage = (page: Page) => page.locator("#woven");
const picture = (page: Page) => page.getByRole("slider", { name: "Turn the chip" });
const turned = async (page: Page) => Number(await picture(page).getAttribute("aria-valuenow"));
const sizeOf = async (page: Page) => (await page.locator("#woven canvas").boundingBox())!;

/** Whether a color is that of a layer, also where a darker twist of the thread runs over it. */
function isLayer([r, g, b]: number[], layer: string): boolean {
  const own = COLORS[layer];
  const strength = Math.max(r, g, b) / Math.max(...own);
  if (strength < 0.55) return false;
  return own.every((part, k) => Math.abs([r, g, b][k] - part * strength) < 40);
}

/** Whether a knot lies over a place, or a wire that is one layer higher. */
function isCovered(layer: string, x: number, y: number): boolean {
  const knots = layout.routes.flatMap(({ vias }) => vias);
  return (
    knots.some(({ at }) => Math.hypot(at.x - x, at.y - y) < 260) ||
    wires.some(({ layer: other, from, to }) => {
      if (other <= layer) return false;
      const isNear = Math.abs(from.x - x) < 220;
      return isNear && y > Math.min(from.y, to.y) - 220 && y < Math.max(from.y, to.y) + 220;
    })
  );
}

// Some tests here ask for pictures faster than any screen shows them.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(EXACT_DRAWINGS);
});
test.afterEach(({ page }) => {
  expect(problems.get(page) ?? []).toEqual([]);
});

test("the threads are the wires of a real chip, each one at its place and in its color", async ({
  page,
}) => {
  await stopClock(page);
  await openPage(page, PATH);
  await expect(stage(page)).toHaveAttribute("data-state", "playing");
  // At first there is nothing, then blue threads, then red ones across them.
  const seen = async () => [
    await countColor(page, "#woven canvas", "--met1"),
    await countColor(page, "#woven canvas", "--met2"),
  ];
  expect(await seen()).toEqual([0, 0]);
  await page.clock.runFor(1900);
  const [blue, red] = await seen();
  expect(blue).toBeGreaterThan(500);
  expect(red).toBe(0);
  await page.clock.runFor(6600); // all of them are there, and the whole chip is in view
  const size = await sizeOf(page);
  const { left, bottom, scale } = cameraAt(1, core, size);
  // A knot or a wire of the layer above may cover the middle of a wire. All others have to show.
  const places = wires
    .map(({ layer, from, to }) => ({ layer, x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }))
    .filter(({ layer, x, y }) => !isCovered(layer, x, y));
  const colors = await colorsAt(
    page,
    "#woven canvas",
    places.map(({ x, y }) => [left + scale * x, bottom - scale * y] as const),
  );
  places.forEach(({ layer, x, y }, i) => {
    expect(isLayer(colors[i], layer), `${layer} at ${x} ${y}: ${colors[i].join()}`).toBe(true);
  });
  for (const layer of ["met1", "met2"]) {
    expect(places.filter((place) => place.layer === layer).length).toBeGreaterThan(15);
  }
  for (const unused of ["--met3", "--met4"]) {
    expect(await countColor(page, "#woven canvas", unused)).toBe(0);
  }
});

test("then the chip tilts, and every wire lies on the floor of its layer", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1600, height: 1000 });
  await openPage(page, PATH);
  await expect(stage(page)).toHaveAttribute("data-state", "done");
  for (const key of ["", "ArrowRight", "ArrowRight", "ArrowLeft"]) {
    if (key !== "") await picture(page).press(key);
    const degrees = await turned(page);
    const { at } = viewOf(core, await sizeOf(page), { lean: 1, turn: (degrees * Math.PI) / 180 });
    const upper = wires.filter(({ layer }) => layer === "met2");
    const middles = upper.map(({ from, to }) =>
      at((from.x + to.x) / 2, (from.y + to.y) / 2, FLOORS[2]),
    );
    const colors = await colorsAt(page, "#woven canvas", middles);
    // Nothing lies above this floor, so every one of its wires shows.
    colors.forEach((color, i) => {
      expect(isLayer(color, "met2"), `wire ${i} at ${degrees}°: ${color.join()}`).toBe(true);
    });
  }
});

test("it plays by itself, can be skipped and replayed, and then be turned", async ({ page }) => {
  await page.clock.install();
  await openPage(page, PATH);
  const button = page.locator("#skip");
  await expect(button).toHaveText("Skip");
  await expect(page.getByText("Drag to turn it.")).toBeHidden();
  await button.click();
  await expect(stage(page)).toHaveAttribute("data-state", "done");
  await expect(button).toHaveText("Replay");
  await expect(page.getByText("Drag to turn it.")).toBeVisible();
  expect(await turned(page)).toBe(36);

  await picture(page).press("ArrowRight");
  expect(await turned(page)).toBe(44);
  for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowRight");
  expect(await turned(page)).toBe(44 + 160 - 360); // on from the other side
  const { x, y, width, height } = await sizeOf(page);
  const before = await turned(page);
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width * 0.75, y + height / 2, { steps: 4 });
  await page.mouse.up();
  expect(await turned(page)).toBeCloseTo(before + 55, 0);

  await button.click();
  await expect(stage(page)).toHaveAttribute("data-state", "playing");
  await letPass(page, 19_000); // it also ends by itself
  await expect(stage(page)).toHaveAttribute("data-state", "done");
  expect(await turned(page)).toBe(36);
});

test("nothing moves while nobody can see it", async ({ page }) => {
  await openPage(page, PATH);
  await expect(stage(page)).toHaveAttribute("data-state", "playing");
  await page.evaluate(() => {
    scrollTo({ top: document.body.scrollHeight, behavior: "instant" });
  });
  await expect(stage(page)).toHaveAttribute("data-state", "done");
});

test.describe("with reduced motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });
  test("it shows the tilted chip at once, and nothing moves", async ({ page }) => {
    await openPage(page, PATH);
    await expect(stage(page)).toHaveAttribute("data-state", "done");
    const pixels = () =>
      page.evaluate(() => document.querySelector<HTMLCanvasElement>("#woven canvas")!.toDataURL());
    const before = await pixels();
    await page.waitForTimeout(400);
    expect(await pixels()).toBe(before);
  });
});

for (const [name, size] of [
  ["a desktop screen", { width: 1280, height: 800 }],
  ["a narrow window", { width: 901, height: 640 }],
  ["a phone", { width: 390, height: 664 }],
  ["a small phone", { width: 340, height: 600 }],
  ["a phone held sideways", { width: 844, height: 390 }],
] as const) {
  test(`on ${name}, the picture and the words are apart, and planned steps are small`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await openPage(page, PATH);
    const [chip, words] = await Promise.all(
      ["#woven", ".says"].map(async (part) => (await page.locator(part).boundingBox())!),
    );
    expect(chip.x >= words.x + words.width - 1 || chip.y + chip.height <= words.y + 1).toBe(true);
    // The whole first part fits on the screen, down to the button.
    const button = (await page.locator("#skip").boundingBox())!;
    expect(Math.max(chip.y + chip.height, button.y + button.height)).toBeLessThanOrEqual(
      size.height,
    );

    const steps = await page.locator(".road li").evaluateAll((all) =>
      all.map((step) => {
        const { width, height } = step.querySelector(".stop")!.getBoundingClientRect();
        const text = [...step.querySelectorAll("b, small")].map((one) => one.textContent.trim());
        const hasPicture = step.querySelector("svg") !== null;
        return {
          text,
          area: width * height,
          hasPicture,
          height: step.getBoundingClientRect().height,
        };
      }),
    );
    const [lit, planned] = [true, false].map((one) =>
      steps.filter((step) => step.hasPicture === one),
    );
    expect(lit.map(({ text }) => text)).toEqual([
      ["Gates", `${layout.design.gates.length} in a list`],
      ["Floorplan", `${layout.floorplan.rows.length} empty rows`],
      ["Place", "close together"],
      ["Route", "joined by wires"],
      ["Check", "no shorts, no torn nets"],
      ["Signals", "15 + 0 + 1 = 16"],
    ]);
    expect(planned.map(({ text }) => text)).toEqual(
      ["Code", "Simplify", "Clock", "Speed", "Chip file"].map((name) => [name, "planned"]),
    );
    for (const { area } of planned) {
      expect(area).toBeLessThan(Math.min(...lit.map((step) => step.area)) / 8);
    }
    // On an upright phone, the first picture shows on the same screen as the title of the road.
    if (size.width < 500) expect(steps[0].height + steps[1].height).toBeLessThan(110);
  });
}

test("what the road says about the check is what the check has found", () => {
  const status = (id: string) => checks.find((check) => check.id === id)!.status;
  expect([status("short"), status("open")]).toEqual(["passed", "passed"]);
});

for (const [name, options] of [
  ["without JavaScript", { javaScriptEnabled: false }],
  ["if the engine cannot start", {}],
] as const) {
  test(`${name}, a still picture shows and the road is complete`, async ({ browser }) => {
    const page = await browser.newPage(options);
    await page.route(/worker.*\.js/, (route) => route.abort());
    await page.goto(PATH);
    await expect(page.locator("#woven .still")).toBeVisible();
    await expect(page.locator("#woven canvas")).toBeHidden();
    await expect(page.getByText("Drag to turn it.")).toBeHidden();
    await expect(page.locator(".road svg")).toHaveCount(6);
    await page.close();
  });
}

test("the longer texts open on click", async ({ page }) => {
  await goTo(page, PATH);
  for (const [title, words] of [
    ["What it does today", "they cannot be manufactured yet"],
    ["The name", "On a loom, some threads run up and down"],
    ["What the pictures show", "On a real chip, they lie close together."],
  ]) {
    await expect(page.getByText(words)).toBeHidden();
    await page.locator("summary", { hasText: title }).click();
    await expect(page.getByText(words)).toBeVisible();
  }
});
