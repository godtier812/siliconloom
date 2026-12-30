/** Tests the built toy page in a real browser. The expected values come from the engine or from files. */
import { runToy, TOY_DOTS, TOY_RADIUS, TOY_STEPS } from "@siliconloom/engine";
import { expect, type Page, test } from "playwright/test";
import results from "../../bench/results.json" with { type: "json" };
import saved from "../../engine/test/expected/toy-results.json" with { type: "json" };
import { clothSize, fit } from "../src/toy/draw.ts";
import { EXACT_DRAWINGS, openPage, problems, scriptsOf } from "./open.ts";
import { countersAt, playedTo, turnAt } from "./played.ts";
import { shapesAt } from "./shapes.ts";

const write = (number: number) => number.toLocaleString("en-US");
const timeline = (page: Page) => page.getByRole("slider", { name: "Step" });
const play = (page: Page) => page.locator("#play");

const open = (page: Page) => openPage(page, "toy/");

/** Opens the page and stops the first run, which starts by itself. */
async function openPaused(page: Page): Promise<void> {
  await open(page);
  await timeline(page).press("Home");
  await expect(page.locator("#step")).toHaveText(`Step 0 of ${write(TOY_STEPS)}`);
}

async function stepOf(page: Page): Promise<number> {
  return Number(
    /^Step ([\d,]+) of/.exec(await page.locator("#step").innerText())![1].replaceAll(",", ""),
  );
}

/** Uses the keyboard to go to an exact step, from the start or from the end. */
async function jumpTo(page: Page, time: number, from: "Home" | "End" = "Home"): Promise<void> {
  await timeline(page).press(from);
  const way = from === "Home" ? time : TOY_STEPS - time;
  const [big, small] = from === "Home" ? ["PageUp", "ArrowRight"] : ["PageDown", "ArrowLeft"];
  for (let i = 0; i < Math.floor(way / 100); i++) await page.keyboard.press(big);
  for (let i = 0; i < way % 100; i++) await page.keyboard.press(small);
  expect(await stepOf(page)).toBe(time);
}

/** Everything a visitor sees of one step: the numbers, and every pixel of the dots and the cloth. */
async function everythingShown(page: Page) {
  await timeline(page).focus();
  return {
    counters: await page.locator("[data-count]").allInnerTexts(),
    now: await page.locator(".now").innerText(),
    spoken: await timeline(page).getAttribute("aria-valuetext"),
    description: await page.locator("#picture").getAttribute("aria-label"),
    // Compares pixels, not PNG files: Firefox writes equal pixels as different files.
    pixels: await page.evaluate(() =>
      Promise.all(
        ["#picture", "#cloth"].map(async (id) => {
          const { width, height } = document.querySelector<HTMLCanvasElement>(id)!;
          const context = document.querySelector<HTMLCanvasElement>(id)!.getContext("2d")!;
          const { data } = context.getImageData(0, 0, width, height);
          const hash = await crypto.subtle.digest("SHA-256", data);
          return [id, width, height, new Uint8Array(hash).join(" ")];
        }),
      ),
    ),
  };
}

/** The colors that a canvas has at some points, given in layout units. */
function colorsAt(page: Page, canvas: string, points: number[][]): Promise<string[]> {
  return page.evaluate(
    ([canvas, points]) => {
      const element = document.querySelector<HTMLCanvasElement>(canvas)!;
      const density = element.width / element.clientWidth;
      const { width, height } = element;
      const { data } = element.getContext("2d")!.getImageData(0, 0, width, height);
      return points.map(([x, y]) => {
        const at = 4 * (Math.floor(y * density) * width + Math.floor(x * density));
        const parts = [...data.slice(at, at + 3)];
        return `#${parts.map((part) => part.toString(16).padStart(2, "0")).join("")}`;
      });
    },
    [canvas, points] as const,
  );
}

/** The colors that the style sheet names, such as "--far". */
function named(page: Page, names: string[]): Promise<string[]> {
  return page.evaluate((names) => {
    const style = getComputedStyle(document.documentElement);
    return names.map((name) => style.getPropertyValue(name).trim());
  }, names);
}
const GROUP_COLORS = ["--far", "--near", "--close", "--there"];

test.afterEach(({ page }) => {
  expect(problems.get(page) ?? []).toEqual([]);
});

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

