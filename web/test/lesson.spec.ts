/** Tests the first lesson: its five steps, its picture, and what happens when a via is missing. */
import { inputBits } from "@siliconloom/engine";
import { expect, type Page, test } from "playwright/test";
import { frameFor } from "../src/chip/draw.ts";
import { crossings, plugsOf, withoutPlug } from "../src/learn/lesson.ts";
import { chipFor, playedTo, stageOf, wireSteps } from "./chip-played.ts";
import { openPage, problems } from "./open.ts";
import { colorsAt, countColor } from "./pixels.ts";

const PATH = "learn/what-a-chip-is/";
const { layout } = chipFor(1);
const plugs = plugsOf(layout);
const step = (page: Page, name: string) => page.locator("#ways").getByRole("link", { name });
const seen = (page: Page, color: string) => countColor(page, "#picture", color);

test.afterEach(({ page }) => {
  expect(problems.get(page) ?? []).toEqual([]);
});

test("1. guess: the layers have one color until someone guesses", async ({ page }) => {
  await openPage(page, PATH);
  expect(await seen(page, "--met1")).toBe(0);
  expect(await seen(page, "--met2")).toBe(0);
  await expect(page.locator("#guess")).toContainText(
    `In ${crossings(layout)} places, two wires cross.`,
  );
  for (const [guess, answer] of [
    ["1", "One layer would not do"],
    ["2", "Right, two."],
    ["3", "It needs fewer: two are enough."],
    ["4", "It needs fewer: two are enough."],
  ]) {
    const button = page.getByRole("button", { name: guess, exact: true });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    // Only the answer to this guess shows.
    const shown = page.locator('#guess [role="status"] p').filter({ visible: true });
    await expect(shown).toHaveCount(1);
    await expect(shown).toContainText(answer);
  }
  expect(await seen(page, "--met1")).toBeGreaterThan(500);
  expect(await seen(page, "--met2")).toBeGreaterThan(500);
  // The chip really uses two layers.
  const layers = new Set(layout.routes.flatMap(({ wires }) => wires.map(({ layer }) => layer)));
  expect([...layers].sort()).toEqual(["met1", "met2"]);
});

test("2. try: every layer can be lifted off, and the text counts what lies on it", async ({
  page,
}) => {
  await openPage(page, PATH);
  await step(page, "Try").click();
  const wiresOn = (layer: string) =>
    layout.routes.flatMap(({ wires }) => wires.filter((wire) => wire.layer === layer));
  const lengthOn = (layer: string) =>
    wiresOn(layer).reduce(
      (sum, { from, to }) => sum + Math.abs(to.x - from.x + (to.y - from.y)),
      0,
    );
  const viasAbove = (lower: string) => plugs.filter((plug) => plug.lower === lower).length;
  const text = page.locator('#try [role="status"]');
  for (const [name, layer, lower, met1, met2] of [
    ["All", "met2", "met1", true, true],
    ["Without met2", "met1", "li1", true, false],
  ] as const) {
    await page.getByRole("radio", { name }).check();
    await expect(text).toContainText(
      `${layer}. It holds ${wiresOn(layer).length} pieces of wire with ${(lengthOn(layer) / 1000).toFixed(1)} µm in total`,
    );
    await expect(text).toContainText(`${viasAbove(lower)} plugs`);
    expect((await seen(page, "--met1")) > 0).toBe(met1);
    expect((await seen(page, "--met2")) > 0).toBe(met2);
  }
  // The arrow keys move on to the next choice. Safari does not focus it after a click.
  await page.getByRole("radio", { name: "Without met2" }).press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Gates only" })).toBeChecked();
  await expect(text).toContainText(`The gates stand in ${layout.floorplan.rows.length} rows`);
  expect(await seen(page, "--met1")).toBe(0);
  expect(await seen(page, "--met2")).toBe(0);
});

