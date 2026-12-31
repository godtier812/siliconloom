/** Tests the built studio page in a real browser. */
import { expect, type Page, test } from "playwright/test";
import saved from "../../engine/test/expected/chip-results.json" with { type: "json" };
import { frameFor, nameBoxes } from "../src/chip/draw.ts";
import { nameSpots } from "../src/chip/names.ts";
import { endPlace } from "../src/chip/places.ts";
import { ChipRun } from "../src/chip/run.ts";
import {
  chipFor,
  conflictsOf,
  lengthsOf,
  playedTo,
  type Played,
  stageOf,
  wireSteps,
} from "./chip-played.ts";
import { EXACT_DRAWINGS, openPage, problems } from "./open.ts";
import { colorsAt } from "./pixels.ts";

const write = (number: number) => number.toLocaleString("en-US");
const um = (nm: number) => (nm / 1000).toFixed(1);
const timeline = (page: Page) => page.getByRole("slider", { name: "Step of the build" });
const play = (page: Page) => page.locator("#play");
const lastStep = (seed: number) => chipFor(seed).log!.eventCount;
const random = (from: number, to: number) => from + Math.floor(Math.random() * (to - from + 1));

const open = (page: Page) => openPage(page, "studio/");

/** The place in the picture of a point on the chip, with the page's own scale. */
async function placeOf(page: Page, seed: number, at: { x: number; y: number }) {
  const { x, y } = await frameOf(page, seed);
  return [x(at.x), y(at.y)] as const;
}

/** Opens the page and stops the first replay, which starts by itself. */
async function openPaused(page: Page): Promise<void> {
  await open(page);
  await timeline(page).press("Home");
  await expect(page.locator("#step")).toHaveText(`Step 0 of ${write(lastStep(1))}`);
}

async function stepOf(page: Page): Promise<number> {
  const text = await page.locator("#step").innerText();
  return Number(/^Step ([\d,]+) of/.exec(text)![1].replaceAll(",", ""));
}

/** Goes to an exact step with the keyboard alone, from the closest start of a stage. */
async function jumpTo(page: Page, seed: number, step: number): Promise<void> {
  const stages = (["floorplan", "place", "route", "check", "signals"] as const).map(
    (stage) => stageOf(seed, stage).first,
  );
  const from = stages.findLastIndex((first) => first <= step);
  await timeline(page).press(from === -1 ? "Home" : String(from + 1));
  const way = step - (stages[from] ?? 0);
  for (let i = 0; i < Math.floor(way / 100); i++) await page.keyboard.press("PageUp");
  for (let i = 0; i < way % 100; i++) await page.keyboard.press("ArrowRight");
  expect(await stepOf(page)).toBe(step);
}

/** Everything a visitor sees of one step: all numbers and texts, and every pixel of both drawings. */
async function everythingShown(page: Page) {
  await timeline(page).focus();
  return {
    texts: await page.locator("#player :is(.numbers, .now, #about-cloth)").allInnerTexts(),
    spoken: await timeline(page).getAttribute("aria-valuetext"),
    description: await page.locator("#picture").getAttribute("aria-label"),
    pixels: await page.evaluate(() =>
      Promise.all(
        ["#picture", "#cloth"].map(async (id) => {
          const canvas = document.querySelector<HTMLCanvasElement>(id)!;
          const { width, height } = canvas;
          const { data } = canvas.getContext("2d")!.getImageData(0, 0, width, height);
          const hash = await crypto.subtle.digest("SHA-256", data);
          return [id, width, height, new Uint8Array(hash).join(" ")];
        }),
      ),
    ),
  };
}

/**
 * For every pixel of the picture: 1 to 4 if it has the color of met1 to met4, in any brightness, "w" for
 * white, and "." for everything else. `density` says how many pixels one unit of the layout has.
 */
function colorMap(
  page: Page,
): Promise<{ width: number; height: number; density: number; map: string }> {
  return page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>("#picture")!;
    const { width, height } = canvas;
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, width, height);
    const style = getComputedStyle(document.documentElement);
    const layers = [1, 2, 3, 4].map((n) => {
      const color = style.getPropertyValue(`--met${n}`).trim();
      return [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
    });
    /** A color without its brightness: how much stronger each part is than the weakest one. */
    const tint = ([r, g, b]: number[]) => {
      const [low, high] = [Math.min(r, g, b), Math.max(r, g, b)];
      return high === 0 ? [0, 0, 0] : [(r - low) / high, (g - low) / high, (b - low) / high];
    };
    const tints = layers.map(tint);
    let map = "";
    for (let i = 0; i < data.length; i += 4) {
      const pixel = [data[i], data[i + 1], data[i + 2]];
      const [low, high] = [Math.min(...pixel), Math.max(...pixel)];
      if (low > 250) map += "w";
      else if (high < 45 || (high - low) / high < 0.42) map += ".";
      else {
        const own = tint(pixel);
        const far = tints.map((other) => Math.hypot(...own.map((part, k) => part - other[k])));
        map += String(far.indexOf(Math.min(...far.slice(0, 3))) + 1);
      }
    }
    return { width, height, density: width / canvas.clientWidth, map };
  });
}

test.afterEach(({ page }) => {
  expect(problems.get(page) ?? []).toEqual([]);
});

test("it builds seed 1 by itself, replays it, and shows every check", async ({ page }) => {
  await open(page);
  await expect(page).toHaveTitle("Studio: a 4-bit adder | SiliconLoom");
  await expect(play(page)).toHaveText("Pause");
  await expect(page.locator("#built")).toHaveText(
    /^20 gates and 29 nets, built on this device in (under 1|\d+) ms\.$/,
  );
  await expect(play(page)).toHaveText("Replay", { timeout: 30_000 });
  expect(await stepOf(page)).toBe(lastStep(1));

  // The hash of the chip in the browser, of the same chip built here, and of the saved one.
  const { hash, checks } = chipFor(1);
  await expect(page.locator("#hash")).toHaveText(hash);
  expect(saved.adder4["seed 1"]).toBe(hash);
  await expect(page.locator("#verdict")).toHaveText("Same as the saved chip for seed 1.");

  const rows = await page.locator("#findings tbody tr").evaluateAll((all) =>
    all.map((row) => {
      const [title, status] = row.children;
      const [name, small] = title.childNodes;
      return [name.textContent, small.textContent, status.textContent];
    }),
  );
  expect(rows).toEqual(checks.map(({ name, summary, status }) => [name, summary, status]));
  expect(rows.map(([, , status]) => status)).toEqual([
    ...Array<string>(6).fill("passed"),
    ...Array<string>(3).fill("not run"),
  ]);
  const times = await page.locator("#times").innerText();
  expect(times).toMatch(/Floorplan\s+(under 1|\d+) ms\s+Place\s+\d+ ms\s+Route\s+(under 1|\d+) ms/);
});

