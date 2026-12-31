/** Tests the page about placement: its five steps, its pictures, its code and its numbers. */
import { readFileSync } from "node:fs";
import { buildChip, type NetId, readFactory } from "@siliconloom/engine";
import { expect, type Page, test } from "playwright/test";
import mult8 from "../../designs/mult8.json" with { type: "json" };
import sky130 from "../../pdk/sky130/sky130.json" with { type: "json" };
import { WireEstimate } from "../../engine/src/place/estimate.ts";
import results from "../../bench/results.json" with { type: "json" };
import { roomAround } from "../src/algorithms/story.ts";
import { cameraFor } from "../src/chip/moving.ts";
import { chipFor, type Played, playedTo, stageOf } from "./chip-played.ts";
import { letPass, lookOften, stopClock } from "./clock.ts";
import { EXACT_DRAWINGS, goTo, openPage, problems, withoutFading } from "./open.ts";
import { colorsAt } from "./pixels.ts";

const PATH = "algorithms/placement/";
const source = readFileSync(new URL("../../engine/src/place/place.ts", import.meta.url), "utf8");
const [adder, multiplier] = results.designs;
const factory = readFactory(sky130);
const write = (number: number) => number.toLocaleString("en-US");
const um = (nm: number, digits = 1) => `${(nm / 1000).toFixed(digits)} µm`;
const signed = (nm: number) => `${nm < 0 ? "−" : "+"}${um(Math.abs(nm))}`;

/** The steps of the recording that begin a temperature, read from the raw numbers. */
function coolings(seed: number): number[] {
  const { kinds } = chipFor(seed).log!;
  return [...kinds.keys()].filter((i) => kinds[i] === 2).map((i) => i + 1);
}
/** The last step of a temperature. The hottest one has the number 0. */
const lastOf = (seed: number, index: number) =>
  index === 199 ? stageOf(seed, "place").last : coolings(seed)[index + 1] - 1;
/** The step after which all gates stand at random places. */
const atRandom = (seed: number) => coolings(seed)[0] - 1;

/** The placer's own estimate, for one net or for all of them. */
function estimateOf(seed: number, { gates }: Played, net?: NetId): number {
  const { design, floorplan } = chipFor(seed).layout;
  const estimate = new WireEstimate(design, factory, floorplan);
  const places = {
    site: Int32Array.from(gates, ({ site }) => site),
    row: Int32Array.from(gates, ({ row }) => row),
  };
  const nets = net === undefined ? design.nets.map(({ id }) => id) : [net];
  return nets.reduce((sum, id) => sum + estimate.ofNet(id, places), 0);
}

const story = (page: Page) => page.locator("#story");
const chip = (page: Page) => page.locator("#chip");
const thermometer = (page: Page) => page.getByRole("slider", { name: "Temperature" });
const line = (page: Page) => page.getByRole("slider", { name: /^Compare/ });

/** Scrolls to a step, as somebody does who follows a link to it. */
async function goToStep(page: Page, name: string): Promise<void> {
  await page.evaluate((name) => (location.hash = name), name);
  await expect(story(page)).toHaveAttribute("data-step", name);
}
/** Sets the thermometer with the keyboard. 0 is the hottest temperature, and 199 the coldest. */
async function heatTo(page: Page, index: number): Promise<void> {
  await thermometer(page).press("End");
  for (let i = 0; i < Math.floor(index / 20); i++) await page.keyboard.press("PageDown");
  for (let i = 0; i < index % 20; i++) await page.keyboard.press("ArrowDown");
  await expect(thermometer(page)).toHaveAttribute("aria-valuenow", String(199 - index));
}
/** Opens all parts with longer texts. */
const openAll = (page: Page) =>
  page.evaluate(() => {
    for (const part of document.querySelectorAll("details")) part.open = true;
  });
const textOf = async (page: Page) =>
  (await page.locator(".more-parts").innerText()).replaceAll(/\s+/g, " ");

/**
 * Compares the drawn chip with the recording: the places in the picture where a gate is missing, or where one
 * stands that should not be there. In the picture, a patch is a little lighter than the empty chip.
 */