test("3. watch: it replays the real routing, up to the finished chip", async ({ page }) => {
  await openPage(page, PATH);
  await step(page, "Watch").click();
  const slider = page.getByRole("slider", { name: "Step of the routing" });
  const { first, last } = stageOf(1, "route");
  await expect(slider).toHaveAttribute("max", String(last - first + 1));
  expect(await seen(page, "--met2")).toBe(0);
  await expect(page.locator("#routing")).toHaveText(
    "The gates have their places, and no net has a wire yet.",
  );
  // Some steps, compared with a second reading of the recording.
  const random = 2 + Math.floor(Math.random() * (last - first - 2));
  for (const at of [60, random, last - first + 1]) {
    await slider.fill(String(at));
    const played = playedTo(1, first - 1 + at);
    const wired = new Set(played.pieces.map(({ net }) => net)).size;
    const words = await page.locator("#routing").innerText();
    expect(words).toMatch(
      new RegExp(`^Routing round ${played.round}( is over|\\. ${wired} of 29)`),
    );
    await expect(slider).toHaveAttribute("aria-valuetext", words);
  }
  await expect(page.locator("#routing")).toHaveText(
    /^Routing round \d is over, without a conflict\.$/,
  );
  // The picture keeps up with the words: a wire shows from the very step that draws it.
  const { width, height } = (await page.locator("#picture").boundingBox())!;
  const { left, bottom, scale } = frameFor(layout.floorplan.core, width, height);
  for (const wire of wireSteps(1).slice(0, 4)) {
    const place = [left + scale * wire.x, bottom - scale * wire.y] as const;
    const at = wire.step - (first - 1);
    await slider.fill(String(at - 1));
    const [before] = await colorsAt(page, "#picture", [place]);
    await slider.fill(String(at));
    const [after] = await colorsAt(page, "#picture", [place]);
    expect(after, `step ${wire.step}`).not.toEqual(before);
    expect(after[0]).toBeGreaterThan(after[2]); // more red than blue: a wire on met2
  }
  await slider.fill(String(last - first + 1));
  // Play starts again from the empty chip and runs to the end by itself.
  await page.getByRole("button", { name: "Watch again" }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  expect(Number(await slider.inputValue())).toBeLessThan(last - first);
  await expect(page.getByRole("button", { name: "Watch again" })).toBeVisible({ timeout: 20_000 });
  await expect(slider).toHaveValue(String(last - first + 1));
});

test("4. explain: the side view is to scale", async ({ page }) => {
  await openPage(page, PATH);
  await page.getByRole("link", { name: "Skip to the explanation" }).first().click();
  await expect(page.getByRole("heading", { name: "Gates below, wires above" })).toBeFocused();
  const view = page.getByRole("img", { name: /^Net one0 from the side/ });
  const drawn = await view
    .locator(".wire")
    .evaluateAll((all) => all.map((one) => Number(/h([\d.]+)/.exec(one.getAttribute("d")!)![1])));
  const lengths = (await view.locator("text.length").allTextContents())
    .filter((text) => text.endsWith("µm"))
    .map(parseFloat);
  expect(drawn.length).toBeGreaterThan(2);
  expect(lengths).toHaveLength(drawn.length);
  const scale = drawn.reduce((a, b) => a + b) / lengths.reduce((a, b) => a + b);
  drawn.forEach((width, i) => {
    expect(width / scale).toBeCloseTo(lengths[i], 1);
  });
  // Up to met1, on to met2, back to met1 and down again, each in the color of its layer.
  const looks = (selector: string) =>
    view.locator(selector).evaluateAll((all) => all.map((one) => one.getAttribute("class")));
  expect(await looks(".wire")).toEqual(["wire met1", "wire met2", "wire met1"]);
  expect(await looks(".plug")).toEqual(["plug met1", "plug met2", "plug met2", "plug met1"]);
  // The picture shows the same net: some bright metal, and most of it dark.
  await expect(page.locator("#picture")).toHaveAttribute("aria-label", /Net one0 is bright/);
});

test("5. break it: every missing via is found, and the page says what nobody can read", async ({
  page,
}) => {
  test.slow();
  await openPage(page, PATH);
  await step(page, "Break it").click();
  await expect(page.locator("#reads")).toHaveText("The outputs read 16.");
  await expect(page.locator("#found")).toHaveText("The check finds nothing wrong.");
  await expect(page.getByRole("button", { name: "Put it back" })).toBeDisabled();
  expect(await seen(page, "--pink")).toBe(0);
  await expect(page.locator("#break")).toContainText(`This chip has ${plugs.length} vias`);

  // Every one of them in turn. The button goes through the whole list before one comes again.
  const inputs = inputBits(layout.design, { a: 15, b: 0, cin: 1 });
  const expected = plugs.map((plug) => {
    const { opens, unknown, reads } = withoutPlug(layout, plug, inputs);
    return { check: opens.map(({ message }) => message).join(" "), unknown, reads };
  });
  const found = await page.evaluate(async (count) => {
    const text = (id: string) => document.querySelector(id)!.textContent;
    const all: { check: string; reads: string }[] = [];
    for (let i = 0; i < count; i++) {
      document.querySelector<HTMLButtonElement>("#another")!.click();
      all.push({ check: text("#found"), reads: text("#reads") });
      if (i % 10 === 0) await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    return all;
  }, plugs.length);
  const key = ({ check, reads }: { check: string; reads: string }) => `${check}\n${reads}`;
  const right = expected.map(({ check, unknown, reads }) => ({
    check: `The check notices it: ${check}`,
    reads:
      reads === undefined
        ? `The right sum is 16, but nobody can read it. Unknown now: ${unknown.join(", ").replace(/, (\w+)$/, " and $1")}.`
        : "The outputs still read 16. For these numbers, the missing piece does not matter. Try others.",
  }));
  expect(found.map(key).sort()).toEqual(right.map(key).sort());
});

for (const [name, size] of [
  ["with a mouse", { width: 1280, height: 900 }],
  ["on a phone", { width: 390, height: 664 }],
] as const) {
  test(`5. break it ${name}: a click takes out the via in the picture, and puts it back`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await openPage(page, `${PATH}#break`);
    // A via that stands alone, so that the click can only mean this one.
    const far = ({ at }: (typeof plugs)[number]) =>
      Math.min(
        ...plugs
          .filter((other) => other.at.x !== at.x || other.at.y !== at.y)
          .map((other) => Math.hypot(other.at.x - at.x, other.at.y - at.y)),
      );
    const alone = plugs
      .filter((plug) => plug.lower === "met1")
      .filter(({ at }) => plugs.filter((p) => p.at.x === at.x && p.at.y === at.y).length === 1)
      .reduce((best, plug) => (far(plug) > far(best) ? plug : best));
    const picture = page.locator("#picture");
    const { width, height } = (await picture.boundingBox())!;
    const { left, bottom, scale } = frameFor(layout.floorplan.core, width, height);
    const position = { x: left + scale * alone.at.x, y: bottom - scale * alone.at.y };
    await picture.click({ position });
    const net = layout.design.nets[alone.net].name;
    await expect(page.locator("#cut")).toHaveText(
      `You took out a via of net ${net}, between met1 and met2.`,
    );
    await expect(page.locator("#found")).toContainText(`Net ${net} does not reach`);
    await expect(picture).toHaveAttribute("aria-label", /A pink ring marks the gap/);
    expect(await seen(page, "--pink")).toBeGreaterThan(20);
    await picture.click({ position });
    await expect(page.locator("#cut")).toHaveText("The chip is whole.");
    await expect(page.locator("#reads")).toHaveText("The outputs read 16.");
  });
}

test("5. break it: a click takes the closest via, and one far from all of them does nothing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openPage(page, `${PATH}#break`);
  const picture = page.locator("#picture");
  const { width, height } = (await picture.boundingBox())!;
  const { left, bottom, scale } = frameFor(layout.floorplan.core, width, height);
  const place = ({ x, y }: { x: number; y: number }) => ({
    x: left + scale * x,
    y: bottom - scale * y,
  });
  const apart = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(place(a).x - place(b).x, place(a).y - place(b).y);
  // Two vias of different nets, so close that both could be meant.
  const [one, other] = plugs
    .flatMap((a) => plugs.map((b) => [a, b] as const))
    .find(([a, b]) => a.net !== b.net && apart(a.at, b.at) > 5 && apart(a.at, b.at) < 15.5)!;
  for (const plug of [one, other]) {
    await picture.click({ position: place(plug.at) });
    const { name } = layout.design.nets[plug.net];
    await expect(page.locator("#cut")).toContainText(`net ${name}`);
  }
  await page.getByRole("button", { name: "Put it back" }).click();
  // A place that is just too far away from all vias.
  const { x2, y2 } = layout.floorplan.core;
  const spots = Array.from({ length: 900 }, (_, k) => ({
    x: ((k % 30) + 0.5) * (x2 / 30),
    y: (Math.floor(k / 30) + 0.5) * (y2 / 30),
  }));
  const far = (spot: { x: number; y: number }) =>
    Math.min(...plugs.map(({ at }) => apart(at, spot)));
  const empty = spots
    .filter((spot) => far(spot) > 22)
    .reduce((best, spot) => (far(spot) < far(best) ? spot : best));
  expect(far(empty)).toBeLessThan(30);
  await picture.click({ position: place(empty) });
  await expect(page.locator("#cut")).toHaveText("The chip is whole.");
});