test("a failed check is shown as failed, and then no signals run", async ({ page }) => {
  // No real build fails a check, so this changes the worker's answer on its way to the page.
  const FAULT = "Net a0 does not reach pin A of gate one0.";
  await page.addInitScript((fault) => {
    const Real = window.Worker;
    window.Worker = class extends Real {
      override set onmessage(listener: ((event: MessageEvent) => void) | null) {
        super.onmessage = (event: MessageEvent) => {
          const news = event.data as {
            kind: string;
            chip?: { checks: { id: string; status: string; summary: string; faults: object[] }[] };
          };
          const check = news.chip?.checks.find(({ id }) => id === "open");
          if (check)
            Object.assign(check, {
              status: "failed",
              summary: "1 fault.",
              faults: [{ message: fault }],
            });
          listener?.(event);
        };
      }
    };
  }, FAULT);
  await openPaused(page);
  const row = page.locator("#findings tr", { hasText: "Opens" });
  await expect(row.locator("td")).toHaveText("failed");
  await expect(row).toBeVisible(); // the part with the findings has opened by itself
  await expect(row).toContainText(FAULT);
  await expect(page.locator("#findings td", { hasText: "failed" })).toHaveCount(1);
  await expect(page.locator("#findings td", { hasText: "passed" })).toHaveCount(5);

  await timeline(page).press("4");
  await expect(page.locator("#there")).toHaveText("1 check failed, 5 passed and 3 did not run.");
  const failed = page.locator('#checks li[data-status="failed"]');
  await expect(failed).toHaveText("Opens");
  await expect(page.locator('#checks li[data-status="passed"]')).toHaveCount(5);
  // A cross and a color of its own, and no tick as for the others.
  const sign = await failed.evaluate((item) => getComputedStyle(item, "::before").content);
  expect(sign).toContain("×");

  await timeline(page).press("End");
  await expect(page.locator("#there")).toHaveText(
    "The check found a fault, so no signals run through this chip.",
  );
  await expect(page.locator("#goes-in")).toHaveText("– + – + –");
  await expect(page.locator("#reads")).toHaveText("–");
});

test("one short line says that these chips cannot be manufactured yet", async ({ page }) => {
  await openPaused(page);
  await expect(page.locator("footer > p").first()).toHaveText(
    "These chips cannot be manufactured yet.",
  );
  await expect(page.locator("footer > p").first()).toBeVisible();
});

test("an address with a seed opens that chip", async ({ page }) => {
  await openPage(page, "studio/?seed=17");
  await expect(page.locator("#seed")).toHaveValue("17");
  await expect(page.locator("#hash")).toHaveText(chipFor(17).hash);
  await expect(page.locator("#verdict")).toHaveText("Same as the saved chip for seed 17.");
});

test("an address with something else than a seed opens the first chip, and says so", async ({
  page,
}) => {
  for (const wrong of ["seventeen", "-3", "1.5", "99999999999999999999", ""]) {
    await openPage(page, `studio/?seed=${wrong}`);
    await expect(page.locator("#hash"), wrong).toHaveText(chipFor(1).hash);
    await expect(page.locator("#seed-problem"), wrong).toContainText(
      "The seed must be a whole number",
    );
  }
});

test("jumping to a random step shows exactly the same as playing to that step", async ({
  page,
  browser,
}, info) => {
  test.slow();
  await page.addInitScript(EXACT_DRAWINGS);
  await open(page);
  // Anywhere from the middle of placing to the last signals.
  const target = random(3000, lastStep(1) - 200);
  // The page clicks its own button in the frame that passes the target, because on a busy computer a
  // click from outside could come after the end.
  await page.evaluate(
    (step) =>
      new Promise<void>((resolve) => {
        const look = () => {
          const [now] = document.querySelector("#step")!.textContent.split(" of ");
          if (Number(now.replace(/\D/g, "")) <= step) {
            requestAnimationFrame(look);
            return;
          }
          document.querySelector<HTMLButtonElement>("#play")!.click();
          resolve();
        };
        look();
      }),
    target,
  );
  await expect(play(page)).toHaveText("Play");
  const step = await stepOf(page);
  info.annotations.push({ type: "random step", description: String(step) });
  console.log(`${info.project.name}: played to step ${step}`);
  expect(step).toBeGreaterThan(target);
  expect(step).toBeLessThan(lastStep(1));
  const played = await everythingShown(page);

  const other = await browser.newPage();
  await other.addInitScript(EXACT_DRAWINGS);
  await openPaused(other);
  await jumpTo(other, 1, step);
  expect(await everythingShown(other)).toEqual(played);
  await other.keyboard.press("ArrowRight");
  await other.keyboard.press("ArrowLeft"); // coming back from the other side gives the same picture
  expect(await everythingShown(other)).toEqual(played);
  await other.keyboard.press("Home");
  const start = await everythingShown(other);
  for (const i of [0, 1]) expect(start.pixels[i]).not.toEqual(played.pixels[i]);
  expect(problems.get(other)).toEqual([]);
  await other.close();
});

