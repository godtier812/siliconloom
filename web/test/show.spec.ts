/**
 * The site shows before it tells. Every part of a page starts with a picture, an animation or something to try,
 * and says what it has to say in about 40 words. Longer texts open on click.
 */
import { expect, type Page, test } from "playwright/test";
import { goTo, openPage } from "./open.ts";

/** These pages never say that they are ready. The first one starts with a still picture until 3D is there. */
const ALWAYS_READY = ["", "licenses/"];

interface State {
  /** The part of the page to go to, if it does not show all of them at once. */
  at?: string;
  /** Something to click first, because its answer has words as well. */
  click?: string;
}
const LESSON: State[] = [
  { at: "guess" },
  { at: "guess", click: "#guesses [value='1']" },
  { at: "try" },
  { at: "try", click: "#layers [value='0']" },
  { at: "watch" },
  { at: "explain" },
  { at: "break" },
  { at: "break", click: "#another" },
];
const PAGES: { path: string; states: State[] }[] = [
  { path: "", states: [{}] },
  { path: "studio/", states: [{}] },
  { path: "learn/what-a-chip-is/", states: LESSON },
  { path: "toy/", states: [{}, { click: "#next" }] },
  {
    path: "algorithms/placement/",
    states: ["start", "net", "swap", "cool", "result"].map((at) => ({ at })),
  },
  {
    path: "results/",
    states: ["chips", "faults", "luck", "placing", "size"].map((at) => ({ at })),
  },
  { path: "about/", states: [{}] },
  { path: "licenses/", states: [{}] },
];
const ABOUT_40 = 44;
const SCREENS = [
  { name: "a desktop screen", viewport: { width: 1280, height: 800 } },
  { name: "a phone", viewport: { width: 390, height: 664 } },
];

interface Part {
  name: string;
  words: string[];
  /** How far the first picture begins below the first text, not counting titles. Undefined without text. */
  below: number | undefined;
}

/** What a visitor sees of each part, without opening anything. */
function partsOf(page: Page): Promise<{ parts: Part[]; outside: string[] }> {
  return page.evaluate(() => {
    const isSeen = (element: Element) =>
      element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    /** Words on buttons and in menus are something to try, and those inside a picture belong to it. */
    const SKIPPED =
      "script, style, svg, button, .button, select, label, input, summary, .ways, .ways-on, #ways, #hash, .hidden";
    const SHOWS =
      "canvas, svg, button, select, input, summary, [role=slider], .chart, .legend i, .stop, .button";
    const main = document.querySelector("main")!;
    const sections = [...main.querySelectorAll("section")].filter(isSeen);
    const texts = new Map<Element | undefined, { words: string[]; tops: number[] }>();
    const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const element = walker.currentNode.parentElement!;
      const words = (walker.currentNode as Text).data.match(/\p{L}[\p{L}'’-]*/gu) ?? [];
      if (words.length === 0 || element.closest(SKIPPED) !== null || !isSeen(element)) continue;
      if (element.tagName === "H1") continue; // the title of the page
      // The labels of a shared picture count for the part that shows next to it.
      const shared = element.closest("[data-picture]")?.querySelectorAll("section") ?? [];
      const section = element.closest("section") ?? [...shared].find(isSeen);
      const own = texts.get(section) ?? { words: [], tops: [] };
      texts.set(section, own);
      own.words.push(...words);
      if (element.closest("h1, h2, h3") === null) {
        own.tops.push(element.getBoundingClientRect().top);
      }
    }
    const parts = sections.map((section) => {
      const { words = [], tops = [] } = texts.get(section) ?? {};
      // Several parts can share one picture, which stays on the screen next to them.
      const shared = section.closest<HTMLElement>("[data-picture]")?.dataset["picture"];
      const shows = [
        ...(shared === undefined ? [] : document.querySelectorAll(shared)),
        ...section.querySelectorAll(SHOWS),
      ].filter(isSeen);
      const first = Math.min(...shows.map((one) => one.getBoundingClientRect().top));
      const title = section.querySelector("h1, h2, h3")?.textContent.trim();
      return {
        name: title ?? section.id,
        words,
        below: tops.length === 0 ? undefined : Math.round(first - Math.min(...tops)),
      };
    });
    return { parts, outside: texts.get(undefined)?.words ?? [] };
  });
}

for (const { name, viewport } of SCREENS) {
  test.describe(`on ${name}`, () => {
    test.use({ viewport });
    for (const { path, states } of PAGES) {
      test(`every part of /${path} shows something first, and needs about 40 words`, async ({
        page,
      }) => {
        test.slow(path === "results/", "A slow computer needs some time to build all chips.");
        // Without motion, each step of a story shows its end at once, with all of its words.
        await page.emulateMedia({ reducedMotion: "reduce" });
        await (ALWAYS_READY.includes(path) ? goTo : openPage)(page, path);
        if (path === "results/") await page.locator("html[data-done]").waitFor();
        if (path === "") await page.locator('#shot:not([data-state="waiting"])').waitFor();
        for (const { at, click } of states) {
          if (at !== undefined) {
            await page.evaluate((id) => (location.hash = id), at);
            await expect(page.locator(`[data-step="${at}"]`)).toHaveCount(1);
            await page.waitForTimeout(550); // one text fades out, and the next one in
          }
          if (click !== undefined) await page.locator(click).click();
          const { parts, outside } = await partsOf(page);
          expect(parts.length).toBeGreaterThanOrEqual(1);
          for (const { name: part, words, below } of parts) {
            expect(words.length, `${part}: ${words.join(" ")}`).toBeLessThanOrEqual(ABOUT_40);
            // Next to the text or above it, with a little room for letters that are taller than a picture.
            if (below !== undefined) expect(below, part).toBeLessThanOrEqual(8);
          }
          expect(outside).toEqual([]);
        }
      });
    }
  });
}