test("5. break it: other numbers give other sums", async ({ page }) => {
  await openPage(page, `${PATH}#break`);
  for (const [a, b, cin] of [
    [0, 0, 0],
    [9, 7, 1],
    [15, 15, 1],
  ]) {
    await page.getByLabel("First number").selectOption(String(a));
    await page.getByLabel("Second number").selectOption(String(b));
    await page.getByLabel("Carry in").selectOption(String(cin));
    await expect(page.locator("#reads")).toHaveText(`The outputs read ${a + b + cin}.`);
  }
});

for (const [width, height] of [
  [390, 664],
  [360, 640],
  [390, 844],
]) {
  test(`on a phone of ${width} x ${height}, nothing new hides behind the picture`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openPage(page, PATH);
    /** Whether something lies between the pinned picture and the lower edge of the screen. */
    const isInView = (selector: string) =>
      page.evaluate((selector) => {
        const box = document.querySelector(selector)!.getBoundingClientRect();
        const { bottom } = document.querySelector(".view")!.getBoundingClientRect();
        return box.top >= bottom - 1 && box.bottom <= innerHeight + 1;
      }, selector);
    for (const [from, to] of [
      ["guess", "try"],
      ["try", "watch"],
      ["watch", "explain"],
      ["explain", "break"],
    ]) {
      const next = page.locator(`#${from} .next`);
      await next.scrollIntoViewIfNeeded(); // as far as someone has to scroll to reach it
      await next.click();
      expect(await isInView(`#${to} h2`), `the title of "${to}"`).toBe(true);
    }
    for (const button of ["Take one out", "Take one out", "Put it back"]) {
      const target = page.getByRole("button", { name: button });
      await target.scrollIntoViewIfNeeded();
      await target.click();
      for (const text of ["#reads", "#cut", "#found"]) {
        expect(await isInView(text), `${text} after "${button}"`).toBe(true);
      }
    }
  });
}