async function misplaced(page: Page, step: string, { gates }: Played) {
  const { design, floorplan } = chipFor(1).layout;
  const { width, height } = (await chip(page).boundingBox())!;
  const camera = cameraFor(floorplan.core, { width, height }, roomAround(step, false));
  const place = (x: number, y: number) =>
    [
      width / 2 + (x - camera.x) * camera.scale,
      height / 2 - (y - camera.y) * camera.scale,
    ] as const;
  const covered = new Set<string>();
  const spots: { x: number; y: number; isGate: boolean }[] = [];
  gates.forEach(({ site, row }, id) => {
    const wide = design.gates[id].cell === "xor2_1" ? 7 : 5;
    for (let k = 0; k < wide; k++) covered.add(`${row} ${site + k}`);
    spots.push({ x: (site + wide / 2) * 460, y: (row + 0.36) * 2720, isGate: true });
  });
  for (let row = 0; row < floorplan.rows.length; row++) {
    for (let site = 1; site < floorplan.sitesPerRow - 1; site++) {
      if ([-1, 0, 1].some((k) => covered.has(`${row} ${site + k}`))) continue;
      spots.push({ x: (site + 0.5) * 460, y: (row + 0.36) * 2720, isGate: false });
    }
  }
  expect(spots.length).toBeGreaterThan(40);
  // 25 points around each spot. A thread only makes a point lighter, so the darkest ones show what lies below. On a
  // patch, not even these are as dark as the empty chip.
  const OFFSETS = [-1, -0.5, 0, 0.5, 1];
  const points = spots.flatMap((spot) =>
    OFFSETS.flatMap((dx) =>
      OFFSETS.map((dy) => place(spot.x + dx * (spot.isGate ? 700 : 150), spot.y + dy * 330)),
    ),
  );
  const colors = await colorsAt(page, "#chip", points);
  const bright = ([r, g, b]: number[]) => (r + g + b) / 3;
  return spots.filter(({ isGate }, i) => {
    const own = colors.slice(25 * i, 25 * i + 25).map(bright);
    return own.sort((a, b) => a - b)[3] > 23 !== isGate;
  });
}

// Many tests here ask for pictures faster than any screen shows them.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(EXACT_DRAWINGS);
});
test.afterEach(({ page }) => {
  expect(problems.get(page) ?? []).toEqual([]);
});

// --- The five steps. Without motion, each one shows its end at once.