test("the numbers match a second reading of the recording, at random steps", async ({ page }) => {
  await openPaused(page);
  const place = stageOf(1, "place");
  for (const step of [place.first + 21, random(place.first + 30, place.last), place.last]) {
    await jumpTo(page, 1, step);
    const { estimate, temperature, moves } = playedTo(1, step);
    await expect(page.locator("#estimate")).toHaveText(um(estimate));
    const digits = temperature < 1000 ? 2 : 1;
    await expect(page.locator("#temperature")).toHaveText((temperature / 1000).toFixed(digits));
    await expect(page.locator("#moves")).toHaveText(write(moves));
  }
  const route = stageOf(1, "route");
  for (const step of [route.first, random(route.first + 5, route.last), route.last]) {
    await jumpTo(page, 1, step);
    const state = playedTo(1, step);
    const lengths = lengthsOf(state);
    for (const layer of [1, 2, 3, 4]) {
      const length = lengths[layer - 1];
      await expect(page.locator(`#met${layer}`)).toHaveText(
        length === 0 ? "none" : `${um(length)} µm`,
      );
    }
    await expect(page.locator("#conflicts")).toHaveText(String(conflictsOf(state).length));
  }
});

test("while the carry runs through the adder, the outputs read wrong sums before the right one", async ({
  page,
}) => {
  await openPaused(page);
  const { first, last } = stageOf(1, "signals");
  const { ports } = chipFor(1).layout.design;
  const read = (values: number[], pattern: RegExp) => {
    const bits = ports.filter(({ name }) => pattern.test(name)).map(({ net }) => values[net]);
    return bits.includes(-1) ? "–" : String(bits.reduce((sum, bit, i) => sum + bit * 2 ** i, 0));
  };
  const seen: string[] = [];
  await jumpTo(page, 1, first);
  for (let step = first; step <= last; step++) {
    const { values } = playedTo(1, step);
    const inputs = [/^a\d/, /^b\d/, /^cin/].map((pattern) => read(values, pattern));
    await expect(page.locator("#goes-in")).toHaveText(inputs.join(" + "));
    const reads = read(values, /^(s\d|cout)$/);
    await expect(page.locator("#reads")).toHaveText(reads);
    if (seen.at(-1) !== reads) seen.push(reads);
    if (step < last) await page.keyboard.press("ArrowRight");
  }
  expect(seen).toEqual(["–", "15", "14", "12", "8", "0", "16"]);
});

/** Turns places on the chip into pixels of the picture, with the page's own scale. */
async function frameOf(page: Page, seed: number) {
  const { width, height } = (await page.locator("#picture").boundingBox())!;
  const frame = frameFor(chipFor(seed).layout.floorplan.core, width, height);
  const x = (nm: number) => frame.left + frame.scale * nm;
  const y = (nm: number) => frame.bottom - frame.scale * nm;
  return { frame, x, y };
}

test("before the first wire, gates lie at their places and loose threads join their pins", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 1200 });
  await openPaused(page);
  const { layout } = chipFor(1);
  const { design, floorplan } = layout;
  const { frame, x, y } = await frameOf(page, 1);
  const { last } = stageOf(1, "place");
  await jumpTo(page, 1, last);
  const { gates } = playedTo(1, last);
  const bright = (color: number[]) => (color[0] + color[1] + color[2]) / 3;

  // Nine points inside each gate, and on free sites. Threads cross some of them, but never most.
  const covered = new Set<string>();
  const spots: { x: number; y: number; isGate: boolean }[] = [];
  gates.forEach(({ site, row }, id) => {
    const wide = design.gates[id].cell === "xor2_1" ? 7 : 5;
    for (let k = 0; k < wide; k++) covered.add(`${row} ${site + k}`);
    spots.push({ x: (site + wide / 2) * 460, y: (row + 0.5) * 2720, isGate: true });
  });
  for (let row = 0; row < floorplan.rows.length; row++) {
    for (let site = 1; site < floorplan.sitesPerRow - 1; site++) {
      if ([-1, 0, 1].some((k) => covered.has(`${row} ${site + k}`))) continue;
      spots.push({ x: (site + 0.5) * 460, y: (row + 0.5) * 2720, isGate: false });
    }
  }
  const points = spots.flatMap((spot) =>
    [-1, 0, 1].flatMap((dx) =>
      [-1, 0, 1].map((dy) => {
        const across = dx * (spot.isGate ? 700 : 150);
        return [x(spot.x + across), y(spot.y + dy * 500)] as const;
      }),
    ),
  );
  const colors = await colorsAt(page, "#picture", points);
  const middle = spots.map(
    (_, i) =>
      colors
        .slice(9 * i, 9 * i + 9)
        .map(bright)
        .sort((a, b) => a - b)[4],
  );
  // The patch of a gate is a little lighter than the empty chip.
  const wrong = spots.filter(({ isGate }, i) => middle[i] > 23 !== isGate);
  expect(spots.filter(({ isGate }) => !isGate).length).toBeGreaterThan(20);
  expect(wrong).toEqual([]);

  // The lowest point of each thread, which sags a little.
  const moment = {
    site: Int32Array.from(gates, ({ site }) => site),
    row: Int32Array.from(gates, ({ row }) => row),
  };
  const threads = design.nets.flatMap(({ driver, sinks }) =>
    sinks.map((sink) => {
      const [a, b] = [driver, sink].map((end) => endPlace(layout, moment, end)!);
      const long = frame.scale * Math.hypot(a.x - b.x, a.y - b.y);
      const sag = Math.min(26, 0.09 * long);
      return [(x(a.x) + x(b.x)) / 2, (y(a.y) + y(b.y)) / 2 + sag / 2] as const;
    }),
  );
  const around = threads.flatMap(([px, py]) =>
    [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => [px + dx, py + dy] as const)),
  );
  const lit = await colorsAt(page, "#picture", around);
  const seen = threads.filter(
    (_, i) => Math.max(...lit.slice(9 * i, 9 * i + 9).map(bright)) > 60,
  ).length;
  // The name of a gate may cover one or two.
  expect(seen).toBeGreaterThanOrEqual(threads.length - 2);
});

