/**
 * What holds for every page of the site: it loads without problems, its links work, and its texts are whole.
 * Then the pages that show a document, the results or the finished chip: they have to show all of it.
 */
import { readFileSync } from "node:fs";
import { expect, type Page, test } from "playwright/test";
import results from "../../bench/results.json" with { type: "json" };
import { PAGES } from "../src/layouts/pages.ts";
import { EXACT_DRAWINGS, goTo, NO_3D, openPage, problems } from "./open.ts";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const PATHS = ["", "toy/", "licenses/", ...PAGES.map(({ path }) => path)];
/** Pages that draw their pictures anew all the time. The small chips on the results page are painted only once. */
const WITH_DRAWINGS = [
  "toy/",
  "studio/",
  "learn/what-a-chip-is/",
  "algorithms/placement/",
  "about/",
];
const WITH_SCRIPT = [...WITH_DRAWINGS, "results/"];
/** The only other websites that a page may link to. The tests never go there. */
const OUTSIDE = [
  "github.com",
  "doi.org",
  "netlib.org",
  "csrc.nist.gov",
  "www.rfc-editor.org",
  "mpmath.org",
  "playwright.dev",
];
/** Words that really consist of letters and a digit. */
const NAMES =
  /^(met[1-5]|(one|both|pass)\d|adder4|mult8|sky130(_fd_sc_hd)?|Philox4x32|Random123|Math\.\w+|\d+x|x64)$/i;

