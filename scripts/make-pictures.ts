/**
 * Makes the moving picture for the README and the still one for link previews, both from the real start page at
 * fixed moments of its replay.
 *
 *   pnpm pictures:make
 *
 * It builds the site first. The test build of Chromium draws without a graphics card, so the pictures do not
 * depend on the computer that makes them. docs/pictures/pictures.json says which chip they show.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import gifenc from "gifenc";
import { chromium, type Page } from "playwright";
import { serveSite } from "./serve-site.ts";
import { tidyJson } from "./tidy-json.ts";

const root = resolve(import.meta.dirname, "..");
const json = (path: string) => JSON.parse(readFileSync(resolve(root, path), "utf8")) as unknown;

/** The moving picture: from which second to which, and how far the replay goes between two pictures. */
const MOVING = { width: 640, height: 400, from: 0.5, step: 0.16, colors: 48 };
/**
 * How long each picture stays, in milliseconds. The finished chip comes first and stays longest. So people who
 * have moving pictures switched off still see it.
 */
const DELAY = { finished: 2600, each: 100 };
const STILL = { width: 1280, height: 640 };

/**
 * The soft light around the wires is dark, and a GIF has few colors. So before the colors are chosen, the dark
 * tones are pulled apart. That gives them more of the few.
 */
const CURVE = 0.6;
const pullApart = (part: number) => 255 * (part / 255) ** CURVE;
const backAgain = (part: number) => Math.round(255 * (part / 255) ** (1 / CURVE));
/**
 * How far each of 4 x 4 dark pixels moves toward a neighboring color. Seen from a normal distance, this pattern of
 * dots makes a hard step between two colors look soft. The order of the numbers is B. E. Bayer's.
 */
const DOTS = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((n) => 8 * (n / 16 - 0.5));
const DARK = 70;

/** What the page's shot offers to this script. */
type Shot = HTMLElement & {
  opening: { model: { duration: number }; seek(time: number): void };
};

/** Opens the start page with a drawing area of a fixed size. */
async function openShot(page: Page, address: string, style: string): Promise<number> {
  await page.goto(address);
  await page.waitForFunction(() => "opening" in document.querySelector("#shot")!);
  await page.addStyleTag({ content: style });
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(() => document.querySelector<Shot>("#shot")!.opening.model.duration);
}

/** The pixels of the drawing at some time, four bytes each. It is drawn larger and made smaller here. */
async function pixelsAt(page: Page, time: number): Promise<Uint8Array> {
  const text = await page.evaluate(
    ({ time, width, height }) => {
      const shot = document.querySelector<Shot>("#shot")!;
      shot.opening.seek(time);
      const copy = document.createElement("canvas");
      [copy.width, copy.height] = [width, height];
      const context = copy.getContext("2d")!;
      context.imageSmoothingQuality = "high";
      context.drawImage(shot.querySelector("canvas")!, 0, 0, width, height);
      const { data } = context.getImageData(0, 0, width, height);
      let text = "";
      for (let i = 0; i < data.length; i += 30_000) {
        text += String.fromCharCode(...data.subarray(i, i + 30_000));
      }
      return btoa(text);
    },
    { time, width: MOVING.width, height: MOVING.height },
  );
  return Uint8Array.from(Buffer.from(text, "base64"));
}

/** Pulls the dark tones of a picture apart. If asked, it also lays the dots over the dark parts. */
function prepare(frame: Uint8Array, width: number, withDots: boolean): Uint8Array {
  const ready = new Uint8Array(frame.length).fill(255);
  for (let at = 0; at < frame.length; at += 4) {
    const [column, row] = [(at / 4) % width, Math.floor(at / 4 / width)];
    const isDark = Math.max(frame[at], frame[at + 1], frame[at + 2]) < DARK;
    const dot = withDots && isDark ? DOTS[4 * (row % 4) + (column % 4)] : 0;
    for (const k of [at, at + 1, at + 2]) {
      ready[k] = Math.min(255, Math.max(0, pullApart(frame[k]) + dot));
    }
  }
  return ready;
}