test("every port has its own name and the value of its net, and wires at 0 are darker", async ({
  page,
}) => {
  // Remembers what is written into the picture since it was last cleared.
  await page.addInitScript(() => {
    const own = CanvasRenderingContext2D.prototype;
    const texts: [string, number][] = [];
    (window as unknown as { texts: typeof texts }).texts = texts;
    const wrap = (
      name: "fillText" | "clearRect",
      note: (canvas: Element, words: unknown[]) => void,
    ) => {
      const real = Reflect.get(own, name) as (...words: unknown[]) => unknown;
      Object.defineProperty(own, name, {
        value: new Proxy(real, {
          apply(method, context: CanvasRenderingContext2D, words: unknown[]) {
            if (context.canvas.id === "picture") note(context.canvas, words);
            return Reflect.apply(method, context, words);
          },
        }),
      });
    };
    wrap("clearRect", () => (texts.length = 0));
    wrap("fillText", (_, words) => texts.push([words[0] as string, words[1] as number]));
  });
  await openPaused(page);
  const { ports } = chipFor(1).layout.design;
  const places = new Map(chipFor(1).layout.floorplan.ports.map(({ port, at }) => [port, at]));
  const { x, y } = await frameOf(page, 1);
  for (const step of [stageOf(1, "check").last, lastStep(1)]) {
    await jumpTo(page, 1, step);
    const { values, pieces } = playedTo(1, step);
    const texts = await page.evaluate(
      () => (window as unknown as { texts: [string, number][] }).texts,
    );
    for (const { name, net } of ports) {
      const text = values[net] === -1 ? name : `${name}=${values[net]}`;
      const found = texts.filter(([written]) => written === text);
      expect(found, text).toHaveLength(1);
      expect(found[0][1]).toBeCloseTo(x(places.get(name)!.x), 0);
    }
    if (values.includes(-1)) continue;
    // Beside the light core of a 1, a wire keeps its full color. A 0 has less than half of it.
    const upper = pieces.filter(({ isVia, layer, y1, y2 }) => {
      return !isVia && layer === 2 && Math.abs(y2 - y1) > 2000;
    });
    const colors = await colorsAt(
      page,
      "#picture",
      upper.map(({ x1, y1, y2 }) => [x(x1), y((y1 + y2) / 2)] as const),
    );
    const reds = (value: number) =>
      upper
        .flatMap(({ net }, i) => (values[net] === value ? [colors[i][0]] : []))
        .sort((a, b) => a - b);
    const [dark, light] = [reds(0), reds(1)];
    expect(dark.length).toBeGreaterThan(3);
    expect(light.length).toBeGreaterThan(3);
    expect(dark[Math.floor(dark.length / 2)]).toBeLessThan(125);
    expect(light[Math.floor(light.length / 2)]).toBeGreaterThan(190);
  }
});

test("a wire shows from the very step that draws it", async ({ page }) => {
  await openPaused(page);
  const steps = wireSteps(1).slice(0, 8);
  expect(steps).toHaveLength(8);
  // Red as met2, or light as the core of the newest wire.
  const isWire = ([red, , blue]: number[]) => red > 110 && (red - blue > 50 || blue > 150);
  let atOnce = 0;
  for (const wire of steps) {
    const place = await placeOf(page, 1, wire);
    await jumpTo(page, 1, wire.step - 1);
    const [before] = await colorsAt(page, "#picture", [place]);
    expect(isWire(before), `step ${wire.step - 1}`).toBe(false);
    await page.keyboard.press("ArrowRight");
    const [after] = await colorsAt(page, "#picture", [place]);
    if (isWire(after)) atOnce++;
  }
  // The name of a gate may cover one or two of them.
  expect(atOnce).toBeGreaterThanOrEqual(6);
});

test("a white diamond surrounds every place that several nets want, and nothing else", async ({
  page,
}) => {
  await openPaused(page);
  const { first, last } = stageOf(1, "route");
  const steps = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const count = (step: number) => conflictsOf(playedTo(1, step)).length;
  const most = steps.reduce((best, step) => (count(step) > count(best) ? step : best));
  await jumpTo(page, 1, most);
  const conflicts = conflictsOf(playedTo(1, most)).map((key) => key.split(" ").map(Number));
  expect(conflicts.length).toBeGreaterThan(3);
  const { frame, x, y } = await frameOf(page, 1);
  const reach = Math.max(6, frame.scale * 520);
  const corners = conflicts.map(([, cx, cy]) =>
    [-1, 1].flatMap((way) => [
      [x(cx) + (way * reach) / 2, y(cy) + reach / 2] as const,
      [x(cx) + (way * reach) / 2, y(cy) - reach / 2] as const,
    ]),
  );
  let whites = 0;
  for (const edges of corners) {
    const colors = await colorsAt(page, "#picture", edges);
    // The name of a gate may cover half of a diamond, but never all of it.
    const white = colors.filter((color) => Math.min(...color.slice(0, 3)) > 200).length;
    expect(white).toBeGreaterThanOrEqual(2);
    whites += white;
  }
  expect(whites).toBeGreaterThan(3.2 * conflicts.length);
  // Without a conflict, there is no white inside the chip at all.
  await jumpTo(page, 1, last);
  expect(count(last)).toBe(0);
  const { map, width, density } = await colorMap(page);
  const [top, bottom] = [y(chipFor(1).layout.floorplan.core.y2), y(0)].map((at) =>
    Math.round(at * density),
  );
  expect(map.slice(top * width, bottom * width).includes("w")).toBe(false);
});

/** The drawn width of a wire on met1 to met4, and the radius of a knot, in pixels. */
const widthOf = (layer: number, scale: number) => scale * (layer <= 2 ? 140 : 300);
const radiusOf = (lower: number, scale: number) => scale * (lower === 0 ? 120 : 160);