for (const path of PATHS) {
  test(`/${path} loads without problems, and says what it is`, async ({ page, baseURL }) => {
    const outside: string[] = [];
    page.on("request", (request) => {
      const address = request.url();
      if (!address.startsWith(baseURL!) && !/^(data|blob):/.test(address)) outside.push(address);
    });
    await goTo(page, path);
    await expect(page).toHaveTitle(/^(SiliconLoom|.+ \| SiliconLoom)$/);
    const description = page.locator('meta[name="description"]');
    expect((await description.getAttribute("content"))!.length).toBeGreaterThan(50);
    // The picture for link previews needs its full final address, and it has to exist.
    const preview = await page.locator('meta[property="og:image"]').getAttribute("content");
    expect(preview).toBe("https://godtier812.github.io/siliconloom/preview.png");
    const answer = await page.request.get(new URL(new URL(preview!).pathname, page.url()).href);
    expect(answer.headers()["content-type"]).toBe("image/png");
    const current = page.locator('header [aria-current="page"]');
    await expect(current).toHaveCount(PAGES.some((entry) => entry.path === path) ? 1 : 0);
    // One main title, and no level of titles left out.
    const levels = await page
      .locator("h1, h2, h3, h4")
      .evaluateAll((titles) =>
        titles
          .filter((title) => title.checkVisibility())
          .map((title) => Number(title.tagName.slice(1))),
      );
    expect(levels[0]).toBe(1);
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    levels.forEach((level, i) => {
      if (i > 0) expect(level - levels[i - 1]).toBeLessThanOrEqual(1);
    });
    expect(problems.get(page)).toEqual([]);
    expect(outside).toEqual([]);
  });

  test(`every link on /${path} works`, async ({ page, baseURL }) => {
    await goTo(page, path);
    const links = await page
      .locator("a[href]")
      .evaluateAll((all) => all.map((link) => (link as HTMLAnchorElement).href));
    expect(links.length).toBeGreaterThan(5);
    for (const link of new Set(links)) {
      const address = new URL(link);
      if (!link.startsWith(baseURL!)) {
        expect(address.protocol, link).toBe("https:");
        expect(OUTSIDE, link).toContain(address.hostname);
        continue;
      }
      const answer = await page.request.get(link);
      expect(answer.status(), link).toBe(200);
      if (address.hash !== "") {
        expect(await answer.text(), link).toContain(`id="${address.hash.slice(1)}"`);
      }
    }
  });

  test(`no words on /${path} run together`, async ({ page }) => {
    await goTo(page, path);
    // Some pages show parts of their text only once their script is ready.
    if (WITH_SCRIPT.includes(path)) await page.locator("html[data-ready]").waitFor();
    const found = await page.evaluate(() => {
      const blockOf = (node: Node): Element => {
        let element = node.parentElement!;
        while (getComputedStyle(element).display.startsWith("inline")) {
          element = element.parentElement!;
        }
        return element;
      };
      const joints: string[] = [];
      const words: string[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let before: Text | undefined;
      while (walker.nextNode()) {
        const now = walker.currentNode as Text;
        const element = now.parentElement!;
        if (element.closest("script, style, svg, #hash, pre, button, label, sup, sub")) continue;
        if (now.data.trim() === "") {
          before = undefined; // a space between two tags
          continue;
        }
        if (element.closest("code") === null) words.push(...now.data.split(/[\s,;:()/"–-]+/));
        if (before !== undefined && blockOf(before) === blockOf(now)) {
          // A link or a bold word may touch a bracket or a full stop, but no other word.
          const touches = /[\p{L}\d,.;:!?)]$/u.test(before.data) && /^[\p{L}\d(]/u.test(now.data);
          if (touches) joints.push(`${before.data.slice(-20)}|${now.data.slice(0, 20)}`);
        }
        before = now;
      }
      return { joints, words };
    });
    expect(found.joints).toEqual([]);
    const mixed = found.words
      .map((word) => word.replace(/[.!?]+$/, ""))
      .filter((word) => /\p{L}{3}\d|\d\p{L}{3}/u.test(word) && !NAMES.test(word));
    expect(mixed).toEqual([]);
  });

  test(`/${path} is never wider than a small phone`, async ({ page }) => {
    await page.setViewportSize({ width: 340, height: 600 });
    await goTo(page, path);
    const [content, screen] = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      innerWidth,
    ]);
    expect(content).toBeLessThanOrEqual(screen);
  });
}

/** The visible text of a page, with simple quotation marks and single spaces. */
async function textOf(page: Page, selector: string): Promise<string> {
  return simple(await page.locator(selector).innerText());
}
const simple = (text: string) =>
  text.replaceAll(/[“”]/g, '"').replaceAll(/[‘’]/g, "'").replaceAll(/\s+/g, " ");

// --- Drawings

for (const path of WITH_DRAWINGS) {
  test(`on /${path}, no drawing depends on what was drawn before`, async ({ page }) => {
    await page.addInitScript(EXACT_DRAWINGS);
    await page.emulateMedia({ reducedMotion: "reduce" }); // or a story would move on by itself
    await openPage(page, path);
    const timeline = page.locator("#timeline");
    if ((await timeline.count()) > 0) {
      await timeline.press("Home");
      await timeline.press("PageUp");
    }
    const changed = await page.evaluate(async () => {
      const drawings = [...document.querySelectorAll("canvas")].filter(
        ({ offsetParent, width }) => offsetParent !== null && width > 0,
      );
      const read = (canvas: HTMLCanvasElement) =>
        canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
      const drawAgain = async () => {
        dispatchEvent(new Event("resize"));
        await new Promise((resolve) => requestAnimationFrame(resolve));
      };
      await drawAgain();
      await drawAgain();
      const usual = drawings.map(read);
      // A new size makes the browser forget all settings of a drawing, such as the shape of line ends.
      for (const canvas of drawings) canvas.width += 0;
      await drawAgain();
      return drawings.map((canvas, k) => {
        const now = read(canvas);
        const pixels = usual[k].filter((part, i) => part !== now[i]).length;
        return `#${canvas.id}: ${pixels}`;
      });
    });
    expect(changed.length).toBeGreaterThan(0);
    for (const drawing of changed) expect(drawing).toMatch(/: 0$/);
  });
}

// --- Licenses

/** Everything by others that the site carries, with the file that holds the license. */
const LICENSES = [
  { name: "Jost", file: "web/src/fonts/jost/OFL.txt", says: "The Jost Project Authors" },
  { name: "B612 Mono", file: "web/src/fonts/b612-mono/OFL.txt", says: "The B612 Project Authors" },
  { name: "Three.js", file: "web/node_modules/three/LICENSE", says: "The MIT License" },
  { name: "SKY130", file: "pdk/sky130/LICENSE", says: "The SkyWater PDK Authors" },
  { name: "Random123", file: "docs/licenses/random123.txt", says: "D. E. Shaw Research" },
];

test("one small link in the footer of every page leads to the full text of every license", async ({
  page,
}) => {
  for (const path of PATHS) {
    await goTo(page, path);
    await expect(page.locator("footer a")).toHaveText(["Licenses"]);
  }
  await page.locator("footer a").click();
  await expect(page).toHaveURL(/\/licenses\/$/);
  const parts = page.locator("details");
  await expect(parts).toHaveCount(LICENSES.length + 1); // the last one is the notice in the engine's math
  for (const { name, file, says } of LICENSES) {
    const part = parts.filter({ has: page.locator("summary", { hasText: name }) });
    await expect(part.locator("pre")).toBeHidden();
    await part.locator("summary").click();
    await expect(part.locator("pre")).toBeVisible();
    await expect(part).toContainText(says);
    // A web page always ends its lines in the short way, also where a file uses the one of Windows.
    const license = read(file).replaceAll("\r\n", "\n");
    expect(await part.locator("pre").textContent(), file).toBe(license);
  }
  // Sun's notice has to stay whole. It stands at the top of the file with the borrowed functions.
  const notice = parts.filter({ has: page.locator("summary", { hasText: "fdlibm" }) });
  const lines = (await notice.locator("pre").textContent())!.trim().split("\n");
  expect(lines.length).toBeGreaterThan(12);
  const math = read("engine/src/core/math.ts").split("\n");
  const start = math.indexOf(" * @license") + 1;
  expect(math.slice(start, start + lines.length)).toEqual(
    lines.map((line) => ` * ${line}`.trimEnd()),
  );
  expect(math[start + lines.length]).toBe(" */");
});

// --- Results

/** All values in a part of the file, with the names that lead to them. */
const leaves = (value: unknown, name = ""): { name: string; value: unknown }[] =>
  typeof value === "object" && value !== null
    ? Object.entries(value).flatMap(([key, inner]) => leaves(inner, `${name}.${key}`))
    : [{ name, value }];

/** Opens the results page with all of its numbers. */
async function openNumbers(page: Page): Promise<void> {
  await goTo(page, "results/");
  await page.evaluate(() => {
    for (const part of document.querySelectorAll("details")) part.open = true;
  });
}

test("the results page shows every number in the file on a click, and nothing that is not measured", async ({
  page,
}) => {
  await openNumbers(page);
  const text = await textOf(page, ".more-parts");
  const all = [
    ...leaves(results.designs),
    ...leaves(results.builtInMath.functions),
    ...leaves(results.openingShot),
  ];
  const numbers = all.filter(({ value }) => typeof value === "number");
  expect(numbers.length).toBeGreaterThan(80);
  for (const { name, value } of numbers) {
    const shown = name.includes("runtime_ms")
      ? (value as number).toLocaleString("en-US", {
          minimumSignificantDigits: 3,
          maximumSignificantDigits: 3,
        })
      : (value as number).toLocaleString("en-US", { maximumFractionDigits: 1 });
    // As a whole number, not as a part of a longer one.
    const whole = new RegExp(`(?<![\\d.,])${shown.replaceAll(".", "\\.")}(?![\\d]|[.,]\\d)`);
    expect(text, `${name} = ${shown}`).toMatch(whole);
  }
  // Rows for what is still missing come back once somebody has measured it.
  expect(all.filter(({ value }) => value === null).length).toBeGreaterThan(5);
  await expect(page.getByText("not measured yet")).toHaveCount(0);
  // Every check, with its result, for both chips.
  const checks = results.designs.flatMap(({ checks: own }) => Object.values(own));
  await expect(page.locator("[data-status]")).toHaveCount(checks.length);
  const count = (status: string) => checks.filter((one) => one === status).length;
  await expect(page.locator('[data-status="passed"]')).toHaveCount(count("passed"));
  await expect(page.locator('[data-status="not run"]')).toHaveText(
    Array.from({ length: count("not run") }, () => "not run"),
  );
});

test("on the results page, every number stands under its own label", async ({ page }) => {
  await openNumbers(page);
  /** The tables of a part: for each one, its column titles, and its cells by the label of the row. */
  const tables = (id: string) =>
    page.evaluate((id) => {
      const text = (cell: Element) => cell.textContent.trim();
      return [...document.querySelectorAll(`#numbers-${id} table`)].map((table) => ({
        columns: [...table.querySelectorAll("thead th")].slice(1).map(text),
        rows: Object.fromEntries(
          [...table.querySelectorAll("tbody tr")].map((row) => [
            text(row.querySelector("th")!),
            [...row.querySelectorAll("td")].map(text),
          ]),
        ),
      }));
    }, id);
  const [adder, multiplier] = results.designs;
  expect([adder.name, multiplier.name]).toEqual(["adder4", "mult8"]);
  const both = ["4-bit adder", "8 × 8 multiplier"];
  const short = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 1 });
  const each = (pick: (design: typeof adder) => string) => [pick(adder), pick(multiplier)];

  expect(await tables("chips")).toEqual([
    {
      columns: both,
      rows: {
        Seed: each(({ seed }) => short(seed)),
        Gates: each(({ gates }) => short(gates)),
        Nets: each(({ nets }) => short(nets)),
        Rows: each(({ rows }) => short(rows)),
        Area: each(({ area_um2 }) => `${short(area_um2)} µm²`),
        "Wire estimate, gates at random places": each(
          (design) => `${short(design.wire_estimate_at_start_um)} µm`,
        ),
        "Wire estimate, gates placed": each((design) => `${short(design.wire_estimate_um)} µm`),
        "Wire, as drawn": each(({ wire_um }) => `${short(wire_um)} µm`),
        "Vias between two layers of metal": each(({ vias }) => short(vias)),
        "Contacts to the gates": each(({ contacts }) => short(contacts)),
        "Routing rounds": each(({ routing_rounds }) => short(routing_rounds)),
      },
    },
  ]);
  // The pictures above the table carry the right names as well.
  const figures = page.locator(".pair figure");
  await expect(figures.locator("figcaption")).toHaveText(both);
  await expect(figures.nth(0).locator("svg > use")).toHaveCount(adder.gates);
  await expect(figures.nth(1).locator("svg > use")).toHaveCount(multiplier.gates);

  await expect(page.locator("#numbers-seeds h3")).toHaveText(
    [adder, multiplier].map(({ seeds }, i) => `${both[i]}, seeds ${seeds.first} to ${seeds.last}`),
  );
  type Spread = { low: number; median: number; high: number };
  const spread = ({ low, median, high }: Spread) => [low, median, high].map(short);
  expect(await tables("seeds")).toEqual(
    [adder, multiplier].map(({ seeds }) => ({
      columns: ["lowest", "median", "highest"],
      rows: {
        "Wire estimate, gates at random places (µm)": spread(seeds.wire_estimate_at_start_um),
        "Wire estimate, gates placed (µm)": spread(seeds.wire_estimate_um),
        "Wire, as drawn (µm)": spread(seeds.wire_um),
        "Vias between two layers of metal": spread(seeds.vias),
        "Routing rounds": spread(seeds.routing_rounds),
      },
    })),
  );

  const digits = { minimumSignificantDigits: 3, maximumSignificantDigits: 3 };
  const time = ({ low, median, high }: Spread) => {
    const [a, b, c] = [median, low, high].map((value) => value.toLocaleString("en-US", digits));
    return `${a} (${b} to ${c})`;
  };
  expect(await tables("time")).toEqual([
    {
      columns: both,
      rows: {
        "Read the design": each(({ runtime_ms }) => time(runtime_ms.read)),
        Floorplan: each(({ runtime_ms }) => time(runtime_ms.floorplan)),
        Place: each(({ runtime_ms }) => time(runtime_ms.place)),
        Route: each(({ runtime_ms }) => time(runtime_ms.route)),
        Check: each(({ runtime_ms }) => time(runtime_ms.check)),
        "All together": each(({ runtime_ms }) => time(runtime_ms.total)),
      },
    },
  ]);
  const [checks] = await tables("checks");
  expect(checks.columns).toEqual(both);
  expect(checks.rows["No two nets touch"]).toEqual(each((design) => design.checks.short));
  expect(checks.rows["Enough space between wires"]).toEqual(
    each((design) => design.checks.spacing),
  );
  expect(Object.values(checks.rows)).toEqual(
    Object.keys(adder.checks).map((id) => each((d) => d.checks[id as keyof typeof d.checks])),
  );
  const [shot] = await tables("shot");
  expect(shot.columns).toEqual(["median", "19 of 20 at most", "pictures"]);
  expect(Object.values(shot.rows)).toEqual(
    results.openingShot.browsers.map((browser) =>
      [browser.median_ms, browser.nineteen_of_twenty_ms, browser.pictures].map(short),
    ),
  );
  const [math] = await tables("math");
  expect(math.columns).toEqual(["inputs", "different"]);
  expect(math.rows["Math.exp"]).toEqual(
    [results.builtInMath.functions.exp.inputs, results.builtInMath.functions.exp.different].map(
      short,
    ),
  );
});