test.describe("the five steps show what the recording holds", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("1. start: all gates at random places, and another start on demand", async ({ page }) => {
    await openPage(page, PATH);
    for (const seed of [1, 2, 3]) {
      const now = playedTo(seed, atRandom(seed));
      expect(now.gates.every(({ site }) => site >= 0)).toBe(true);
      const words = `The chip. All gates stand at random places. Wire estimate ${um(estimateOf(seed, now))}.`;
      await expect(chip(page)).toHaveAttribute("aria-label", words);
      await expect(page.locator("#estimate")).toHaveText(um(estimateOf(seed, now), 0));
      await page.getByRole("button", { name: "Another start" }).click();
    }
  });

  test("2. net: half the way around the box is the placer's own estimate for that net", async ({
    page,
  }) => {
    await openPage(page, PATH);
    await goToStep(page, "net");
    const { nets } = chipFor(1).layout.design;
    const random = playedTo(1, atRandom(1));
    const bySize = nets
      .map(({ id, sinks }) => ({ half: estimateOf(1, random, id), ends: 1 + sinks.length }))
      .sort((a, b) => b.half - a.half);
    // It ends with the largest net that has more than two ends. The button then goes through all nets.
    const first = bySize.findIndex(({ ends }) => ends > 2);
    for (const { half } of [...bySize.slice(first), ...bySize.slice(0, first + 1)]) {
      await expect(page.locator("#half")).toHaveText(`Here it is ${um(half)}.`);
      await expect(chip(page)).toHaveAttribute(
        "aria-label",
        new RegExp(`Half the way around is ${um(half).replace(".", "\\.")}\\.`),
      );
      await page.getByRole("button", { name: "Another net" }).click();
    }
  });

  test("3. swap: two real moves that only help together, and then the ones after them", async ({
    page,
  }) => {
    await openPage(page, PATH);
    await goToStep(page, "swap");
    const { kinds, starts, values } = chipFor(1).log!;
    const isMove = (step: number) => kinds[step - 1] === 3 || kinds[step - 1] === 4;
    const change = (step: number) =>
      estimateOf(1, playedTo(1, step)) - estimateOf(1, playedTo(1, step - 1));
    const verdict = page.locator("#change");
    await expect(verdict).toHaveText(
      /^\+\d+\.\d µm Longer, but it stays: the chip is still hot\.$/,
    );
    // Which step is it? The only one with this change and this estimate.
    const shown = {
      change: await verdict.locator("b").innerText(),
      estimate: await page.locator("#estimate").innerText(),
    };
    const { first, last } = stageOf(1, "place");
    const steps = Array.from({ length: last - first }, (_, i) => first + 1 + i).filter(isMove);
    let step = steps.find(
      (at) =>
        kinds[at - 1] === 4 &&
        kinds[at] === 4 &&
        shown.estimate === um(values[starts[at - 1] + 2], 0) &&
        shown.change === signed(change(at)),
    )!;
    expect(change(step)).toBeGreaterThan(0);
    expect(change(step) + change(step + 1)).toBeLessThan(0);
    // The second one alone: the same two gates change places, but the first pair has not.
    const before = playedTo(1, step - 1);
    const [a, b] = values.slice(starts[step], starts[step] + 2);
    const alone = { ...before, gates: [...before.gates] };
    [alone.gates[a], alone.gates[b]] = [before.gates[b], before.gates[a]];
    const cost = estimateOf(1, alone) - estimateOf(1, before);
    expect(cost).toBeGreaterThan(0);

    const next = page.getByRole("button", { name: "Next real move" });
    await next.click();
    step++;
    await expect(verdict).toHaveText(
      `${signed(change(step))} Shorter. Alone, this move would have cost ${signed(cost)}.`,
    );
    for (let i = 0; i < 12; i++) {
      await next.click();
      do step++;
      while (!isMove(step));
      const now = change(step);
      const { temperature } = playedTo(1, step);
      const why =
        now > 0
          ? `Longer, but it stays: ${temperature >= 5000 ? "the chip is still hot" : "a little heat is left"}.`
          : now < 0
            ? "Shorter, so it stays."
            : "No change, so it stays.";
      await expect(verdict).toHaveText(`${now === 0 ? "±0 µm" : signed(now)} ${why}`);
      await expect(page.locator("#estimate")).toHaveText(um(estimateOf(1, playedTo(1, step)), 0));
      await expect(thermometer(page)).toHaveAttribute(
        "aria-valuetext",
        new RegExp(`^${um(temperature, temperature < 1000 ? 2 : 1).replace(".", "\\.")}\\.`),
      );
    }
  });

  test("4. cool: the thermometer shows the end of every temperature", async ({ page }) => {
    await openPage(page, PATH);
    await goToStep(page, "cool");
    const end = playedTo(1, lastOf(1, 199));
    await expect(page.locator("#moves")).toHaveText(write(end.moves));
    await expect(page.locator("#estimate")).toHaveText(um(adder.wire_estimate_um * 1000, 0));
    const random = 1 + Math.floor(Math.random() * 197);
    for (const index of [0, 60, random, 198, 199]) {
      await heatTo(page, index);
      const now = playedTo(1, lastOf(1, index));
      const degrees = um(now.temperature, now.temperature < 1000 ? 2 : 1);
      await expect(thermometer(page), `temperature ${index}`).toHaveAttribute(
        "aria-valuetext",
        `${degrees}. Wire estimate ${um(now.estimate)}.`,
      );
      expect(now.estimate).toBe(estimateOf(1, now));
      await expect(page.locator("#moves")).toHaveText(write(now.moves));
      await expect(page.locator("#estimate")).toHaveText(um(now.estimate, 0));
    }
  });

  test("4. cool: in the picture, every gate stands where the recording says", async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await openPage(page, PATH);
    await goToStep(page, "cool");
    for (const index of [199, Math.floor(Math.random() * 199)]) {
      await heatTo(page, index);
      const played = playedTo(1, lastOf(1, index));
      expect(await misplaced(page, "cool", played), `temperature ${index}`).toEqual([]);
    }
  });

  test("5. result: the start on the left of the line, and the result on the right", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await openPage(page, PATH);
    await goToStep(page, "result");
    const states = [atRandom(1), stageOf(1, "place").last].map((step) => playedTo(1, step));
    const [first, last] = states.map((state) => estimateOf(1, state));
    await expect(page.locator("#before")).toHaveText(`Start: ${um(first, 0)}`);
    await expect(page.locator("#after")).toHaveText(`Result: ${um(last, 0)}`);
    const saved = Math.round(100 * (1 - last / first));
    await expect(page.locator('[data-for="result"] p').first()).toHaveText(
      `Same gates, same connections, ${saved}% less wire.`,
    );
    // All of the start, all of the result, and both with the line in between.
    type Kept = { kept: Record<string, Uint8ClampedArray> };
    const keep = (name: string) =>
      page.evaluate((name) => {
        const canvas = document.querySelector<HTMLCanvasElement>("#chip")!;
        const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
        ((window as unknown as Kept).kept ??= {})[name] = data;
      }, name);
    await line(page).press("End");
    expect(await misplaced(page, "result", states[0])).toEqual([]);
    await keep("start");
    await line(page).press("Home");
    expect(await misplaced(page, "result", states[1])).toEqual([]);
    await keep("result");
    for (let i = 0; i < 11; i++) await page.keyboard.press("ArrowRight");
    await expect(line(page)).toHaveAttribute("aria-valuenow", "44");
    await keep("both");
    const box = (await line(page).boundingBox())!;
    const at = box.x + box.width / 2 - (await chip(page).boundingBox())!.x;
    /** How many pixels on one side of the line look different in two pictures. */
    const different = (one: string, other: string, side: "left" | "right") =>
      page.evaluate(
        ([one, other, side, at]) => {
          const { kept } = window as unknown as Kept;
          const { width, clientWidth } = document.querySelector<HTMLCanvasElement>("#chip")!;
          let count = 0;
          for (let i = 0; i < kept[one].length; i += 4) {
            const x = (((i / 4) % width) * clientWidth) / width; // in the units of the layout
            // Not the edge itself. A thread that the line cuts has edges that are smoothed a little differently.
            if (Math.abs(x - at) < 3 || x < at !== (side === "left")) continue;
            if ([0, 1, 2].some((k) => Math.abs(kept[one][i + k] - kept[other][i + k]) > 64))
              count++;
          }
          return count;
        },
        [one, other, side, at] as const,
      );
    // Of about a million pixels, a few on the edges of cut threads may differ.
    expect(await different("both", "start", "left")).toBeLessThan(10);
    expect(await different("both", "result", "right")).toBeLessThan(10);
    for (const side of ["left", "right"] as const) {
      expect(await different("start", "result", side)).toBeGreaterThan(500);
    }
  });
});