test("the picture shows the metal of the recording in the color of its layer, and no other metal", async ({
  page,
}) => {
  test.slow();
  await page.setViewportSize({ width: 1600, height: 1200 });
  await openPaused(page);
  const { frame, x, y } = await frameOf(page, 1);
  const route = stageOf(1, "route");
  for (const step of [
    stageOf(1, "place").last,
    random(route.first + 20, route.last - 20),
    route.last,
  ]) {
    await jumpTo(page, 1, step);
    const { width, height, density, map } = await colorMap(page);
    const state = playedTo(1, step);
    const at = (px: number, py: number) =>
      map[Math.floor(py * density) * width + Math.floor(px * density)];

    // Every pixel with the color of a layer has to lie on metal of that layer.
    const allowed = Array.from({ length: 5 }, () => new Uint8Array(width * height));
    const allow = (
      layer: number,
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      reach: number,
    ) => {
      const [left, right] = [Math.min(x1, x2) - reach, Math.max(x1, x2) + reach];
      const [top, bottom] = [Math.min(y1, y2) - reach, Math.max(y1, y2) + reach];
      for (let row = Math.floor(top * density); row <= bottom * density; row++) {
        for (let column = Math.floor(left * density); column <= right * density; column++) {
          allowed[layer][row * width + column] = 1;
        }
      }
    };
    for (const piece of state.pieces) {
      const [x1, y1, x2, y2] = [x(piece.x1), y(piece.y1), x(piece.x2), y(piece.y2)];
      const reach = piece.isVia
        ? radiusOf(piece.layer, frame.scale) + 1.5
        : widthOf(piece.layer, frame.scale) / 2 + 1.5;
      // A knot has the color of the upper one of its two layers.
      allow(piece.isVia ? piece.layer + 1 : piece.layer, x1, y1, x2, y2, reach);
    }
    // Letters are left out, because some systems smooth them with colored edges.
    const run = new ChipRun(chipFor(1));
    const names = await namesOf(page, run, step);
    const { x2, y2 } = chipFor(1).layout.floorplan.core;
    const isLetter = (px: number, py: number) =>
      px < x(0) - 6 ||
      px > x(x2) + 6 ||
      py < y(y2) - 6 ||
      py > y(0) + 6 ||
      names.some(
        (box) =>
          px > box.x - 4 &&
          px < box.x + box.width + 4 &&
          py > box.y - 4 &&
          py < box.y + box.height + 4,
      );
    let extra = 0;
    let colored = 0;
    for (let i = 0; i < map.length; i++) {
      const layer = Number(map[i]);
      if (!(layer >= 1)) continue;
      if (isLetter((i % width) / density, Math.floor(i / width) / density)) continue;
      colored++;
      if (allowed[layer][i] === 0) extra++;
    }
    expect({ step, extra }).toEqual({ step, extra: 0 });
    if (state.pieces.length === 0) {
      expect(colored).toBe(0);
      continue;
    }

    // And every wire has to be there, wherever nothing else may lie on top of it.
    const covers = [
      ...state.pieces.flatMap((piece) => {
        const higher = piece.isVia ? piece.layer + 1 : piece.layer;
        const reach = piece.isVia
          ? radiusOf(piece.layer, frame.scale) + 3
          : widthOf(piece.layer, frame.scale) + 3;
        return [{ layer: higher + (piece.isVia ? 0.5 : 0), piece, reach }];
      }),
    ];
    const conflicts = conflictsOf(state).map((key) => key.split(" ").map(Number));
    let [looked, points] = [0, 0];
    for (const wire of state.pieces.filter(({ isVia }) => !isVia)) {
      const [x1, y1, x2, y2] = [x(wire.x1), y(wire.y1), x(wire.x2), y(wire.y2)];
      const parts = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 4);
      const counts = { right: 0, wrong: 0 };
      for (let i = 0; i <= parts; i++) {
        const [px, py] = [x1 + ((x2 - x1) * i) / parts, y1 + ((y2 - y1) * i) / parts];
        const isCovered =
          covers.some(({ layer, piece, reach }) => {
            if (layer <= wire.layer) return false;
            const [left, right] = [
              Math.min(x(piece.x1), x(piece.x2)),
              Math.max(x(piece.x1), x(piece.x2)),
            ];
            const [top, bottom] = [
              Math.min(y(piece.y1), y(piece.y2)),
              Math.max(y(piece.y1), y(piece.y2)),
            ];
            return (
              px > left - reach && px < right + reach && py > top - reach && py < bottom + reach
            );
          }) ||
          names.some(
            (box) =>
              px > box.x - 4 &&
              px < box.x + box.width + 4 &&
              py > box.y - 4 &&
              py < box.y + box.height + 4,
          ) ||
          conflicts.some(([, cx, cy]) => Math.abs(x(cx) - px) + Math.abs(y(cy) - py) < 26);
        if (isCovered) continue;
        // The stitches across a thread are dark, so a few points may miss the color.
        const near = [at(px, py), at(px + 1, py), at(px, py + 1), at(px - 1, py), at(px, py - 1)];
        if (near.includes(String(wire.layer))) counts.right++;
        else counts.wrong++;
      }
      looked += counts.right;
      points += parts + 1;
      expect(counts.wrong, `step ${step}, net ${wire.net}, met${wire.layer}`).toBe(0);
    }
    // Enough of the metal has to be in the open, or this test would look at nothing.
    expect(looked, `step ${step}`).toBeGreaterThan(points / 3);
  }
});

/** Where the names of all gates lie, measured with the fonts of this browser. */
async function namesOf(page: Page, run: ChipRun, step: number) {
  const { width, height } = (await page.locator("#picture").boundingBox())!;
  const { core } = run.chip.layout.floorplan;
  const frame = frameFor(core, width, height);
  const font = width < 560 ? 9.5 : 12.5;
  const widths = await page.evaluate((font) => {
    const context = document.createElement("canvas").getContext("2d")!;
    context.font = `500 ${font}px Jost`;
    return ["AND", "OR", "XOR"].map((name) => context.measureText(name).width);
  }, font);
  const sizes = Object.fromEntries(
    ["and2_1", "or2_1", "xor2_1"].map((cell, i) => [
      cell,
      { width: widths[i], height: 0.72 * font },
    ]),
  );
  const inNm = Object.fromEntries(
    Object.entries(sizes).map(([cell, size]) => [
      cell,
      { width: size.width / frame.scale, height: size.height / frame.scale },
    ]),
  );
  return nameBoxes(
    run,
    frame,
    run.replay.momentAt(step),
    nameSpots(run, inNm),
    (cell) => sizes[cell],
  );
}