test("the title and the hidden description say that it is a toy and not a chip stage", async ({
  page,
}) => {
  await openPaused(page);
  await expect(page).toHaveTitle("Toy: settling dots | SiliconLoom");
  for (const name of ['name="description"', 'property="og:description"']) {
    const text = await page.locator(`meta[${name}]`).getAttribute("content");
    expect(text).toMatch(/^A toy, not a chip stage/);
    expect(text).toContain("It tests the tools that the chip stages share.");
  }
  expect(await page.locator('meta[property="og:title"]').getAttribute("content")).toMatch(/^Toy:/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Toy: settling dots");
  await expect(page.locator("footer")).toContainText("This is a toy, and no chip uses it.");
  await expect(page.getByText("It is not a connection that the algorithm made.")).toBeVisible();
});

test("the first run starts by itself, and ends with every dot at the ring", async ({ page }) => {
  await open(page);
  await expect(play(page)).toHaveText("Pause");
  await expect(play(page)).toHaveText("Replay", { timeout: 20_000 });
  expect(await stepOf(page)).toBe(TOY_STEPS);
  const counters = await page.locator("[data-count]").allInnerTexts();
  expect(counters.map(Number)).toEqual(countersAt(1, TOY_STEPS));
  await play(page).click();
  await expect.poll(() => stepOf(page)).toBeLessThan(TOY_STEPS);
  await expect(play(page)).toHaveText("Pause");
});

test("jumping to a random time shows exactly the same as playing to that time", async ({
  page,
  browser,
}, info) => {
  test.slow();
  await page.addInitScript(EXACT_DRAWINGS);
  await open(page);
  const target = 300 + Math.floor(Math.random() * 3700);
  // The page clicks its own button in the frame that passes the target. On a busy computer, a click from
  // outside can arrive after the run is over, and would then start it again.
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
  const time = await stepOf(page);
  info.annotations.push({ type: "random time", description: String(time) });
  console.log(`${info.project.name}: played to step ${time}`);
  expect(time).toBeGreaterThan(target);
  expect(time).toBeLessThan(TOY_STEPS);
  const played = await everythingShown(page);

  const other = await browser.newPage();
  await other.addInitScript(EXACT_DRAWINGS);
  await openPaused(other);
  await jumpTo(other, time);
  expect(await everythingShown(other)).toEqual(played);
  await jumpTo(other, time, "End");
  expect(await everythingShown(other)).toEqual(played);
  await jumpTo(other, time - 200);
  const earlier = await everythingShown(other);
  for (const i of [0, 1]) expect(earlier.pixels[i]).not.toEqual(played.pixels[i]);
  expect(problems.get(other)).toEqual([]);
  await other.close();
});

test("the counters match a replay without the page's code, at random times", async ({ page }) => {
  await openPaused(page);
  const times = [
    0,
    TOY_STEPS,
    ...Array.from({ length: 6 }, () => Math.floor(Math.random() * 5001)),
  ];
  for (const time of times) {
    await jumpTo(page, time);
    const counters = (await page.locator("[data-count]").allInnerTexts()).map(Number);
    expect([time, counters]).toEqual([time, countersAt(1, time)]);
    await expect(page.locator("#there")).toHaveText(
      `${counters[3]} of ${TOY_DOTS} dots have 2% or less to go.`,
    );
  }
});

test("the dots are drawn where the recording says, in the color of their group", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 }); // a large picture, with fewer overlaps
  await openPaused(page);
  const colors = await named(page, GROUP_COLORS);
  const { places } = runToy({ seed: 1, record: false });
  for (const time of [0, 1300, 2600]) {
    await jumpTo(page, time);
    const { width, height } = (await page.locator("#picture").boundingBox())!;
    const { scale, x, y } = fit(playedTo(1, 0), width, height, 12);
    const state = playedTo(1, time);
    const dots = Array.from({ length: TOY_DOTS }, (_, dot) => {
      const [dx, dy] = [state[2 * dot], state[2 * dot + 1]];
      const left = Math.hypot(dx - places[2 * dot], dy - places[2 * dot + 1]) / TOY_RADIUS;
      const group = left > 0.25 ? 0 : left > 0.1 ? 1 : left > 0.02 ? 2 : 3;
      return { point: [x + scale * dx, y + scale * dy], color: colors[group] };
    });
    // Skips dots that another dot, or the white circle around it, may cover.
    const alone = dots.filter(({ point: [ax, ay] }) =>
      dots.every(({ point: [bx, by] }) => {
        const distance = Math.hypot(ax - bx, ay - by);
        return distance === 0 || distance > 12;
      }),
    );
    expect(alone.length).toBeGreaterThan(20);
    const drawn = await colorsAt(
      page,
      "#picture",
      alone.map(({ point }) => point),
    );
    // A dot that lies between two pixels may differ by 1 or 2 of 255.
    const parts = (color: string) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
    const apart = (a: string, b: string) =>
      Math.max(...parts(a).map((part, i) => Math.abs(part - parts(b)[i])));
    expect(drawn.map((color) => colors.find((group) => apart(color, group) <= 3))).toEqual(
      alone.map(({ color }) => color),
    );
  }
});

