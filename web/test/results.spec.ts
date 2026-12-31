/** Tests the live part of the results page: 100 chips that the page builds itself, and how they line up. */
import { expect, type Page, test } from "playwright/test";
import results from "../../bench/results.json" with { type: "json" };
import type { SmallChip, WallNews } from "../src/results/small.ts";
import { chipFor } from "./chip-played.ts";
import { openPage, problems, withoutFading } from "./open.ts";

const PATH = "results/";
const SEEDS = Array.from({ length: 100 }, (_, i) => i + 1);
const [adder, multiplier] = results.designs;
const um = (nm: number, digits = 1) => `${(nm / 1000).toFixed(digits)} µm`;
const percent = (share: number) => `${Math.round(100 * share)}%`;
const story = (page: Page) => page.locator("#story");
const tile = (page: Page, seed: number) =>
  page.getByRole("button", { name: new RegExp(`^Adder ${seed},`) });

/** Opens the page and waits until all chips are built. */
async function openBuilt(page: Page, path = PATH): Promise<void> {
  await openPage(page, path);
  await page.locator("html[data-done]").waitFor();
}
async function goToStep(page: Page, name: string): Promise<void> {
  await page.evaluate((name) => (location.hash = name), name);
  await expect(story(page)).toHaveAttribute("data-step", name);
}
/** The wire, the vias and the place of every chip, from the page itself. */
const tilesOf = (page: Page) =>
  page.locator(".tile").evaluateAll((all) =>
    all.map((one) => {
      const { x, y, width } = one.getBoundingClientRect();
      const found = /^Adder (\d+), ([\d.]+) µm of wire, (\d+) vias$/.exec(one.ariaLabel!)!;
      const [seed, wire, vias] = found.slice(1).map(Number);
      return { seed, wire, vias, x, y, width, isGone: one.classList.contains("gone") };
    }),
  );

// Every test here builds more than 100 chips, and a slow computer needs its time for that.
test.describe.configure({ timeout: 90_000 });

test.afterEach(({ page }) => {
  expect(problems.get(page) ?? []).toEqual([]);
});