for (const [name, viewport] of [
  ["a desktop", { width: 1280, height: 900 }],
  ["a phone", { width: 390, height: 844 }],
] as const) {
  test(`on ${name}, no wire covers the name of a gate, for several chips and at random steps`, async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize(viewport);
    await openPaused(page);
    for (const seed of [1, 2, random(3, 100)]) {
      if (seed > 1) {
        await page.locator("#seed").fill(String(seed));
        await page.locator("#seed").press("Enter");
      }
      await expect(page.locator("#hash")).toHaveText(chipFor(seed).hash);
      const run = new ChipRun(chipFor(seed));
      const route = stageOf(seed, "route");
      for (const step of [random(route.first + 100, route.last), stageOf(seed, "check").last]) {
        await jumpTo(page, seed, step);
        const { width, density, map } = await colorMap(page);
        const boxes = await namesOf(page, run, step);
        expect(boxes).toHaveLength(20);
        for (const box of boxes) {
          let covered = 0;
          const [left, right] = [box.x * density, (box.x + box.width) * density];
          const [top, bottom] = [box.y * density, (box.y + box.height) * density];
          for (let row = Math.floor(top); row < bottom; row++) {
            for (let column = Math.floor(left); column < right; column++) {
              if (/[1-4w]/.test(map[row * width + column])) covered++;
            }
          }
          expect(covered, `seed ${seed}, step ${step}, gate ${box.gate}`).toBe(0);
        }
        // The names themselves are there: light letters in every box.
        const light = await page.evaluate((boxes) => {
          const canvas = document.querySelector<HTMLCanvasElement>("#picture")!;
          const context = canvas.getContext("2d")!;
          const density = canvas.width / canvas.clientWidth;
          return boxes.map((box) => {
            const [x, y, width, height] = [box.x, box.y, box.width, box.height].map(
              (n) => n * density,
            );
            const { data } = context.getImageData(x, y, width, height);
            let pixels = 0;
            for (let i = 0; i < data.length; i += 4) if (data[i] > 170) pixels++;
            return pixels / (data.length / 4);
          });
        }, boxes);
        for (const share of light) expect(share).toBeGreaterThan(0.1);
      }
    }
  });
}

test("another seed builds another chip, and what is not a seed is refused", async ({ page }) => {
  await openPaused(page);
  const box = page.getByRole("textbox", { name: "Seed" });
  await box.fill("4242");
  await page.getByRole("button", { name: "Build", exact: true }).click();
  await expect(page.locator("#hash")).toHaveText(chipFor(4242).hash);
  await expect(page.locator("#verdict")).toHaveText("Seed 4242 has no saved chip to compare with.");
  await expect(page.locator("#step")).toContainText(` of ${write(lastStep(4242))}`);
  await expect(play(page)).toHaveText("Pause"); // the new replay starts by itself

  for (const wrong of ["", "-1", "1.5", "adder", "9007199254740992"]) {
    await box.fill(wrong);
    await box.press("Enter");
    await expect(page.getByText("The seed must be a whole number from 0 to")).toBeVisible();
    await expect(box).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#hash")).toHaveText(chipFor(4242).hash);
  }
  await box.fill("100");
  await box.press("Enter");
  await expect(page.locator("#verdict")).toHaveText("Same as the saved chip for seed 100.");
  await expect(page.getByText("The seed must be a whole number from 0 to")).toBeHidden();
});

test("of several builds in a row, only the last one shows", async ({ page }) => {
  await openPaused(page);
  await page.evaluate(() => {
    const box = document.querySelector<HTMLInputElement>("#seed")!;
    const form = document.querySelector<HTMLFormElement>("#controls")!;
    const hashes: string[] = [];
    Object.assign(window, { hashes });
    new MutationObserver(() => hashes.push(document.querySelector("#hash")!.textContent)).observe(
      document.querySelector("#hash")!,
      { childList: true },
    );
    for (const seed of ["5", "6", "7"]) {
      box.value = seed;
      form.requestSubmit();
    }
  });
  await expect(page.locator("#hash")).toHaveText(chipFor(7).hash);
  await page.waitForTimeout(500);
  const shown = await page.evaluate(() => (window as unknown as { hashes: string[] }).hashes);
  expect(shown).toEqual([chipFor(7).hash]);
});

test("a wrong saved hash is reported, not hidden", async ({ page }) => {
  const right = saved.adder4["seed 1"];
  const wrong = (right.startsWith("0") ? "1" : "0") + right.slice(1);
  await page.route("**/*.js", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replaceAll(right, wrong) });
  });
  await openPaused(page);
  await expect(page.locator("#verdict")).toHaveText("Different from the saved chip for seed 1!");
  await expect(page.locator("#hash")).toHaveText(right);
});

test("if the engine crashes, the page says at which stage, and offers a report to copy", async ({
  page,
  context,
  browserName,
}) => {
  // Only Chromium has a switch for this. In the others, either answer of the page is fine.
  if (browserName === "chromium") {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  }
  await openPaused(page);
  // The next worker finishes three stages and then dies.
  await page.route(/worker.*\.js/, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `onmessage = () => {
        for (const stage of ["read", "floorplan", "place"]) postMessage({ kind: "stage", stage, milliseconds: 1 });
        setTimeout(() => { throw new Error("planted by a test"); });
      };`,
    }),
  );
  await page.evaluate(() => {
    // The worker of the first build is still there and works. A build that is given up ends it.
    const box = document.querySelector<HTMLInputElement>("#seed")!;
    const form = document.querySelector<HTMLFormElement>("#controls")!;
    for (const seed of ["8", "9"]) {
      box.value = seed;
      form.requestSubmit();
    }
  });
  const failure = page.locator("#failure");
  await expect(failure).toBeVisible();
  await expect(page.locator("#failure-text")).toContainText(
    "With seed 9, the build stopped while wires were drawn. The engine stopped:",
  );
  await expect(page.locator("#failure-text")).toContainText("planted by a test");
  const report = await page.getByRole("textbox", { name: "Bug report" }).inputValue();
  expect(report).toMatch(
    /^SiliconLoom bug report\nDesign: adder4\nSeed: 9\nStage: route\nError: engine-mistake\. .*planted by a test.*\nBrowser: .+$/,
  );
  await expect(page.locator("#hash")).toHaveText(chipFor(1).hash); // the last good chip stays

  await page.getByRole("button", { name: "Copy the bug report" }).click();
  await expect(page.locator("#copied")).toHaveText(
    /^(Copied\.|Your browser does not allow this\..*)$/,
  );
  if (browserName === "chromium") {
    await expect(page.locator("#copied")).toHaveText("Copied.");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(report);
  }
  await page.unroute(/worker.*\.js/);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("#hash")).toHaveText(chipFor(9).hash);
  await expect(failure).toBeHidden();
  problems.set(page, []); // the browser also reports the planted error itself
});