// --- Motion

test("it plays each step by itself, and the visitor can always take over", async ({ page }) => {
  await stopClock(page);
  await openPage(page, PATH);
  const estimate = async () => parseFloat(await page.locator("#estimate").innerText());
  // The gates come down one after the other, so the wires grow.
  await letPass(page, 700);
  const early = await estimate();
  await letPass(page, 700);
  const later = await estimate();
  expect(early).toBeGreaterThan(0);
  expect(later).toBeGreaterThan(early);
  await letPass(page, 1500);
  await expect(chip(page)).toHaveAttribute("aria-label", /All gates stand at random places/);
  expect(await estimate()).toBeGreaterThan(later);

  await goToStep(page, "cool");
  const button = page.locator("#cooling");
  await expect(button).toHaveText("Pause");
  await letPass(page, 4000);
  const heat = async () => Number(await thermometer(page).getAttribute("aria-valuenow"));
  const half = await heat();
  expect(half).toBeGreaterThan(60);
  expect(half).toBeLessThan(180);
  await button.click();
  await expect(button).toHaveText("Play");
  const paused = await heat();
  await letPass(page, 2000);
  expect(await heat()).toBe(paused);
  await button.click();
  await letPass(page, 9000);
  expect(await heat()).toBe(0);
  await expect(button).toHaveText("Play again");
  await expect(page.locator("#estimate")).toHaveText(um(adder.wire_estimate_um * 1000, 0));

  // A drag stops whatever plays.
  await button.click();
  await letPass(page, 2000);
  const { x, y, width, height } = (await thermometer(page).boundingBox())!;
  await page.mouse.move(x + width / 2, y + height * 0.3);
  await page.mouse.down();
  await page.mouse.move(x + width / 2, y + height * 0.5, { steps: 3 });
  await page.mouse.up();
  const dragged = await heat();
  expect(Math.abs(dragged - 99)).toBeLessThanOrEqual(1);
  await letPass(page, 2000);
  expect(await heat()).toBe(dragged);
  await expect(button).toHaveText("Play");
});