test.describe("without motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("it builds 100 adders, and their numbers are those of the engine and of the results file", async ({
    page,
  }) => {
    await openBuilt(page);
    await expect(page.locator("#built")).toHaveText("100");
    await expect(page.locator("#faulty")).toHaveText("0");
    await expect(page.locator("#seconds")).toHaveText(/^\d+\.\d s$/);
    const tiles = await tilesOf(page);
    expect(tiles.map(({ seed }) => seed)).toEqual(SEEDS);
    for (const seed of [1, 17, 1 + Math.floor(Math.random() * 100)]) {
      const { stats } = chipFor(seed);
      const words = `Adder ${seed}, ${um(stats.wireLength)} of wire, ${stats.vias} vias`;
      await expect(tile(page, seed)).toHaveAttribute("aria-label", words);
    }
    const [low, high] = [Math.min, Math.max].map((most) => most(...tiles.map(({ wire }) => wire)));
    expect(low).toBeCloseTo(adder.seeds.wire_um.low, 1);
    expect(high).toBeCloseTo(adder.seeds.wire_um.high, 1);
    const vias = tiles.map((one) => one.vias);
    expect([Math.min(...vias), Math.max(...vias)]).toEqual([
      adder.seeds.vias.low,
      adder.seeds.vias.high,
    ]);
    // The numbers in the texts, worked out again from the results file.
    const {
      wire_um: wire,
      wire_estimate_at_start_um: random,
      wire_estimate_um: placed,
    } = adder.seeds;
    await expect(page.locator("#spread")).toHaveText(percent(1 - wire.low / wire.high));
    await expect(page.locator("#saves")).toHaveText(percent(1 - placed.median / random.median));
    await expect(page.locator("#same")).toHaveText(
      "With it, your browser has built 100 of 100 chips exactly like the saved ones.",
    );
    await expect(page.locator("#giant")).toHaveText(
      /^Your device built it in \d+\.\d\ss, without shorts or torn nets\.$/,
    );
  });

  test("it says what was checked, and that spacing was not", async ({ page }) => {
    await openBuilt(page);
    await goToStep(page, "faults");
    await expect(page.locator("#verdict")).toHaveText("No shorts, no torn nets");
    const card = page.locator('[data-for="faults"]').filter({ has: page.locator("#verdict") });
    await expect(card).toContainText("It looks for nets that touch, and for nets that miss a pin.");
    await expect(card).toContainText(
      "Factory spacing rules are not checked yet, so these chips cannot be manufactured.",
    );
    await expect(page.locator('[data-for="chips"] .live')).toContainText(
      "faults that our check looks for",
    );
    expect(chipFor(1).checks.find(({ id }) => id === "spacing")!.status).toBe("not run");
  });

  test("the chips can be sorted by wire and by vias", async ({ page }) => {
    await openBuilt(page);
    await goToStep(page, "faults");
    for (const [name, key] of [
      ["wire", "wire"],
      ["vias", "vias"],
      ["number", "seed"],
    ] as const) {
      const button = page.getByRole("button", { name, exact: true });
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator('[data-sort][aria-pressed="true"]')).toHaveCount(1);
      // Read like a text: row by row, and each row from the left.
      const tiles = await tilesOf(page);
      const order = tiles.sort((a, b) => Math.round(a.y - b.y) || a.x - b.x).map((one) => one[key]);
      expect(order).toHaveLength(100);
      expect(order).toEqual([...order].sort((a, b) => a - b));
    }
  });

  test("they line up by the length of their wires, each one over its own value", async ({
    page,
  }) => {
    await openBuilt(page);
    await goToStep(page, "luck");
    // The labels are whole micrometers. Two of them give the scale of the axis.
    const labels = await page.locator("#axis span").evaluateAll((all) =>
      all.flatMap((one) => {
        const { left, width } = one.getBoundingClientRect();
        const text = one.textContent;
        return /^\d+$/.test(text) ? [{ value: Number(text), x: left + width / 2 }] : [];
      }),
    );
    expect(labels.length).toBeGreaterThan(3);
    const [first, last] = [labels[0], labels.at(-1)!];
    const perMicrometer = (last.x - first.x) / (last.value - first.value);
    const columns = new Map<number, number[]>();
    for (const { seed, x, y, width, wire } of await tilesOf(page)) {
      const column = Math.floor((first.value + (x + width / 2 - first.x) / perMicrometer) / 1.5);
      // The page writes the wire with one digit after the point, so a value may lie on the other side of a border.
      expect(wire, `adder ${seed}`).toBeGreaterThanOrEqual(1.5 * column - 0.05);
      expect(wire, `adder ${seed}`).toBeLessThanOrEqual(1.5 * (column + 1) + 0.05);
      columns.set(column, [...(columns.get(column) ?? []), y]);
    }
    // All columns stand on the same line, and none has a gap.
    const floor = Math.max(...[...columns.values()].flat());
    for (const ys of columns.values()) {
      expect(Math.max(...ys)).toBeCloseTo(floor, 0);
      const sorted = ys.sort((a, b) => b - a);
      const steps = sorted.slice(1).map((y, i) => sorted[i] - y);
      for (const step of steps) expect(step).toBeCloseTo(1.5 * perMicrometer, 0);
    }
    // The two at the ends have a frame.
    const ends = await page
      .locator(".tile.end")
      .evaluateAll((all) => all.map((one) => one.ariaLabel!));
    const lengths = ends.map((name) => Number(/([\d.]+) µm/.exec(name)![1])).sort((a, b) => a - b);
    expect(lengths[0]).toBeCloseTo(adder.seeds.wire_um.low, 1);
    expect(lengths[1]).toBeCloseTo(adder.seeds.wire_um.high, 1);
  });

  test("one thread for each chip is as long as its result, and behind it as its random start", async ({
    page,
  }) => {
    await openBuilt(page);
    await goToStep(page, "placing");
    const tiles = await tilesOf(page);
    /** For each chip: where its bright thread ends, and where the dark one behind it, in layout pixels. */
    const ends = await page.evaluate(
      (rows) => {
        const canvas = document.querySelector<HTMLCanvasElement>("#over")!;
        const { left, top } = canvas.getBoundingClientRect();
        const density = canvas.width / canvas.clientWidth;
        const c = canvas.getContext("2d")!;
        return rows.map(({ x, y, width }) => {
          const line = Math.floor((y + width / 2 - top) * density);
          const { data } = c.getImageData(0, line, canvas.width, 1);
          const last = (least: number) => {
            for (let i = canvas.width - 1; i >= 0; i--) if (data[4 * i] > least) return i / density;
            return 0;
          };
          return { start: x - left + width, bright: last(180), dark: last(50) };
        });
      },
      tiles.map(({ x, y, width }) => ({ x, y, width })),
    );
    // All threads begin at the same place and have the same scale. The longest one gives it.
    const estimates = tiles.map(({ seed }) => estimatesOf(seed));
    const start = ends[0].start + 6;
    const scale =
      (Math.max(...ends.map(({ dark }) => dark)) - start) /
      Math.max(...estimates.map(({ random }) => random));
    ends.forEach(({ bright, dark }, i) => {
      const { random, placed } = estimates[i];
      const name = `adder ${tiles[i].seed}`;
      expect(Math.abs(bright - start - scale * placed), name).toBeLessThan(4);
      expect(Math.abs(dark - start - scale * random), name).toBeLessThan(4);
    });
    const { wire_estimate_at_start_um: random, wire_estimate_um: placed } = adder.seeds;
    await expect(page.locator("#axis span")).toHaveText([
      `result: ${placed.median.toFixed(0)} µm`,
      `random: ${random.median.toFixed(0)} µm`,
    ]);
  });

  test("the adder and the multiplier stand next to each other at the same scale", async ({
    page,
  }) => {
    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 390, height: 664 },
    ]) {
      await page.setViewportSize(viewport);
      await openBuilt(page);
      await goToStep(page, "size");
      const [one] = (await tilesOf(page)).filter(({ isGone }) => !isGone);
      expect(one.seed).toBe(1);
      expect((await tilesOf(page)).filter(({ isGone }) => !isGone)).toHaveLength(1);
      /** The columns of the drawing that hold anything, as a list of parts from the left. */
      const box = await page.evaluate(() => {
        const canvas = document.querySelector<HTMLCanvasElement>("#over")!;
        const density = canvas.width / canvas.clientWidth;
        const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
        let [left, right, top, bottom] = [canvas.width, 0, canvas.height, 0];
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] === 0) continue;
          const [x, y] = [(i / 4) % canvas.width, Math.floor(i / 4 / canvas.width)];
          [left, right] = [Math.min(left, x), Math.max(right, x + 1)];
          [top, bottom] = [Math.min(top, y), Math.max(bottom, y + 1)];
        }
        return { width: (right - left) / density, height: (bottom - top) / density };
      });
      const { core } = chipFor(1).layout.floorplan;
      const scale = one.width / core.x2;
      const [wide, high] = [63_020, 65_280]; // the multiplier, in nanometers
      expect(multiplier.area_um2).toBeCloseTo((wide * high) / 1e6, 4);
      // Side by side on a wide screen, and one below the other on a phone.
      if (viewport.width > 900) {
        expect(box.height).toBeCloseTo(scale * high, -0.5);
        expect(box.width).toBeCloseTo(scale * (wide + core.x2) + 28, -0.5);
      } else {
        expect(box.width).toBeCloseTo(scale * wide, -0.5);
        expect(box.height).toBeCloseTo(scale * (high + core.y2) + 14, -0.5);
      }
    }
  });

  test("a click opens a chip with its numbers and the way to the studio", async ({ page }) => {
    await openBuilt(page);
    const dialog = page.getByRole("dialog");
    await tile(page, 17).click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading")).toHaveText("Adder 17");
    const { stats, layout } = chipFor(17);
    await expect(dialog.locator("#facts dd")).toHaveText([
      um(stats.wireLength),
      String(stats.vias),
      /^\d+ ms$/,
      "6 passed, 3 not run",
    ]);
    await expect(dialog.locator("#large")).toHaveAttribute("aria-label", /^Adder 17, finished\./);
    expect(layout.gates).toHaveLength(20);
    // Escape, the button and a click next to it close it. Then the chip has the focus again.
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(tile(page, 17)).toBeFocused();
    await tile(page, 60).click();
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
    await tile(page, 60).click();
    await page.mouse.click(8, 300);
    await expect(dialog).toBeHidden();
    await tile(page, 17).click();
    await dialog.getByRole("link", { name: "Open in the studio" }).click();
    await expect(page).toHaveURL(/\/studio\/\?seed=17$/);
    await expect(page.locator("#hash")).toHaveText(chipFor(17).hash);
  });

  test("the arrow keys lead from chip to chip, and Enter opens one", async ({ page }) => {
    await openBuilt(page);
    await tile(page, 1).focus();
    for (const [key, seed] of [
      ["ArrowRight", 2],
      ["ArrowDown", 12],
      ["ArrowDown", 22],
      ["ArrowLeft", 21],
      ["ArrowLeft", 21], // nothing is further left
      ["ArrowUp", 11],
    ] as const) {
      await page.keyboard.press(key);
      await expect(tile(page, seed), key).toBeFocused();
    }
    await expect(page.locator('.tile[tabindex="0"]')).toHaveCount(1);
    await page.setViewportSize({ width: 1100, height: 700 }); // which arranges all chips anew
    await expect(tile(page, 11)).toBeFocused();
    await expect(page.locator('.tile[tabindex="0"]')).toHaveCount(1);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog").getByRole("heading")).toHaveText("Adder 11");
    await page.keyboard.press("Escape");
    // Where chips are only heads of threads, none of them can be opened.
    await goToStep(page, "placing");
    await expect(page.locator(".tile:enabled")).toHaveCount(0);
  });
});