// --- The start page

test("the start page leads to the studio and to every other page", async ({ page }) => {
  await goTo(page, "");
  for (const { path, name } of PAGES) {
    const entry = page.locator(".index li", { has: page.locator(`a[href$="/${path}"]`) });
    await expect(entry.getByRole("link")).toHaveText(name);
    // Each page has a picture of its own, and a click on it leads there, too.
    const { width, height } = (await entry.locator("svg").boundingBox())!;
    expect(Math.min(width, height)).toBeGreaterThan(80);
    await entry.locator("svg").click({ force: true }); // the link lies over the picture
    await expect(page).toHaveURL(new RegExp(`/${path}$`));
    await goTo(page, "");
  }
  await page.getByRole("link", { name: "Build a chip" }).click();
  await expect(page).toHaveURL(/\/studio\/$/);
  await expect(page.locator("h1")).toHaveText("A 4-bit adder");
});

test("on phones, the start page shows the chip first, and the words begin on the same screen", async ({
  page,
}) => {
  for (const [width, height, last] of [
    [390, 664, ".lead"],
    [390, 844, ".words .button"], // on a taller phone, there is room for all of it
  ] as const) {
    await page.setViewportSize({ width, height });
    await goTo(page, "");
    const [title, chip, words] = await Promise.all(
      ["h1", "#shot .stage", last].map(async (part) => (await page.locator(part).boundingBox())!),
    );
    expect(title.y + title.height).toBeLessThanOrEqual(chip.y + 1);
    expect(chip.height).toBeGreaterThan(0.4 * height);
    expect(chip.y + chip.height).toBeLessThan(words.y);
    const end = last === ".lead" ? words.y + 24 : words.y + words.height;
    expect(end, `${last} at ${width} x ${height}`).toBeLessThanOrEqual(height);
  }
});