test("the ring, the trails and the pink thread are where they belong, and nothing else is drawn", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openPaused(page);
  for (const time of [0, 1300, 3000]) {
    await jumpTo(page, time);
    const { width, height, density, painted } = await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>("#picture")!;
      const { width, height } = canvas;
      const { data } = canvas.getContext("2d")!.getImageData(0, 0, width, height);
      // "1" for every pixel with any color on it, and "0" for the others
      const marks = Uint8Array.from({ length: width * height }, (_, i) =>
        data[4 * i + 3] > 0 ? 49 : 48,
      );
      const density = width / canvas.clientWidth;
      return { width, height, density, painted: new TextDecoder().decode(marks) };
    });
    const { shapes } = shapesAt(1, time, width / density, height / density);
    const allowed = new Uint8Array(width * height);
    const missing = new Set<string>();
    for (const { name, points, reach } of shapes) {
      const far = reach * density;
      for (const point of points) {
        const [column, row] = point.map((part) => Math.floor(part * density));
        if (painted[row * width + column] !== "1") missing.add(name);
        for (let j = Math.max(0, row - far); j <= Math.min(height - 1, row + far); j++) {
          for (let i = Math.max(0, column - far); i <= Math.min(width - 1, column + far); i++) {
            if ((i - column) ** 2 + (j - row) ** 2 <= far ** 2) allowed[j * width + i] = 1;
          }
        }
      }
    }
    let extra = 0; // painted pixels that belong to no shape
    for (let i = 0; i < allowed.length; i++) if (painted[i] === "1" && allowed[i] === 0) extra++;
    expect({ time, missing: [...missing], extra }).toEqual({ time, missing: [], extra: 0 });
    // Without this, a picture full of shapes could allow every pixel.
    const free = allowed.filter((mark) => mark === 0).length;
    expect(free / allowed.length).toBeGreaterThan(0.3);
  }
});

test("the text and the white circle name the dot that had the last turn", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openPaused(page);
  await expect(page.locator("#turn")).toHaveText("No dot has moved yet.");
  const [white] = await named(page, ["--text"]);
  const { width, height } = (await page.locator("#picture").boundingBox())!;
  /** The numbers of all dots with a white circle around them. */
  const circled = async (time: number) => {
    const found: number[] = [];
    const parts = (color: string) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
    const angles = Array.from({ length: 24 }, (_, i) => (i * Math.PI) / 12);
    const { centers } = shapesAt(1, time, width, height);
    const colors = await colorsAt(
      page,
      "#picture",
      centers.flatMap(([x, y]) => angles.map((a) => [x + 9 * Math.cos(a), y + 9 * Math.sin(a)])),
    );
    for (const dot of centers.keys()) {
      const around = colors.slice(dot * angles.length, (dot + 1) * angles.length);
      const same = around.filter((color) =>
        parts(color).every((part, i) => Math.abs(part - parts(white)[i]) < 60),
      );
      if (same.length > angles.length * 0.8) found.push(dot + 1);
    }
    return found;
  };
  for (const time of [1, 2, 777, 2600]) {
    await jumpTo(page, time);
    const dot = turnAt(1, time) + 1; // people count from 1
    await expect(page.locator("#turn")).toHaveText(`Dot ${dot} had the last turn (white circle).`);
    expect([time, await circled(time)]).toEqual([time, [dot]]);
  }
  await page.keyboard.press("End"); // the finished picture has no circle
  await expect(page.locator("#turn")).toHaveText(
    `Dot ${turnAt(1, TOY_STEPS) + 1} had the last turn.`,
  );
  expect(await circled(TOY_STEPS)).toEqual([]);
});

test("every counter has the right name, and the picture is described in the same numbers", async ({
  page,
}) => {
  await openPaused(page);
  for (const time of [0, 1300, 2600]) {
    await jumpTo(page, time);
    const [far, near, close, there] = countersAt(1, time);
    expect(new Set([far, near, close, there]).size).toBeGreaterThan(2); // so a mix-up shows
    const rows = page.locator(".counters li");
    const shown = await rows.evaluateAll((items) =>
      items.map((item) => [...item.children].map((part) => part.textContent.trim())),
    );
    expect(shown).toEqual([
      [String(far), "Far", "over 25%"],
      [String(near), "Near", "10 to 25%"],
      [String(close), "Close", "2 to 10%"],
      [String(there), "At the ring", "2% or less"],
    ]);
    const step = `Step ${write(time)} of ${write(TOY_STEPS)}.`;
    await expect(page.locator("#picture")).toHaveAttribute(
      "aria-label",
      `${step} Far from the ring: ${far} dots. Near: ${near}. Close: ${close}. At the ring: ${there}.`,
    );
    await expect(timeline(page)).toHaveAttribute(
      "aria-valuetext",
      `${step} ${there} of ${TOY_DOTS} dots have 2% or less to go.`,
    );
  }
});

