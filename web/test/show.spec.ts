/**
 * The site shows before it tells. Every part of a page starts with a picture, an animation or something to try,
 * and says what it has to say in about 40 words. Longer texts open on click.
 */
import { expect, type Page, test } from "playwright/test";
import { openPage } from "./open.ts";

const PATHS = ["studio/"];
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
    const SKIPPED = "script, style, svg, button, select, label, input, summary, #hash, .hidden";
    const SHOWS =
      "canvas, svg, button, select, input, summary, [role=slider], .chart, .legend i, .button";
    const main = document.querySelector("main")!;
    const sections = [...main.querySelectorAll("section")].filter(isSeen);
    const texts = new Map<Element | undefined, { words: string[]; tops: number[] }>();
    const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const element = walker.currentNode.parentElement!;
      const words = (walker.currentNode as Text).data.match(/\p{L}[\p{L}'’-]*/gu) ?? [];
      if (words.length === 0 || element.closest(SKIPPED) !== null || !isSeen(element)) continue;
      const section = element.closest("section") ?? undefined;
      const own = texts.get(section) ?? { words: [], tops: [] };
      texts.set(section, own);
      own.words.push(...words);
      if (element.closest("h1, h2, h3") === null) {
        own.tops.push(element.getBoundingClientRect().top);
      }
    }
    const parts = sections.map((section) => {
      const { words = [], tops = [] } = texts.get(section) ?? {};
      const shows = [...section.querySelectorAll(SHOWS)].filter(isSeen);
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
    for (const path of PATHS) {
      test(`every part of /${path} shows something first, and needs about 40 words`, async ({
        page,
      }) => {
        await openPage(page, path);
        const { parts, outside } = await partsOf(page);
        expect(parts.length).toBeGreaterThan(1);
        for (const { name: part, words, below } of parts) {
          expect(words.length, `${part}: ${words.join(" ")}`).toBeLessThanOrEqual(ABOUT_40);
          // Next to the text or above it, with a little room for letters that are taller than a picture.
          if (below !== undefined) expect(below, part).toBeLessThanOrEqual(8);
        }
        expect(outside).toEqual([]);
      });
    }
  });
}