test("if the first build cannot even start, the page says so and shows no numbers", async ({
  page,
}) => {
  await page.route(/worker.*\.js/, (route) => route.abort());
  await page.goto("studio/");
  await expect(page.locator("#failure")).toBeVisible();
  await expect(page.locator("#failure-text")).toHaveText(
    "With seed 1, the build stopped while the design was read. The engine stopped: it could not start",
  );
  await expect(page.locator("#player")).toBeHidden();
  await page.waitForTimeout(2500);
  await expect(page.locator("#problem")).toBeHidden(); // the script did start
});

test("the cloth shows what its caption says, and nothing of the future", async ({ page }) => {
  await openPaused(page);
  const colorsIn = (from: number, to: number) =>
    page.evaluate(
      ([from, to]) => {
        const canvas = document.querySelector<HTMLCanvasElement>("#cloth")!;
        const inside = canvas.width - 36;
        const left = Math.ceil(18 + from * inside);
        const { data } = canvas
          .getContext("2d")!
          .getImageData(left, 0, Math.floor(18 + to * inside) - left, canvas.height);
        const found = new Set<string>();
        for (let i = 0; i < data.length; i += 4) {
          const parts = [...data.slice(i, i + 3)].map((part) => part.toString(16).padStart(2, "0"));
          if (data[i + 3] === 255) found.add(`#${parts.join("")}`);
        }
        return [...found];
      },
      [from, to] as const,
    );
  const [MET1, MET2, WHITE, PLAIN] = ["#2f9bff", "#f4512c", "#ffffff", "#d9d2c2"];
  const run = new ChipRun(chipFor(1));
  const [, place, route, check] = run.track.sections;

  await jumpTo(page, 1, stageOf(1, "place").last);
  await expect(page.locator("#about-cloth")).toHaveText(
    /^Height of the cloth: the wire estimate, \d+\.\d µm for each stitch\.$/,
  );
  expect(await colorsIn(place.from + 0.01, place.to - 0.01)).toContain(PLAIN);
  expect(await colorsIn(route.from + 0.01, 1)).not.toContain(MET2);
  expect(await colorsIn(check.from + 0.01, 1)).not.toContain(PLAIN);

  await jumpTo(page, 1, stageOf(1, "route").last);
  await expect(page.locator("#about-cloth")).toHaveText(
    /^Colored stitches: wires, \d+\.\d µm each\. White: conflicts, one each\.$/,
  );
  const routed = await colorsIn(route.from + 0.01, route.to - 0.01);
  for (const color of [MET1, MET2, WHITE]) expect(routed).toContain(color);
  expect(await colorsIn(check.from + 0.01, 1)).not.toContain(PLAIN);
});

test("the keyboard alone can do everything", async ({ page, browserName }) => {
  await open(page);
  // On a Mac, Safari and WebKit only reach buttons with Option and Tab, unless a setting is on.
  const next = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  const reached: string[] = [];
  for (let i = 0; i < 30 && reached.at(-1) !== "footer link"; i++) {
    await page.keyboard.press(next);
    reached.push(
      await page.evaluate(() => {
        const element = document.activeElement!;
        if (getComputedStyle(element).outlineStyle === "none") {
          throw new Error(`No outline on ${element.outerHTML}`);
        }
        if (element.closest("header")) return "menu link";
        if (element.closest("footer")) return "footer link";
        return element.id || element.textContent.trim();
      }),
    );
  }
  const own = reached.filter((name) => !name.endsWith("link"));
  const parts = [
    "What happens in each stage",
    "What the check found",
    "About the hash",
    "Keyboard",
  ];
  expect(own).toEqual([
    ...["Floorplan", "Place", "Route", "Check", "Signals"],
    ...["timeline", "play", "back", "next", "speed", "seed", "Build"],
    ...parts,
  ]);
  // The longer texts open with the keyboard, too.
  for (const title of parts) {
    const part = page.locator("details", { has: page.locator("summary", { hasText: title }) });
    await expect(part.locator(".inside")).toBeHidden();
    await part.locator("summary").press("Enter");
    await expect(part.locator(".inside")).toBeVisible();
  }

  await timeline(page).press("Home");
  const stages = ["floorplan", "place", "route", "check", "signals"] as const;
  for (const [i, stage] of stages.entries()) {
    await page.keyboard.press(String(i + 1));
    expect(await stepOf(page)).toBe(stageOf(1, stage).first);
    const current = page.locator('#stages [aria-current="step"]');
    await expect(current).toHaveText(new RegExp(stage, "i"));
    await expect(page.locator(`.say [data-panel="${stage}"]`)).toBeVisible();
    for (const other of stages.filter((name) => name !== stage)) {
      await expect(page.locator(`.say [data-panel="${other}"]`)).toBeHidden();
    }
  }
  await page.keyboard.press("9"); // there is no ninth stage
  expect(await stepOf(page)).toBe(stageOf(1, "signals").first);
  for (const [key, step] of [
    ["End", lastStep(1)],
    ["ArrowRight", lastStep(1)],
    ["Home", 0],
    ["PageUp", 100],
    ["ArrowLeft", 99],
  ] as const) {
    await page.keyboard.press(key);
    expect([key, await stepOf(page)]).toEqual([key, step]);
    await expect(timeline(page)).toHaveAttribute("aria-valuenow", String(step));
  }
  await expect(timeline(page)).toHaveAttribute("aria-valuemax", String(lastStep(1)));
  await page.keyboard.press("Space");
  await expect(play(page)).toHaveText("Pause");
  await page.keyboard.press("Space");
  await expect(play(page)).toHaveText("Play");
  await page.locator("#seed").focus();
  const before = await stepOf(page);
  await page.keyboard.press("3"); // a digit in the box is a digit, and no stage
  expect(await stepOf(page)).toBe(before);
});