test("the cloth shows the counters over time, and nothing of the future", async ({ page }) => {
  await openPaused(page);
  const colors = await named(page, GROUP_COLORS);
  const box = (await timeline(page).boundingBox())!;
  const inside = box.width - 36;
  const { dotsPerRow, stepsPerStitch } = clothSize(inside, box.height);
  await expect(page.locator("#stitch")).toHaveText(
    `One stitch is about ${dotsPerRow} dots, and one column is ${stepsPerStitch} steps.`,
  );
  const [rows, columns] = [TOY_DOTS / dotsPerRow, TOY_STEPS / stepsPerStitch];
  /** The middle of every upright stitch in a column. */
  const middles = (column: number) =>
    [...Array(rows).keys()]
      .filter((row) => (row + column) % 2 === 0)
      .map((row) => [18 + ((column + 0.5) * inside) / columns, ((row + 0.5) * box.height) / rows]);
  const time = 60 * stepsPerStitch;
  await jumpTo(page, time);
  for (const column of [0, 20, 57]) {
    const counters = countersAt(1, (column + 1) * stepsPerStitch);
    const dots = counters.flatMap((count, group) => Array<string>(count).fill(colors[group]));
    const expected = [...Array(rows).keys()]
      .filter((row) => (row + column) % 2 === 0)
      .map((row) => dots[(row + 0.5) * dotsPerRow]);
    expect(await colorsAt(page, "#cloth", middles(column))).toEqual(expected);
  }
  for (const column of [60, 61, 90, columns - 1]) {
    for (const color of await colorsAt(page, "#cloth", middles(column))) {
      expect(colors).not.toContain(color);
    }
  }
  await page.keyboard.press("ArrowLeft"); // now the last column is not over yet
  for (const color of await colorsAt(page, "#cloth", middles(59))) {
    expect(colors).not.toContain(color);
  }
});

test("the woven square can be read back as the hash", async ({ page }) => {
  await openPaused(page);
  const [one, zero] = await named(page, ["--text", "--thread"]);
  for (const seed of ["1", "2"]) {
    await page.getByRole("button", { name: `Run seed ${seed}`, exact: true }).click();
    const size = (await page.locator("#square").boundingBox())!.width / 16;
    const middles = Array.from({ length: 256 }, (_, i) => [
      ((i % 16) + 0.5) * size,
      (Math.floor(i / 16) + 0.5) * size,
    ]);
    const bits = (await colorsAt(page, "#square", middles)).map((color) => {
      expect([one, zero]).toContain(color);
      return color === one ? "1" : "0";
    });
    const digits = bits.join("").match(/.{4}/g)!;
    const hash = digits.map((four) => parseInt(four, 2).toString(16)).join("");
    await expect(page.locator("#hash")).toHaveText(hash);
  }
});

test("every saved seed shows its hash and matches the saved result", async ({ page }) => {
  await openPaused(page);
  const seeds = Object.entries(saved).filter(([key]) => key.startsWith("seed "));
  expect(seeds.length).toBeGreaterThan(5);
  const buttons = page.locator("#saved-seeds button");
  await expect(buttons).toHaveText(seeds.map(([key]) => key.replace("seed ", "")));
  for (const [i, [key, hashes]] of seeds.entries()) {
    await buttons.nth(i).click();
    await expect(page.locator("#verdict")).toHaveText(`Same as the saved result for ${key}.`);
    await expect(page.locator("#hash")).toHaveText((hashes as { positions: string }).positions);
    await expect(page.locator("#seed")).toHaveValue(key.replace("seed ", ""));
  }
});

test("a wrong saved result is reported, not hidden", async ({ page }) => {
  // Changes one digit of the saved hashes on their way to the browser.
  const { positions, exact } = saved["seed 2"];
  for (const [hash, name] of [
    [positions, "the final positions"],
    [exact, "the exact values before rounding"],
  ]) {
    let changed = 0;
    await page.route("**/*.js", async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      if (body.includes(hash)) changed++;
      const wrong = (hash.startsWith("0") ? "1" : "0") + hash.slice(1);
      await route.fulfill({ response, body: body.replace(hash, wrong) });
    });
    await openPaused(page);
    expect(changed).toBe(1);
    await page.getByRole("button", { name: "Run seed 2" }).click();
    await expect(page.locator("#verdict")).toHaveText(
      `Different from the saved result for seed 2: ${name}!`,
    );
    await expect(page.locator("#hash")).toHaveText(positions);
    await page.unroute("**/*.js");
  }
});

test("the seed box runs any seed, and refuses what is not a seed", async ({ page }) => {
  await openPaused(page);
  const box = page.getByRole("textbox", { name: "Seed" });
  await box.fill("42");
  await box.press("Enter");
  await expect(page.locator("#verdict")).toHaveText("Seed 42 has no saved result to compare with.");
  const { positionsHash } = runToy({ seed: 42, record: false });
  await expect(page.locator("#hash")).toHaveText(positionsHash);
  await expect(play(page)).toHaveText("Pause"); // the new run starts by itself

  for (const wrong of ["", "-1", "1.5", "dots", "9007199254740992"]) {
    await box.fill(wrong);
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect(page.getByText("The seed must be a whole number from 0 to")).toBeVisible();
    await expect(box).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#hash")).toHaveText(positionsHash);
    await box.press("Enter");
    await expect(box).toBeFocused(); // ready to type a better one
  }
  await box.fill("1");
  await box.press("Enter");
  await expect(page.getByText("The seed must be a whole number from 0 to")).toBeHidden();
  await expect(page.locator("#verdict")).toHaveText("Same as the saved result for seed 1.");
});