/** The wire estimate of a chip with its gates at random places, and placed, both from the engine. */
function estimatesOf(seed: number): { random: number; placed: number } {
  const { log, stats } = chipFor(seed);
  const { kinds, starts, values } = log!;
  const first = kinds.indexOf(2); // the first temperature, with the estimate at that moment
  return { random: values[starts[first] + 1], placed: stats.estimate };
}

test("the chips appear as soon as they are built, and an opened one builds itself again", async ({
  page,
}) => {
  await openPage(page, PATH);
  const count = async () => Number(await page.locator("#built").innerText());
  await expect.poll(count).toBeGreaterThan(0);
  await expect(page.locator(".tile")).not.toHaveCount(0);
  await page.locator("html[data-done]").waitFor();
  await tile(page, 42).click();
  /** How many pixels of the opened picture have the colors of the wires. */
  const wires = () =>
    page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>("#large")!;
      const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (Math.abs(data[i] - data[i + 2]) > 90) count++;
      }
      return count;
    });
  const early = await wires();
  await expect(page.locator("#large")).toHaveAttribute("aria-label", /finished/, {
    timeout: 20_000,
  });
  expect(await wires()).toBeGreaterThan(early + 2000);
});

test("a phone's address bar that comes and goes does not start the threads anew", async ({
  page,
}) => {
  await openBuilt(page);
  await goToStep(page, "placing");
  /** How many pixels of the threads are bright. They get fewer while the threads shrink. */
  const bright = () =>
    page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>("#over")!;
      const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      let count = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] > 180) count++;
      return count;
    });
  const start = await bright();
  await page.waitForTimeout(2300);
  const end = await bright();
  expect(end).toBeLessThan(0.7 * start);
  await page.evaluate(() => {
    dispatchEvent(new Event("resize"));
  });
  await page.waitForTimeout(150);
  expect(await bright()).toBe(end);
  // A real change of the size draws everything anew.
  await page.setViewportSize({ width: 1000, height: 700 });
  await expect.poll(bright).not.toBe(end);
});