test("a click on a gate shows the box around its net", async ({ page }) => {
  // The camera must not move on by itself between a look at the page and the click.
  await stopClock(page);
  await openPage(page, PATH);
  await goToStep(page, "net");
  await page.clock.runFor(700); // the whole chip is in view, before the first box
  const { layout } = chipFor(1);
  const random = playedTo(1, atRandom(1));
  const { width, height } = (await chip(page).boundingBox())!;
  const camera = cameraFor(layout.floorplan.core, { width, height }, roomAround("net", false));
  for (const gate of [3, 11]) {
    const { site, row } = random.gates[gate];
    // Back to the whole chip, so that the place of the gate is known.
    await goToStep(page, "start");
    await goToStep(page, "net");
    await page.clock.runFor(610);
    await chip(page).click({
      position: {
        x: width / 2 + (site * 460 + 900 - camera.x) * camera.scale,
        y: height / 2 - (row * 2720 + 1360 - camera.y) * camera.scale,
      },
    });
    await page.clock.runFor(1700);
    const { id } = layout.design.nets.find(
      ({ driver }) => "gate" in driver && (driver.gate as number) === gate,
    )!;
    await expect(page.locator("#half")).toHaveText(`Here it is ${um(estimateOf(1, random, id))}.`);
  }
});

// --- Where everything is