test("play, pause, the step buttons and the speed work", async ({ page }) => {
  await page.clock.install();
  await openPaused(page);
  await page.getByRole("button", { name: "One step forward" }).click();
  await page.getByRole("button", { name: "One step forward" }).click();
  expect(await stepOf(page)).toBe(2);
  await page.getByRole("button", { name: "One step back" }).click();
  expect(await stepOf(page)).toBe(1);

  // From here on the test moves the page's clock, so a busy computer cannot change the result.
  await page.clock.pauseAt(Date.now() + 60_000);
  for (const [value, steps] of [
    ["0.1", 62.5],
    ["1", 625],
    ["4", 2500],
  ] as const) {
    await page.getByLabel("Speed").selectOption(value);
    await timeline(page).press("Home");
    await play(page).click();
    await page.clock.runFor(1000);
    await play(page).click();
    const time = await stepOf(page);
    expect(time).toBeGreaterThan(steps * 0.95 - 1);
    expect(time).toBeLessThanOrEqual(steps);
    await page.clock.runFor(500);
    expect(await stepOf(page)).toBe(time); // paused means paused
  }
});

test("while a run plays, a new speed counts at once, and screen readers hear one update per second", async ({
  page,
}) => {
  await page.clock.install();
  await openPaused(page);
  await page.clock.pauseAt(Date.now() + 60_000);
  const speed = page.getByLabel("Speed");
  /** At a speed of 1x, 0.625 steps fit into a millisecond. Two frames more or less are fine. */
  const expectSteps = async (steps: number, speed: number) => {
    const twoFrames = 2 * 16 * 0.625 * speed;
    expect(Math.abs((await stepOf(page)) - steps)).toBeLessThanOrEqual(twoFrames + 1);
  };

  await page.evaluate(() => {
    const spoken: string[] = [];
    Object.assign(window, { spoken });
    new MutationObserver((changes) =>
      spoken.push(...changes.map((change) => change.attributeName!)),
    ).observe(document.querySelector("#player")!, {
      subtree: true,
      attributeFilter: ["aria-valuenow", "aria-valuetext", "aria-label"],
    });
  });
  await play(page).click();
  await page.clock.runFor(3900);
  const spoken = await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken);
  for (const name of ["aria-valuenow", "aria-valuetext", "aria-label"]) {
    const updates = spoken.filter((one) => one === name).length;
    expect([name, updates]).toEqual([name, 4]); // at the start, and after 1, 2 and 3 seconds
  }
  await play(page).click();

  await speed.selectOption("0.1");
  await timeline(page).press("Home");
  await play(page).click();
  await page.clock.runFor(1000);
  await expectSteps(62.5, 0.1);
  await speed.selectOption("4");
  await page.clock.runFor(1000);
  await expectSteps(62.5 + 2500, 4);
  await expect(play(page)).toHaveText("Pause"); // it never stopped

  // After "back", some browsers put an earlier choice into the menu and only report "pageshow".
  await timeline(page).press("Home");
  await play(page).click();
  await page.evaluate(() => {
    document.querySelector<HTMLSelectElement>("#speed")!.value = "0.5";
    dispatchEvent(new PageTransitionEvent("pageshow"));
  });
  await page.clock.runFor(1000);
  await expectSteps(312.5, 0.5);
});

test("a run stops when the system starts to ask for less motion", async ({ page }) => {
  await open(page);
  await expect.poll(() => stepOf(page)).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(play(page)).toHaveText("Play");
  const time = await stepOf(page);
  expect(time).toBeLessThan(TOY_STEPS);
  await page.waitForTimeout(700); // long enough for a next still picture
  expect(await stepOf(page)).toBe(time);
});