async function makeMoving(page: Page, address: string): Promise<Uint8Array> {
  const { width, height, from, step, colors } = MOVING;
  const duration = await openShot(
    page,
    address,
    `.stage { width: ${width}px !important; height: ${height}px !important; min-height: 0 !important }`,
  );
  const times = Array.from(
    { length: Math.ceil((duration - from) / step) },
    (_, i) => from + i * step,
  );
  const frames: Uint8Array[] = [];
  for (const time of [duration, ...times]) frames.push(await pixelsAt(page, time));

  // One list of colors for all pictures, taken from some of them. Otherwise the colors would flicker.
  const some = frames.filter((_, i) => i % 9 === 4).map((frame) => prepare(frame, width, false));
  const chosen = gifenc.quantize(Uint8Array.from(Buffer.concat(some)), colors, {
    format: "rgb565",
  });
  // One more entry means "as in the picture before".
  const palette = [...chosen.map((color) => color.slice(0, 3).map(backAgain)), [0, 0, 0]];
  const asBefore = { transparent: true, transparentIndex: colors, dispose: 1 };
  const all = { transparent: false, dispose: 1 };
  const sizeOf = (pixels: Uint8Array, options: typeof asBefore | typeof all) => {
    const alone = gifenc.GIFEncoder();
    alone.writeFrame(pixels, width, height, { palette, ...options });
    return alone.bytes().length;
  };
  const gif = gifenc.GIFEncoder();
  let before: Uint8Array = new Uint8Array();
  frames.forEach((frame, i) => {
    const pixels = gifenc.applyPalette(prepare(frame, width, true), chosen, "rgb565");
    const changed = pixels.map((color, k) => (color === before[k] ? colors : color));
    before = pixels;
    const isShorter = i > 0 && sizeOf(changed, asBefore) < sizeOf(pixels, all);
    gif.writeFrame(isShorter ? changed : pixels, width, height, {
      ...(isShorter ? asBefore : all),
      ...(i === 0 ? { palette, repeat: 0 } : {}),
      delay: i === 0 ? DELAY.finished : DELAY.each,
    });
  });
  gif.finish();
  return gif.bytes();
}

/** The name, the sentence and the finished chip, without the parts that only work on the page. */
async function makeStill(page: Page, address: string): Promise<Uint8Array> {
  const { width, height } = STILL;
  const duration = await openShot(
    page,
    address,
    `header, footer, .index, #shot figcaption, .words p:last-child { display: none !important }
     .opening { height: ${height}px !important }
     .stage { height: ${height - 40}px !important }
     .stage canvas { transition: none !important }`,
  );
  await page.evaluate((time) => {
    document.querySelector<Shot>("#shot")!.opening.seek(time);
  }, duration);
  return page.screenshot({ clip: { x: 0, y: 0, width, height }, animations: "disabled" });
}

execFileSync("pnpm", ["build"], { cwd: root, stdio: "ignore" });
const site = await serveSite();
const browser = await chromium.launch();
const inPage = async (
  density: number,
  make: (page: Page, address: string) => Promise<Uint8Array>,
): Promise<Uint8Array> => {
  const viewport = { width: STILL.width, height: 900 };
  const page = await browser.newPage({ viewport, deviceScaleFactor: density });
  return make(page, site.address);
};
const pictures = [
  { path: "docs/pictures/opening.gif", ...MOVING, bytes: await inPage(2, makeMoving) },
  { path: "web/public/preview.png", ...STILL, bytes: await inPage(1, makeStill) },
];
await browser.close();
site.close();

const { design, seed } = (
  json("designs/shown.json") as { opening: { design: string; seed: number } }
).opening;
const saved = json("engine/test/expected/chip-results.json") as Record<
  string,
  Record<string, string>
>;
const files = pictures.map(({ path, width, height, bytes }) => {
  mkdirSync(dirname(resolve(root, path)), { recursive: true });
  writeFileSync(resolve(root, path), bytes);
  console.log(`${path}: ${width} x ${height}, ${(bytes.length / 1e6).toFixed(2)} MB`);
  return { path, width, height, sha256: createHash("sha256").update(bytes).digest("hex") };
});
const about = {
  about:
    "Which chip the pictures show, and their fingerprints. Written only by pnpm pictures:make.",
  chip: { design, seed, hash: saved[design][`seed ${seed}`] },
  files,
};
writeFileSync(resolve(root, "docs/pictures/pictures.json"), await tidyJson(about));