for (const [name, size] of [
  ["a desktop screen", { width: 1280, height: 800 }],
  ["a small desktop window", { width: 1000, height: 640 }],
  ["a phone", { width: 390, height: 664 }],
  ["a small phone", { width: 360, height: 600 }],
  ["a phone held sideways", { width: 844, height: 390 }],
  ["a small phone held sideways", { width: 667, height: 340 }],
] as const) {
  test(`on ${name}, the chip never slides under the menu or a text`, async ({ page }) => {
    await page.setViewportSize(size);
    await stopClock(page);
    await openPage(page, PATH);
    await withoutFading(page);
    const look = () =>
      page.evaluate(() => {
        const isSeen = (element: Element) =>
          element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
        const boxes = (selector: string) =>
          [...document.querySelectorAll(selector)]
            .filter(isSeen)
            .map((element) => ({ element, box: element.getBoundingClientRect() }));
        const start = (element: Element) => element.outerHTML.slice(0, 40);
        const pictures = boxes("#chip, .heat.on, .dots");
        const texts = boxes("header, #story h1, .reading, .card.on > *");
        const own = [...document.querySelectorAll(".card.on > :not(.still)")];
        return {
          step: document.querySelector<HTMLElement>("#story")!.dataset["step"]!,
          isHeat: document.querySelector(".heat")!.classList.contains("on"),
          /** Every pair of a part of the picture and a text or the menu that overlap. */
          overlaps: pictures.flatMap(({ element, box }) =>
            texts
              .filter(
                ({ box: text }) =>
                  box.left < text.right - 1 &&
                  text.left < box.right - 1 &&
                  box.top < text.bottom - 1 &&
                  text.top < box.bottom - 1,
              )
              .map(({ element: text }) => `${element.id || element.className} and ${start(text)}`),
          ),
          /** Texts and buttons of the step that are not inside the window. */
          hidden: own
            .filter((part) => {
              const { top, bottom } = part.getBoundingClientRect();
              return top < 0 || bottom > innerHeight;
            })
            .map(start),
          /** Those that do not show, so nothing above has compared them. */
          unseen: own.filter((part) => part.checkVisibility() && !isSeen(part)).map(start),
        };
      });
    // Whatever the screen, the picture stays large enough to see something in it.
    const box = (await page.locator("#chip").boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThan(
      0.5 * Math.min(size.width, size.height),
    );
    const { scrollHeight, height } = await page.evaluate(() => ({
      scrollHeight: document.querySelector("#story")!.scrollHeight,
      height: innerHeight,
    }));
    const seen = new Set<string>();
    for (let top = 0; top <= scrollHeight - height; top += 0.23 * height) {
      await page.evaluate((top) => {
        scrollTo({ top, behavior: "instant" });
        dispatchEvent(new Event("scroll")); // the browser sends its own one only with the next picture
      }, top);
      const where = `scrolled by ${Math.round(top)}`;
      await lookOften(page, 900, async () => {
        const { step, isHeat, overlaps, hidden, unseen } = await look();
        expect(overlaps, where).toEqual([]);
        expect(unseen, where).toEqual([]);
        // The texts and the buttons of a step are inside the window, once the menu has scrolled away.
        if (top > 80) expect(hidden, where).toEqual([]);
        // The thermometer shows only in the steps that use it.
        expect(isHeat, where).toBe(step === "swap" || step === "cool");
        seen.add(step);
      });
    }
    expect([...seen]).toEqual(["start", "net", "swap", "cool", "result"]);
  });
}

test("the keyboard alone reaches every step and every control", async ({ page, browserName }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openPage(page, PATH);
  // On a Mac, Safari and WebKit only reach buttons with Option and Tab, unless a setting is on.
  const next = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  const reached: string[] = [];
  for (let i = 0; i < 40 && reached.at(-1) !== "Licenses"; i++) {
    await page.keyboard.press(next);
    const now = await page.evaluate(() => {
      const element = document.activeElement!;
      if (getComputedStyle(element).outlineStyle === "none") {
        throw new Error(`No outline on ${element.outerHTML}`);
      }
      const { top, bottom } = element.getBoundingClientRect();
      const isShown = element.checkVisibility({ opacityProperty: true });
      const step = document.querySelector<HTMLElement>("#story")!.dataset["step"]!;
      const name = element.getAttribute("aria-label") ?? element.textContent.trim();
      const isHere = isShown && top >= 0 && bottom <= innerHeight;
      return { name, step, isHere, isInCard: element.closest("[data-for]") !== null };
    });
    reached.push(now.isInCard ? `${now.step}: ${now.name}` : now.name);
    // The part with the button has scrolled into view, and it shows.
    if (now.isInCard) await expect.poll(() => isFocusSeen(page), now.name).toBe(true);
  }
  expect(reached.filter((name) => name.includes(": "))).toEqual([
    "start: Another start",
    "net: Another net",
    "swap: Next real move",
    expect.stringMatching(/^cool: Play/),
    "cool: Temperature",
    "result: Compare the random start with the result",
  ]);
  expect(reached.at(-1)).toBe("Licenses");
});
/** Whether the element with the focus is inside the window and not faded out. */
const isFocusSeen = (page: Page) =>
  page.evaluate(() => {
    const element = document.activeElement!;
    const { top, bottom } = element.getBoundingClientRect();
    const isShown = element.checkVisibility({ opacityProperty: true });
    return isShown && top >= 0 && bottom <= innerHeight;
  });

test("the dots lead to the steps, and a reload or the Back button keeps the place", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openPage(page, PATH);
  await page.getByRole("link", { name: "Cooling" }).click();
  await expect(story(page)).toHaveAttribute("data-step", "cool");
  await expect(page.getByRole("link", { name: "Cooling" })).toHaveAttribute("aria-current", "step");
  await page.goBack();
  await expect(story(page)).toHaveAttribute("data-step", "start");

  await page.evaluate(() => {
    scrollTo({ top: 2.2 * innerHeight, behavior: "instant" });
  });
  await expect(story(page)).toHaveAttribute("data-step", "swap");
  const place = await page.evaluate(() => scrollY);
  await page.reload();
  await page.locator("html[data-ready]").waitFor();
  await expect(story(page)).toHaveAttribute("data-step", "swap");
  expect(await page.evaluate(() => scrollY)).toBeCloseTo(place, 0);
  await page.goto("studio/");
  await page.locator("html[data-ready]").waitFor();
  await page.goBack();
  await page.locator("html[data-ready]").waitFor();
  await expect(story(page)).toHaveAttribute("data-step", "swap");

  // An address with a step opens that step.
  await page.goto("studio/");
  await page.locator("html[data-ready]").waitFor();
  await page.goto(`${PATH}#result`);
  await page.locator("html[data-ready]").waitFor();
  await expect(story(page)).toHaveAttribute("data-step", "result");
});

test("a browser that forbids all storage shows the story as well", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "sessionStorage", {
      get: () => {
        throw new DOMException("Access is denied.", "SecurityError");
      },
    });
  });
  await openPage(page, PATH);
  await goToStep(page, "net");
  await page.reload();
  await page.locator("html[data-ready]").waitFor();
  await expect(story(page)).toHaveAttribute("data-step", "net"); // from the address
});