test("the keyboard alone can do everything", async ({ page, browserName }) => {
  await open(page);
  // On a Mac, Safari and WebKit only reach buttons with Option and Tab, unless a setting is on.
  const next = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
  const reached: string[] = [];
  for (let i = 0; i < 30 && !reached.includes("footer link"); i++) {
    await page.keyboard.press(next);
    reached.push(
      await page.evaluate(() => {
        const element = document.activeElement!;
        const outline = getComputedStyle(element).outlineStyle;
        if (outline === "none") throw new Error(`No outline on ${element.outerHTML}`);
        if (element.closest("header")) return "menu link";
        if (element.closest("footer")) return "footer link";
        return element.id || element.textContent.trim();
      }),
    );
  }
  const [first] = reached.splice(0, reached.lastIndexOf("menu link") + 1);
  expect(first).toBe("menu link");
  expect(reached.slice(0, 7)).toEqual(["timeline", "play", "back", "next", "speed", "seed", "Run"]);
  expect(reached.at(-1)).toBe("footer link");

  await timeline(page).press("Home");
  for (const [key, step] of [
    ["ArrowRight", 1],
    ["ArrowUp", 2],
    ["PageUp", 102],
    ["PageDown", 2],
    ["ArrowDown", 1],
    ["ArrowLeft", 0],
    ["ArrowLeft", 0],
    ["End", TOY_STEPS],
    ["ArrowRight", TOY_STEPS],
    ["Home", 0],
  ] as const) {
    await page.keyboard.press(key);
    expect([key, await stepOf(page)]).toEqual([key, step]);
    await expect(timeline(page)).toHaveAttribute("aria-valuenow", String(step));
  }
  await page.keyboard.press("Space");
  await expect(play(page)).toHaveText("Pause");
  await page.keyboard.press("Space");
  await expect(play(page)).toHaveText("Play");
  for (let i = 0; i < 4; i++) await page.keyboard.down("Space"); // held down
  await expect(play(page)).toHaveText("Pause");
  await page.keyboard.up("Space");
  await page.keyboard.press("End");
  await page.keyboard.press("Space"); // from the end, it starts again and tells so at once
  expect(Number(await timeline(page).getAttribute("aria-valuenow"))).toBeLessThan(TOY_STEPS);
  await page.keyboard.press("Space");
  await play(page).focus();
  await page.keyboard.press("Space");
  await expect(play(page)).toHaveText("Pause");
  await page.keyboard.press("Enter");
  await expect(play(page)).toHaveText("Play");
  const time = await stepOf(page);
  await page.keyboard.press("ArrowRight");
  expect(await stepOf(page)).toBe(time + 1);
  await page.locator("#seed").focus();
  await page.keyboard.press("ArrowLeft");
  expect(await stepOf(page)).toBe(time + 1); // the arrow moves inside the box instead
});

test("the keys and the mouse wheel still scroll the page", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 500 });
  await openPaused(page);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  const top = () => page.evaluate(() => scrollY);
  /** Waits until the page stands still. After a key, some browsers let it glide for a while. */
  const still = () =>
    page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let [last, times] = [scrollY, 0];
          const look = () => {
            times = scrollY === last ? times + 1 : 0;
            last = scrollY;
            if (times === 10) resolve(last);
            else requestAnimationFrame(look);
          };
          look();
        }),
    );
  await page.keyboard.press("Space");
  await expect.poll(top).toBeGreaterThan(100);
  await page.keyboard.press("ArrowRight");
  expect(await stepOf(page)).toBe(0);
  await still();
  await page.evaluate(() => scrollTo(0, 0));
  await timeline(page).scrollIntoViewIfNeeded();
  await timeline(page).hover();
  const before = await still();
  await page.mouse.wheel(0, 200);
  await expect.poll(top).toBeGreaterThan(before);
  expect(await stepOf(page)).toBe(0);
});