test("a chip with a fault is counted, marked, and changes the title, and one that differs is noticed", async ({
  page,
}) => {
  // No real build does that, so this changes the answers of the workers on their way to the page.
  await page.addInitScript(() => {
    const Real = window.Worker;
    window.Worker = class extends Real {
      override set onmessage(listener: ((event: MessageEvent) => void) | null) {
        super.onmessage = (event: MessageEvent<WallNews>) => {
          if (event.data.kind === "chip" && [5, 50].includes(event.data.chip.seed)) {
            Object.assign(event.data.chip satisfies SmallChip, {
              checks: { passed: 5, failed: 1, "not run": 3 },
            });
          }
          if (event.data.kind === "chip" && event.data.chip.seed === 77) {
            Object.assign(event.data.chip satisfies SmallChip, { hash: "0".repeat(64) });
          }
          listener?.(event);
        };
      }
    };
  });
  await openBuilt(page);
  await expect(page.locator("#faulty")).toHaveText("2");
  await expect(page.locator("#verdict")).toHaveText("2 of 100 chips have a fault");
  await expect(page.locator("#same")).toContainText("99 of 100 chips exactly like the saved ones");
  await expect(page.locator('.tile[data-state="failed"]')).toHaveCount(2);
  await expect(tile(page, 5)).toHaveAttribute("aria-label", /, with a fault$/);
  const sign = await tile(page, 5).evaluate((one) => getComputedStyle(one, "::after").content);
  expect(sign).toContain("×");
});

