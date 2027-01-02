/** Opens pages for the page tests, and collects what goes wrong on them. */
import type { Page } from "playwright/test";

/** Problems that a visitor would only see in the browser's console. */
export const problems = new WeakMap<Page, string[]>();

/** Goes to a page of the site by its address inside the site, such as "results/". */
export async function goTo(page: Page, path: string): Promise<void> {
  const list: string[] = [];
  problems.set(page, list);
  // With the stack, which says whether a script of the page has failed or the tool that drives the page.
  page.on("pageerror", (error) => list.push(`${error.message}\n${error.stack}`));
  page.on("console", (message) => message.type() === "error" && list.push(message.text()));
  page.on("requestfailed", (request) => list.push(`failed: ${request.url()}`));
  await page.goto(path);
  await page.evaluate(() => document.fonts.ready);
}

/** The same, for a page that is ready only once its script has done something. */
export async function openPage(page: Page, path: string): Promise<void> {
  await goTo(page, path);
  await page.locator("html[data-ready]").waitFor();
}

/**
 * Lets everything on an open page show at once instead of fading in. A browser does not count what is still
 * invisible. So on a fast computer, a test could look before a text is there, and would miss it.
 */
export async function withoutFading(page: Page): Promise<void> {
  await page.addStyleTag({ content: "* { transition: none !important }" });
}

/** The texts of all script files that the page has loaded. */
export async function scriptsOf(page: Page): Promise<string[]> {
  const addresses = await page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .map(({ name }) => name)
      .filter((name) => name.endsWith(".js")),
  );
  return Promise.all(addresses.map(async (name) => (await page.request.get(name)).text()));
}

/**
 * Runs in the page before its own scripts. Then the browser draws on every canvas without the graphics card. On
 * GitHub's computers, WebKit only imitates such a card. It smooths an edge a little differently when it draws the
 * same shape again, which matters to tests that compare drawings pixel by pixel. And it falls behind when a test
 * asks for many pictures in a row. Then the whole page can stand still for five seconds.
 */
export const EXACT_DRAWINGS = () => {
  const own = HTMLCanvasElement.prototype;
  const real = Reflect.get(own, "getContext") as (kind: string, options?: object) => unknown;
  Object.defineProperty(own, "getContext", {
    value: new Proxy(real, {
      apply: (method, canvas, [kind, options]: [string, object?]) =>
        Reflect.apply(method, canvas, [
          kind,
          kind === "2d" ? { ...options, willReadFrequently: true } : options,
        ]),
    }),
  });
};

/** Runs in the page before its own scripts. Then no canvas can draw in 3D. */
export const NO_3D = () => {
  const own = HTMLCanvasElement.prototype;
  const real = Reflect.get(own, "getContext") as (kind: string) => unknown;
  Object.defineProperty(own, "getContext", {
    value: new Proxy(real, {
      apply: (method, canvas, words: [string]) =>
        words[0].startsWith("webgl") ? null : Reflect.apply(method, canvas, words),
    }),
  });
};