test("the picture is described in words, and the words follow the step", async ({ page }) => {
  await openPaused(page);
  const picture = page.getByRole("img", { name: /^Picture of the chip/ });
  await expect(picture).toHaveAttribute(
    "aria-label",
    "Picture of the chip. Nothing has happened yet.",
  );
  const route = stageOf(1, "route");
  for (const step of [random(500, 7000), random(route.first + 1, route.last), lastStep(1)]) {
    await jumpTo(page, 1, step);
    const words = new ChipRun(chipFor(1)).describe(step);
    await expect(picture).toHaveAttribute("aria-label", `Picture of the chip. ${words}`);
    await expect(page.locator("#there")).toHaveText(words);
    await expect(timeline(page)).toHaveAttribute(
      "aria-valuetext",
      `Step ${write(step)} of ${write(lastStep(1))}. ${words}`,
    );
  }
});

test.describe("with less motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("it shows the finished chip, and nothing moves until Play", async ({ page }) => {
    await open(page);
    await expect(play(page)).toHaveText("Replay");
    expect(await stepOf(page)).toBe(lastStep(1));
    await page.waitForTimeout(1200);
    expect(await stepOf(page)).toBe(lastStep(1));
    const { width, height, density, map } = await colorMap(page);
    const { frame, x, y } = await frameOf(page, 1);
    const state: Played = playedTo(1, lastStep(1));
    const vias = state.pieces.filter(({ isVia, layer }) => isVia && layer === 1);
    expect(vias).toHaveLength(64);
    for (const via of vias) {
      // The ring of the knot has the color of met2, dark or bright.
      const column = Math.floor((x(via.x1) + 0.7 * radiusOf(1, frame.scale)) * density);
      expect(map[Math.floor(y(via.y1) * density) * width + column]).toBe("2");
    }
    expect(map).toHaveLength(width * height);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true });

  test("the picture, the numbers, the stages and Play fit on the first screen", async ({
    page,
  }) => {
    await openPaused(page);
    for (const [width, height] of [
      [390, 664],
      [360, 640],
      [430, 740],
    ]) {
      await page.setViewportSize({ width, height });
      for (const key of ["1", "2", "3", "4", "5"]) {
        await timeline(page).press(key);
        await page.evaluate(() => scrollTo(0, 0));
        for (const id of ["#picture", ".numbers", "#stages", "#timeline", "#play"]) {
          await expect(page.locator(id), `${id} at ${width} x ${height}`).toBeInViewport({
            ratio: 1,
          });
        }
        // Nothing that a stage shows may be cut off or run into the next part of the page.
        const cut = await page.locator(".numbers").evaluate((box) => {
          const bottom = box.getBoundingClientRect().bottom + 1;
          const shown = [...box.querySelectorAll("li, dt, dd")].filter(
            (part) => getComputedStyle(part).visibility === "visible",
          );
          return shown.filter((part) => part.getBoundingClientRect().bottom > bottom).length;
        });
        expect(cut, `key ${key} at ${width} x ${height}`).toBe(0);
      }
    }
    for (const button of await page.locator("#controls :is(button, select, input)").all()) {
      const { width, height } = (await button.boundingBox())!;
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(56);
    }
  });

  test("nothing is wider than the screen, even with the longest seed", async ({ page }) => {
    for (const width of [390, 360, 320]) {
      await page.setViewportSize({ width, height: 664 });
      await openPaused(page);
      await page.locator("#seed").fill("9007199254740991");
      await page.locator("#seed").press("Enter");
      await expect(page.locator("#verdict")).toContainText("9007199254740991");
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(wide).toBe(width);
    }
  });
});

test("everything comes from the page's own address", async ({ page, baseURL }) => {
  const outside: string[] = [];
  page.on("request", (request) => {
    if (!request.url().startsWith(baseURL!) && !request.url().startsWith("data:")) {
      outside.push(request.url());
    }
  });
  await openPaused(page);
  await page.locator("#seed").fill("2");
  await page.locator("#seed").press("Enter");
  await expect(page.locator("#hash")).toHaveText(chipFor(2).hash);
  expect(outside).toEqual([]);
});

test("the script of the worker keeps the license notice of the borrowed math", async ({ page }) => {
  const scripts: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("worker")) scripts.push(request.url());
  });
  await openPaused(page);
  expect(scripts).toHaveLength(1);
  const text = await (await page.request.get(scripts[0])).text();
  expect(text).toContain("Copyright (C) 1993 by Sun Microsystems, Inc.");
  expect(text).toContain("Copyright (C) 2004 by Sun Microsystems, Inc.");
});

for (const [name, options] of [
  ["without JavaScript", { javaScriptEnabled: false }],
  ["if its script does not load", {}],
] as const) {
  test(`${name}, the page says so and shows no numbers`, async ({ browser }) => {
    const page = await browser.newPage(options);
    await page.route("**/*.js", (route) => route.abort());
    await page.goto("studio/");
    await expect(page.getByText("its script did not start")).toBeVisible();
    await expect(page.locator("#player")).toBeHidden();
    await expect(page.locator("#verdict")).toBeHidden();
    await page.close();
  });
}

test("it also starts if its style sheet arrives late, as on a slow connection", async ({
  page,
}) => {
  await page.route("**/*.css", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    await route.continue();
  });
  await openPaused(page);
  await expect(page.locator("#problem")).toBeHidden();
});