test("the steps have addresses, and going back works", async ({ page }) => {
  await openPage(page, `${PATH}#explain`);
  await expect(page.locator(".panel section").filter({ visible: true })).toHaveId("explain");
  await page.getByRole("link", { name: "Break it", exact: true }).last().click();
  await expect(page).toHaveURL(/#break$/);
  await expect(page.getByRole("heading", { name: "Take out one via" })).toBeFocused();
  await expect(step(page, "Break it")).toHaveAttribute("aria-current", "step");
  await page.goBack();
  await expect(page.locator(".panel section").filter({ visible: true })).toHaveId("explain");
  await expect(step(page, "Explain")).toHaveAttribute("aria-current", "step");
});

test("if the engine cannot start, the page says so and the lesson can still be read", async ({
  page,
}) => {
  await page.route(/worker.*\.js/, (route) => route.abort());
  await page.goto(PATH);
  await expect(page.locator("#stopped")).toContainText(
    "The chip for this lesson could not be built. The engine stopped",
  );
  await expect(page.locator(".panel section").filter({ visible: true })).toHaveCount(5);
  await expect(page.locator(".still-view svg")).toBeVisible();
});

test("without JavaScript, all five steps can be read, with a still picture", async ({
  browser,
}) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.goto(PATH);
  await expect(page.locator(".panel section").filter({ visible: true })).toHaveCount(5);
  await expect(page.locator(".still-view svg")).toBeVisible();
  await expect(page.locator("#picture")).toBeHidden();
  await expect(page.locator(".needs-script").filter({ visible: true })).toHaveCount(0);
  await expect(page.getByText("the script did not start")).toBeVisible();
  await page.close();
});