test("dragging the cloth with the mouse goes to that step", async ({ page }) => {
  await openPaused(page);
  const box = (await timeline(page).boundingBox())!;
  const at = (share: number) => box.x + 18 + share * (box.width - 36);
  const middle = box.y + box.height / 2;
  const near = (step: number) => Math.abs(step) <= Math.ceil(TOY_STEPS / box.width);
  await page.mouse.move(at(0.2), middle);
  await page.mouse.down();
  expect(near((await stepOf(page)) - 1000)).toBe(true);
  await page.mouse.move(at(0.7), middle - 300, { steps: 5 }); // the hand may leave the cloth
  expect(near((await stepOf(page)) - 3500)).toBe(true);
  await page.mouse.move(box.x + box.width - 2, middle); // past the last step
  expect(await stepOf(page)).toBe(TOY_STEPS);
  await page.mouse.move(at(0.4), middle);
  await page.mouse.up();
  const time = await stepOf(page);
  expect(near(time - 2000)).toBe(true);
  await page.mouse.move(at(0.9), middle);
  expect(await stepOf(page)).toBe(time);
  const handle = (await page.locator("#handle").boundingBox())!;
  expect(Math.abs(handle.x - at(time / TOY_STEPS))).toBeLessThan(1.5);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, hasTouch: true });

  test("the picture, the counters and Play fit on the first screen, with large buttons", async ({
    page,
  }) => {
    await openPaused(page);
    for (const height of [664, 640]) {
      await page.setViewportSize({ width: height === 640 ? 360 : 390, height });
      for (const id of ["#picture", ".counters", "#timeline", "#play", "#back", "#next"]) {
        await expect(page.locator(id)).toBeInViewport({ ratio: 1 });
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
      await page.locator("#saved-seeds button").last().click();
      await expect(page.locator("#verdict")).toContainText("9007199254740991");
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(wide).toBe(width);
    }
  });

  test("there is no pink thread, and no caption for one", async ({ page }) => {
    await openPaused(page);
    await page.keyboard.press("End");
    await expect(page.locator("#pink")).toBeHidden();
    /** How many visible pixels are much more red than green, unlike gold and gray. */
    const pinkPixels = () =>
      page.evaluate(() => {
        const canvas = document.querySelector<HTMLCanvasElement>("#picture")!;
        const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
        let pixels = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] > 128 && data[i] - data[i + 1] > 90) pixels++;
        }
        return pixels;
      });
    expect(await pinkPixels()).toBe(0);
    await page.setViewportSize({ width: 1280, height: 720 }); // a larger screen has both
    await expect(page.locator("#pink")).toBeVisible();
    expect(await pinkPixels()).toBeGreaterThan(20);
  });

  test("a tap goes to that step", async ({ page }) => {
    await openPaused(page);
    const box = (await timeline(page).boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + 20);
    expect(Math.abs((await stepOf(page)) - 2500)).toBeLessThan(20);
  });

  test("a finger that scrolls does not move the time, and one that goes sideways does", async ({
    page,
  }) => {
    await openPaused(page);
    await expect(timeline(page)).toHaveCSS("touch-action", /pan-y/);
    // The browser reports a scroll as: finger down, a small move, then "pointercancel".
    const finger = (type: string, x: number, y: number) =>
      timeline(page).evaluate(
        (element, [type, x, y]) => {
          const { left, top } = element.getBoundingClientRect();
          element.dispatchEvent(
            new PointerEvent(type, {
              pointerId: 7,
              pointerType: "touch",
              isPrimary: true,
              bubbles: true,
              clientX: left + x,
              clientY: top + y,
            }),
          );
        },
        [type, x, y] as const,
      );
    await finger("pointerdown", 200, 20);
    await finger("pointermove", 203, 6);
    await finger("pointercancel", 203, 0);
    expect(await stepOf(page)).toBe(0);
    await finger("pointermove", 300, 0);
    expect(await stepOf(page)).toBe(0);
    await finger("pointerdown", 100, 20);
    expect(await stepOf(page)).toBe(0);
    await finger("pointermove", 195, 20);
    expect(Math.abs((await stepOf(page)) - 2500)).toBeLessThan(20);
    await finger("pointerup", 195, 20);
  });

  test("a real swipe up on the cloth scrolls the page, and one sideways moves the time", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "Playwright can only swipe for real in Chromium");
    await openPaused(page);
    const box = (await timeline(page).boundingBox())!;
    const client = await page.context().newCDPSession(page);
    // One finger: down, 15 small moves, up. Input.synthesizeScrollGesture does this in one command,
    // but with "touch" it scrolled no page at all on Linux, not even an empty one (Chromium 161).
    const drag = async (xDistance: number, yDistance: number) => {
      const touch = (type: "touchStart" | "touchMove", part: number) =>
        client.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: [{ x: box.x + 200 + xDistance * part, y: box.y + 30 + yDistance * part }],
        });
      await touch("touchStart", 0);
      for (let i = 1; i <= 15; i++) await touch("touchMove", i / 15);
    };
    const lift = () =>
      client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    // The page glides on after the swipe. So wait until the scroll has ended, up to 5 seconds.
    const limit = { timeout: 5000 };
    await page.evaluate(() =>
      addEventListener("scrollend", () => (document.body.dataset.scrolled = String(scrollY))),
    );
    const scrolled = async () => Number(await page.locator("body").getAttribute("data-scrolled"));
    await drag(0, -150);
    await lift();
    await expect.poll(scrolled, limit).toBeGreaterThan(80);
    expect(await stepOf(page)).toBe(0);
    await page.evaluate(() => scrollTo(0, 0));
    // The step must follow the finger, so check it before the finger lifts. Lifting works like a
    // tap: it goes to that place even if dragging does nothing. 30 pixels on each side are empty.
    const end = Math.round(((200 + 90 - 30) / (box.width - 60)) * TOY_STEPS);
    await drag(90, 0);
    await expect.poll(() => stepOf(page), limit).toBe(end);
    await lift();
    // Two frames later, so that a scroll that has just begun is seen too
    const position = page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done(scrollY))),
        ),
    );
    expect(await position).toBe(0);
    expect(await stepOf(page)).toBe(end);
  });
});

for (const density of [1, 2, 3]) {
  test(`the drawings use every pixel of a ${density}x screen`, async ({ browser }) => {
    const page = await browser.newPage({ deviceScaleFactor: density });
    await openPaused(page);
    const sizes = await page.evaluate(() =>
      [...document.querySelectorAll("canvas")].map((canvas) => [
        canvas.width - Math.round(canvas.clientWidth * devicePixelRatio),
        canvas.height - Math.round(canvas.clientHeight * devicePixelRatio),
        devicePixelRatio,
      ]),
    );
    expect(sizes).toEqual([1, 2, 3].map(() => [0, 0, density]));
    await page.setViewportSize({ width: 700, height: 800 }); // and still after a new size
    await expect
      .poll(() =>
        page.evaluate(() => {
          const canvas = document.querySelector<HTMLCanvasElement>("#picture")!;
          return canvas.width / canvas.clientWidth;
        }),
      )
      .toBeCloseTo(density, 1);
    await page.close();
  });
}