test.describe("with a finger", () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true });

  test("a swipe up over the chip scrolls on, and one sideways moves the thermometer or the line", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "Playwright can only swipe for real in Chromium");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openPage(page, PATH);
    const client = await page.context().newCDPSession(page);
    const swipe = async (from: { x: number; y: number }, across: number, up: number) => {
      const touch = (type: "touchStart" | "touchMove", part: number) =>
        client.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: [{ x: from.x + across * part, y: from.y - up * part }],
        });
      await touch("touchStart", 0);
      for (let i = 1; i <= 15; i++) await touch("touchMove", i / 15);
      await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    const top = () => page.evaluate(() => scrollY);
    const middleOf = async (selector: string) => {
      const { x, y, width, height } = (await page.locator(selector).boundingBox())!;
      return { x: x + width / 2, y: y + height / 2 };
    };
    const value = async (slider: ReturnType<typeof line>) =>
      Number(await slider.getAttribute("aria-valuenow"));

    await goToStep(page, "cool");
    const hot = { ...(await middleOf("#thermometer")) };
    const before = await top();
    await swipe(hot, 90, 0);
    const warm = await value(thermometer(page));
    expect(warm).toBeGreaterThan(110);
    expect(await top()).toBe(before);

    await goToStep(page, "result");
    const place = await top();
    await swipe(await middleOf(".compare"), -80, 0);
    const moved = await value(line(page));
    expect(moved).toBeLessThan(40);
    expect(await top()).toBe(place);
    // Up and down belongs to the page, also over the chip and its line.
    await swipe(await middleOf(".compare"), 0, 180);
    await expect.poll(top).toBeGreaterThan(place + 60);
    expect(await value(line(page))).toBe(moved);
  });
});

// --- The parts that open on click

test("the code on the page is the code in the file", async ({ page }) => {
  await goTo(page, PATH);
  await openAll(page);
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
  await goTo(page, PATH);
  await openAll(page);
  const constant = (name: string) =>
    Number(new RegExp(`const ${name}.* = ([\\d_.]+);`).exec(source)![1].replaceAll("_", ""));
  const [hottest, coldest] = [constant("HOTTEST") / 1000, constant("COLDEST")];
  const text = await textOf(page);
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
  await goTo(page, PATH);
  await openAll(page);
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
  await goTo(page, PATH);
  await openAll(page);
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
  const text = await textOf(page);
  expect(text).toContain(`${count} of the 336 nets of the multiplier have four ends or more.`);
  const short = (nm: number) =>
    `${(nm / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })} µm`;
  expect(text).toContain(`They come out ${short(sums.many)} longer than estimated.`);
  expect(text).toContain(`come out ${short(-sums.few)} shorter`);
});

test("the table holds the measured numbers, and no row for what nobody has measured", async ({
  page,
}) => {
  await goTo(page, PATH);
  await openAll(page);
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
  await expect(page.getByText("not measured yet")).toHaveCount(0);
});

test("each box is as large as its caption says", async ({ page }) => {
  await goTo(page, PATH);
  await openAll(page);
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

test("if the engine cannot start, the page says so and all steps can still be read", async ({
  page,
}) => {
  await page.route(/worker.*\.js/, (route) => route.abort());
  await page.goto(PATH);
  await expect(page.locator("#stopped")).toHaveText(
    "The build stopped. The engine stopped: it could not start",
  );
  await expect(chip(page)).toBeHidden();
  await expect(page.locator(".card").filter({ visible: true })).toHaveCount(5);
  await expect(page.locator(".card > .still").filter({ visible: true })).toHaveCount(5);
  await page.locator("summary", { hasText: "The code" }).click();
  await expect(page.locator("pre")).toBeVisible();
});

test("without JavaScript, every step has a still picture, and the parts open", async ({
  browser,
}) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.goto(PATH);
  await expect(page.getByText("the script did not start")).toBeVisible();
  await expect(page.locator(".card > .still").filter({ visible: true })).toHaveCount(5);
  await expect(page.locator(".card :is(button, .hint)").filter({ visible: true })).toHaveCount(0);
  // The numbers in the still texts are those of the recording.
  const [first, last] = [atRandom(1), stageOf(1, "place").last].map((step) => playedTo(1, step));
  await expect(page.locator("#moves")).toHaveText(write(last.moves));
  await expect(page.locator("#saved")).toHaveText(
    `${Math.round(100 * (1 - last.estimate / estimateOf(1, first)))}%`,
  );
  await page.locator("summary", { hasText: "The code" }).click();
  await expect(page.locator("pre")).toBeVisible();
  await page.close();
});