for (const [name, size] of [
  ["a desktop screen", { width: 1280, height: 800 }],
  ["a small desktop window", { width: 1000, height: 640 }],
  ["a phone", { width: 390, height: 664 }],
  ["a small phone", { width: 360, height: 600 }],
  ["a phone held sideways", { width: 844, height: 390 }],
  ["a small phone held sideways", { width: 667, height: 340 }],
] as const) {
  test(`on ${name}, no chip slides under the menu or a text`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize(size);
    await openBuilt(page);
    await withoutFading(page);
    // Whatever the screen, the picture stays large enough to see something in it.
    const box = (await page.locator("#wall").boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThan(
      0.5 * Math.min(size.width, size.height),
    );
    const { scrollHeight, height } = await page.evaluate(() => ({
      scrollHeight: document.querySelector("#story")!.scrollHeight,
      height: innerHeight,
    }));
    const seen = new Set<string>();
    for (let top = 0; top <= scrollHeight - height; top += 0.23 * height) {
      const found = await page.evaluate(async (top) => {
        scrollTo({ top, behavior: "instant" });
        dispatchEvent(new Event("scroll"));
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const isSeen = (element: Element) =>
          element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
        const boxes = (selector: string) =>
          [...document.querySelectorAll(selector)]
            .filter(isSeen)
            .map((element) => ({ element, box: element.getBoundingClientRect() }));
        const texts = boxes("header, #story h1, .card.on > *");
        const overlaps = boxes("#wall, .tile:not(.gone), #axis span, .dots").flatMap(
          ({ element, box }) =>
            texts
              .filter(
                ({ box: text }) =>
                  box.left < text.right - 1 &&
                  text.left < box.right - 1 &&
                  box.top < text.bottom - 1 &&
                  text.top < box.bottom - 1,
              )
              .map(
                ({ element: text }) =>
                  `${element.outerHTML.slice(0, 60)} and ${text.outerHTML.slice(0, 40)}`,
              ),
        );
        // The labels do not run into each other, and nothing leaves the window at the side.
        const labels = boxes("#axis span");
        for (const [i, { element, box }] of labels.entries()) {
          if (box.left < 0 || box.right > innerWidth)
            overlaps.push(`${element.textContent} is cut off`);
          for (const { element: other, box: next } of labels.slice(i + 1)) {
            const isApart =
              box.right <= next.left ||
              next.right <= box.left ||
              box.bottom <= next.top + 2 ||
              next.bottom <= box.top + 2;
            if (!isApart) overlaps.push(`${element.textContent} and ${other.textContent}`);
          }
        }
        const own = [...document.querySelectorAll(".card.on > :not(.still)")];
        const hidden = own.filter((part) => {
          const { top, bottom } = part.getBoundingClientRect();
          return top < 0 || bottom > innerHeight;
        });
        const unseen = own.filter((part) => part.checkVisibility() && !isSeen(part));
        return {
          overlaps,
          hidden: hidden.map((part) => part.outerHTML.slice(0, 40)),
          unseen: unseen.map((part) => part.outerHTML.slice(0, 40)), // so nothing has compared them
          step: document.querySelector<HTMLElement>("#story")!.dataset["step"]!,
        };
      }, top);
      expect(found.overlaps, `scrolled by ${Math.round(top)}, ${found.step}`).toEqual([]);
      expect(found.unseen, `scrolled by ${Math.round(top)}, ${found.step}`).toEqual([]);
      if (top > 80) expect(found.hidden, `scrolled by ${Math.round(top)}`).toEqual([]);
      seen.add(found.step);
    }
    expect([...seen]).toEqual(["chips", "faults", "luck", "placing", "size"]);
  });
}

test("if the engine cannot start, the page says so and shows all results", async ({ page }) => {
  await page.route(/worker.*\.js/, (route) => route.abort());
  await page.goto(PATH);
  await expect(page.locator("#stopped")).toContainText("Your device could not build the chips.");
  await expect(page.locator(".card").filter({ visible: true })).toHaveCount(5);
  await expect(page.locator(".needs-script").filter({ visible: true })).toHaveCount(0);
  await expect(page.locator(".hundred")).toBeVisible();
});

test("without JavaScript, all results can be read", async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.goto(PATH);
  await expect(page.getByText("the script did not start")).toBeVisible();
  await expect(page.locator(".card").filter({ visible: true })).toHaveCount(5);
  await expect(page.locator("#verdict")).toHaveText("No shorts, no torn nets");
  expect(adder.seeds.with_a_failed_check).toBe(0);
  await expect(page.locator(".needs-script").filter({ visible: true })).toHaveCount(0);
  await expect(page.locator(".live")).toBeHidden(); // nothing is built, so there is nothing to count
  await page.locator("summary", { hasText: "Two finished chips" }).click();
  await expect(page.locator("#numbers-chips table")).toBeVisible();
  await page.close();
});