test.describe("with less motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("nothing moves until Play, and then only two pictures per second", async ({ page }) => {
    await open(page);
    await expect(play(page)).toHaveText("Replay");
    expect(await stepOf(page)).toBe(TOY_STEPS); // it shows the finished run
    await page.waitForTimeout(1200);
    expect(await stepOf(page)).toBe(TOY_STEPS);

    await page.evaluate(() => {
      const seen = new Set<string>();
      Object.assign(window, { seen });
      new MutationObserver(() => seen.add(document.querySelector("#step")!.textContent)).observe(
        document.querySelector("#step")!,
        { childList: true, characterData: true, subtree: true },
      );
    });
    await play(page).click();
    await page.waitForTimeout(2200);
    await play(page).click();
    const pictures = await page.evaluate(
      () => (window as unknown as { seen: Set<string> }).seen.size,
    );
    expect(pictures).toBeGreaterThanOrEqual(3);
    expect(pictures).toBeLessThanOrEqual(6); // the start, up to 4 pictures, and the pause
  });
});

test("the math sentence has the numbers and versions of the results file", async ({ page }) => {
  await openPaused(page);
  const { versions, inputs, different, functions } = results.builtInMath;
  await expect(page.locator("#math")).toHaveText(
    `The built-in exp, log, sin and cos of Node ${versions.node}, Chromium ${versions.chromium}, Firefox ${versions.firefox} and WebKit ${versions.webkit} disagree on ${write(different)} of ${write(inputs)} test inputs, so SiliconLoom has its own, translated from Sun's fdlibm, which give the same results in all four.`,
  );
  const sum = (key: "inputs" | "different") =>
    Object.values(functions).reduce((total, counts) => total + counts[key], 0);
  expect([sum("inputs"), sum("different")]).toEqual([inputs, different]);
});

test("the fonts and everything else come from the page's own address", async ({
  page,
  baseURL,
}) => {
  const outside: string[] = [];
  page.on("request", (request) => {
    if (!request.url().startsWith(baseURL!) && !request.url().startsWith("data:")) {
      outside.push(request.url());
    }
  });
  await openPaused(page);
  const fonts = await page.evaluate(() =>
    [...document.fonts].filter((font) => font.status === "loaded").map((font) => font.family),
  );
  expect(fonts.map((name) => name.replaceAll('"', "")).sort()).toEqual(["B612 Mono", "Jost"]);
  // Both fonts have to come with their licenses.
  const link = page.locator("footer a", { hasText: "Licenses" });
  const answer = await page.request.get((await link.getAttribute("href"))!);
  expect((await answer.text()).match(/SIL OPEN FONT LICENSE Version 1\.1/g)).toHaveLength(2);
  expect(outside).toEqual([]);
});

test("the published scripts keep the license notice of the borrowed math", async ({ page }) => {
  await openPaused(page);
  const text = (await scriptsOf(page)).join("\n");
  expect(text).toContain("Copyright (C) 1993 by Sun Microsystems, Inc.");
  expect(text).toContain("Copyright (C) 2004 by Sun Microsystems, Inc.");
});

test("after going away and back, the speed is the one that the menu shows", async ({ page }) => {
  await page.clock.install();
  await openPaused(page);
  await page.getByLabel("Speed").selectOption("4");
  await page.locator("footer a").first().click();
  await expect(page).toHaveURL(/licenses/);
  await page.goBack();
  await page.locator("html[data-ready]").waitFor();
  await page.clock.pauseAt(Date.now() + 60_000);
  await timeline(page).press("Home");
  await play(page).click();
  await page.clock.runFor(1000);
  await play(page).click();
  const steps = 625 * Number(await page.getByLabel("Speed").inputValue());
  const time = await stepOf(page);
  expect(time).toBeGreaterThan(steps * 0.95 - 1);
  expect(time).toBeLessThanOrEqual(steps);
});

for (const [name, options] of [
  ["without JavaScript", { javaScriptEnabled: false }],
  ["if its script does not load", {}],
] as const) {
  test(`${name}, the page says so and shows no numbers of a run`, async ({ browser }) => {
    const page = await browser.newPage(options);
    await page.route("**/*.js", (route) => route.abort());
    await page.goto("toy/");
    await expect(page.getByText("its script did not start")).toBeVisible();
    await expect(page.locator(".counters")).toBeHidden();
    await expect(page.locator("#verdict")).toBeHidden();
    expect(await page.locator("[data-count]").allTextContents()).toEqual(["", "", "", ""]);
    await page.close();
  });
}