for (const javaScriptEnabled of [true, false]) {
  test.describe(javaScriptEnabled ? "without 3D" : "without JavaScript", () => {
    test.use({ javaScriptEnabled });
    test("the start page shows the finished multiplier, piece by piece", async ({ page }) => {
      if (javaScriptEnabled) await page.addInitScript(NO_3D);
      await page.goto("");
      const chip = results.designs.find(({ name }) => name === "mult8")!;
      const picture = page.getByRole("img", { name: /finished layout of a multiplier/ });
      await expect(picture).toBeVisible();
      // Counted again from the picture itself: its lines are in steps of 10 nanometers.
      const paths = await picture
        .locator("defs > path")
        .evaluateAll((all) => all.map((one) => [one.id, one.getAttribute("d")!] as const));
      const drawn = (end: string) =>
        paths.filter(([id]) => id.endsWith(end)).flatMap(([, d]) => d.match(/[hv]-?\d+/g) ?? []);
      const length = [1, 2, 3, 4]
        .flatMap((layer) => drawn(`met${layer}`))
        .reduce((sum, part) => sum + Math.abs(Number(part.slice(1))), 0);
      expect(length / 100).toBeCloseTo(chip.wire_um, 2);
      expect(drawn("-knots")).toHaveLength(chip.vias + chip.contacts);
      await expect(picture.locator(":scope > use")).toHaveCount(chip.gates);
      const caption = page.locator("figcaption p").filter({ visible: true });
      await expect(caption).toHaveCount(1);
      await expect(caption).toContainText(
        `${chip.gates} gates and ${(chip.wire_um / 1000).toFixed(1)} mm of wire, seed ${chip.seed}.`,
      );
    });
  });
}
