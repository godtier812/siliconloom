/** Tests the opening shot on the start page: what it draws, how it is loaded, and what happens without 3D. */
import { gzipSync } from "node:zlib";
import {
  buildChip,
  type ChipResult,
  inputBits,
  readDesign,
  readFactory,
} from "@siliconloom/engine";
import { expect, type Page, test } from "playwright/test";
import mult8 from "../../designs/mult8.json" with { type: "json" };
import shown from "../../designs/shown.json" with { type: "json" };
import sky130 from "../../pdk/sky130/sky130.json" with { type: "json" };
import { endPlace } from "../src/chip/places.ts";
import { type CameraView, project } from "../src/opening/camera.ts";
import type { OpeningElement } from "../src/opening/show.ts";
import { NO_3D, problems, scriptsOf } from "./open.ts";

/** The end of the shot, when nothing moves any more. */
const END = 13.4;
const COLORS = { met1: "#2f9bff", met2: "#f4512c", met3: "#ffc24a", met4: "#c9f7ff" };
const picture = (page: Page) => page.locator("#shot canvas");
const stateOf = (page: Page) => page.locator("#shot");

/**
 * Leaves out a test if its browser cannot draw in 3D on this computer. GitHub's computers have no graphics card,
 * and Firefox gives up there. Chromium can always draw, so at least one browser runs every test.
 */
async function needs3D(page: Page): Promise<void> {
  const has3D = await page.evaluate(
    () => document.createElement("canvas").getContext("webgl2") !== null,
  );
  if (page.context().browser()!.browserType().name() === "chromium") expect(has3D).toBe(true);
  test.skip(!has3D, "This browser cannot draw in 3D on this computer.");
}

/** Opens the start page, and waits until the shot runs. */
async function open(page: Page): Promise<void> {
  const list: string[] = [];
  problems.set(page, list);
  page.on("pageerror", (error) => list.push(error.message));
  page.on("console", (message) => message.type() === "error" && list.push(message.text()));
  await page.goto("");
  await needs3D(page);
  await page.waitForFunction(
    () => document.querySelector<OpeningElement>("#shot")!.opening !== undefined,
  );
}
/** Stops the shot at a time, in seconds. */
const seek = (page: Page, time: number) =>
  page.evaluate((to) => {
    document.querySelector<OpeningElement>("#shot")!.opening!.seek(to);
  }, time);
const timeNow = (page: Page) =>
  page.evaluate(() => document.querySelector<OpeningElement>("#shot")!.opening!.time);

test.afterEach(({ page }) => {
  expect(problems.get(page) ?? []).toEqual([]);
});

// --- A second reading of the recording. It uses neither the engine's replay nor any code of the page.

interface Metal {
  net: number;
  /** 0 for li1, 1 for met1 and so on. For a via, the lower of its two layers. */
  layer: number;
  isVia: boolean;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
let chip: ChipResult | undefined;
function recording(): ChipResult {
  if (chip !== undefined) return chip;
  const design = readDesign(mult8, readFactory(sky130));
  const { seed, inputs } = shown.opening;
  const signals = inputs.map((numbers) => inputBits(design, numbers));
  chip = buildChip({ design: mult8, factory: sky130, seed, record: true, signals });
  return chip;
}
/** All metal, all places that several nets share, and all values, after some steps. */
function readTo(steps: number) {
  const { kinds, starts, values } = recording().log!;
  let metal: Metal[] = [];
  const signals = new Map<number, number>();
  const gates: { site: number; row: number }[] = [];
  for (let i = 0; i < steps; i++) {
    const v = [...values.slice(starts[i], starts[i + 1])];
    if (kinds[i] === 1 || kinds[i] === 3) gates[v[0]] = { site: v[1], row: v[2] };
    if (kinds[i] === 4) [gates[v[0]], gates[v[1]]] = [gates[v[1]], gates[v[0]]];
    if (kinds[i] === 6) metal = metal.filter(({ net }) => net !== v[0]);
    if (kinds[i] === 7 || kinds[i] === 8) {
      const [net, , layer, x1, y1] = v;
      const [x2, y2] = kinds[i] === 7 ? [v[5], v[6]] : [x1, y1];
      metal.push({ net, layer, isVia: kinds[i] === 8, x1, y1, x2, y2 });
    }
    if (kinds[i] === 11) signals.set(v[0], v[1]);
  }
  const users = new Map<string, Set<number>>();
  const use = (net: number, layer: number, x: number, y: number) => {
    if (layer === 0) return;
    const key = `${layer} ${x} ${y}`;
    users.set(key, (users.get(key) ?? new Set<number>()).add(net));
  };
  for (const { net, layer, isVia, x1, y1, x2, y2 } of metal) {
    if (isVia) {
      use(net, layer, x1, y1);
      use(net, layer + 1, x1, y1);
    }
    for (let x = Math.min(x1, x2); !isVia && x <= Math.max(x1, x2); x += 460) {
      for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y += 340) use(net, layer, x, y);
    }
  }
  const conflicts = [...users].filter(([, nets]) => nets.size > 1).map(([key]) => key);
  return { metal, conflicts, signals, gates };
}

/** The last step of a stage, read from the raw numbers of the recording. */
function recordedEnd(stage: "place" | "route"): number {
  const { kinds, starts, values } = recording().log!;
  const next = { place: 3, route: 4 }[stage];
  return [...kinds.keys()].find((i) => kinds[i] === 0 && values[starts[i]] === next)!;
}
const smooth = (share: number) => {
  const s = Math.min(1, Math.max(0, share));
  return s * s * (3 - 2 * s);
};

/** Draws the scene at a time, and gives back the color of some points, the camera and the heights. */
async function look(page: Page, time: number, points: (view: Seen) => [number, number][]) {
  const seen = await page.evaluate((to) => {
    const { opening } = document.querySelector<OpeningElement>("#shot")!;
    opening!.seek(to);
    const { scene, model } = opening!;
    return {
      view: scene.viewAt(to),
      heights: [0, ...scene.heightsAt(to)],
      aspect: scene.aspect,
      step: model.stepAt(to),
    };
  }, time);
  const wanted = points(seen);
  const colors = await page.evaluate(
    ([to, places]) => {
      const root = document.querySelector<OpeningElement>("#shot")!;
      root.opening!.seek(to);
      // Read in the same moment, because the drawing is gone once the browser has shown it.
      const source = root.querySelector("canvas")!;
      const copy = document.createElement("canvas");
      [copy.width, copy.height] = [source.width, source.height];
      const context = copy.getContext("2d", { willReadFrequently: true })!;
      context.drawImage(source, 0, 0);
      const { data } = context.getImageData(0, 0, copy.width, copy.height);
      return places.map(([x, y]) => {
        const column = Math.round(((x + 1) / 2) * copy.width - 0.5);
        const row = Math.round(((1 - y) / 2) * copy.height - 0.5);
        const at = 4 * (row * copy.width + column);
        return [data[at], data[at + 1], data[at + 2]];
      });
    },
    [time, wanted] as const,
  );
  return { ...seen, points: wanted, colors };
}
interface Seen {
  view: CameraView;
  heights: number[];
  aspect: number;
  step: number;
}

/** Which layer a color belongs to, in any brightness, or 0. */
function layerOf(color: readonly number[]): number {
  const tint = (parts: readonly number[]) => {
    const [low, high] = [Math.min(...parts), Math.max(...parts)];
    return high === 0 ? [0, 0, 0] : parts.map((part) => (part - low) / high);
  };
  const [low, high] = [Math.min(...color), Math.max(...color)];
  if (high < 40 || (high - low) / high < 0.45) return 0; // threads, gates, vias and the floor
  const own = tint(color);
  const far = Object.values(COLORS)
    .slice(0, 3)
    .map((other) => {
      const parts = tint([1, 3, 5].map((at) => parseInt(other.slice(at, at + 2), 16)));
      return Math.hypot(...parts.map((part, k) => part - own[k]));
    });
  return far.indexOf(Math.min(...far)) + 1;
}

const HEIGHT = 65_280;
/** Turns a place on the chip into a place in the picture, from -1 to 1 both ways. */
const placeIn = ({ view, aspect }: Seen, x: number, y: number, height: number) =>
  project(view, aspect, [x / 1000, height, (HEIGHT - y) / 1000]);

test.describe("the drawing", () => {
  test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

  // While wires are drawn, in a later round, and at the end.
  for (const time of [5.6, 7.4, END]) {
    test(`after ${time} seconds, it shows the metal of the recording in its color`, async ({
      page,
    }) => {
      test.slow();
      await open(page);
      let checked: { layer: number; name: string }[] = [];
      const result = await look(page, time, (seen) => {
        const { metal, conflicts } = readTo(seen.step);
        // A piece needs a moment to grow, so the newest ones do not count.
        const older = new Set(readTo(seen.step - 420).metal.map((piece) => JSON.stringify(piece)));
        const wires = metal.filter(({ isVia }) => !isVia);
        const lines = wires.map((wire) => {
          const height = seen.heights[wire.layer] + 0.07;
          const ends = [
            placeIn(seen, wire.x1, wire.y1, height),
            placeIn(seen, wire.x2, wire.y2, height),
          ];
          return { wire, ends };
        });
        const posts = metal
          .filter(({ isVia }) => isVia)
          .map(({ layer, x1, y1 }) => [
            placeIn(seen, x1, y1, layer === 0 ? 0 : seen.heights[layer]),
            placeIn(seen, x1, y1, seen.heights[layer + 1]),
          ]);
        const sparks = conflicts.map((key) => {
          const [layer, x, y] = key.split(" ").map(Number);
          return placeIn(seen, x, y, seen.heights[layer] + 0.3);
        });
        /** The distance from a point to a line in the picture, in heights of the picture. */
        const near = ([px, py]: readonly number[], [a, b]: (readonly number[])[]) => {
          const [ax, ay, bx, by] = [a[0] * seen.aspect, a[1], b[0] * seen.aspect, b[1]];
          const [dx, dy] = [bx - ax, by - ay];
          const long = dx * dx + dy * dy;
          const at = long === 0 ? 0 : ((px * seen.aspect - ax) * dx + (py - ay) * dy) / long;
          const share = Math.min(1, Math.max(0, at));
          return Math.hypot(px * seen.aspect - ax - share * dx, py - ay - share * dy);
        };
        checked = [];
        const wanted: [number, number][] = [];
        for (const { wire, ends } of lines) {
          if (!older.has(JSON.stringify(wire))) continue;
          const [x, y, depth] = placeIn(
            seen,
            (wire.x1 + wire.x2) / 2,
            (wire.y1 + wire.y2) / 2,
            seen.heights[wire.layer] + 0.07,
          );
          if (Math.abs(x) > 0.97 || Math.abs(y) > 0.97 || depth < 1) continue;
          // Only where nothing higher lies in front of it. How wide a wire looks depends on its distance.
          const wide = 0.35 / (depth * Math.tan((seen.view.angle * Math.PI) / 360));
          const isCovered =
            lines.some(
              (other) => other.wire.layer > wire.layer && near([x, y], other.ends) < wide,
            ) ||
            posts.some((post) => near([x, y], post) < wide) ||
            sparks.some((spark) => near([x, y], [spark, spark]) < 4 * wide);
          if (isCovered || ends.some((end) => end[2] < 1)) continue;
          checked.push({ layer: wire.layer, name: JSON.stringify(wire) });
          wanted.push([x, y]);
        }
        return wanted;
      });
      expect(checked.length).toBeGreaterThan(30);
      const wrong = checked.filter(({ layer }, i) => {
        // The color of met4 is nearly white, so its brightness has to do.
        const color = result.colors[i];
        return layer === 4 ? Math.max(...color) < 150 : layerOf(color) !== layer;
      });
      // Loose threads run in front of a few wires while others are still missing.
      expect(wrong.length / checked.length, wrong.map(({ name }) => name).join()).toBeLessThan(
        time < 7 ? 0.12 : 0.02,
      );
    });
  }

  /** How bright a color is, from 0 to 255. */
  const bright = (color: readonly number[]) => (color[0] + color[1] + color[2]) / 3;
  /** The points around a place in the picture, a few pixels apart, so that a thin line cannot be missed. */
  const around = ([x, y]: readonly number[], reach: number): [number, number][] =>
    [-reach, 0, reach].flatMap((dx) =>
      [-reach, 0, reach].map((dy): [number, number] => [x + dx, y + dy]),
    );
  const isInside = ([x, y, depth]: readonly number[]) =>
    Math.abs(x) < 0.93 && Math.abs(y) < 0.93 && depth > 1;

  test("before the first wire, it shows every gate at its place, and free sites are empty", async ({
    page,
  }) => {
    await open(page);
    // The exact moment at which placing ends. The gates stand still, and no wire covers them.
    const { layout } = recording();
    const kinds: (boolean | undefined)[] = [];
    const { step, colors } = await look(page, 4.5, (seen) => {
      const { gates } = readTo(seen.step);
      const covered = new Set<string>();
      const spots: { x: number; y: number; isGate: boolean }[] = [];
      gates.forEach(({ site, row }, id) => {
        const { cell } = layout.design.gates[id];
        const wide = cell === "xor2_1" ? 7 : 5;
        for (let k = 0; k < wide; k++) covered.add(`${row} ${site + k}`);
        spots.push({ x: (site + wide / 2) * 460, y: (row + 0.5) * 2720, isGate: true });
      });
      const { rows, sitesPerRow } = layout.floorplan;
      for (let row = 0; row < rows.length; row++) {
        for (let site = 1; site < sitesPerRow - 1; site++) {
          const isFree = [-1, 0, 1].every((k) => !covered.has(`${row} ${site + k}`));
          if (isFree) spots.push({ x: (site + 0.5) * 460, y: (row + 0.5) * 2720, isGate: false });
        }
      }
      // Nine points for each spot: threads cross some of them, but never all.
      return spots.flatMap(({ x, y, isGate }) => {
        const height = isGate ? 1.1 : 0;
        const middle = placeIn(seen, x, y, height);
        // Farther away, everything fades into the background.
        if (!isInside(middle) || middle[2] > 48) return [];
        kinds.push(isGate);
        return [-300, 0, 300].flatMap((dx) =>
          [-500, 0, 500].map((dy): [number, number] => {
            const [px, py] = placeIn(seen, x + (isGate ? dx : dx / 4), y + dy, height);
            return [px, py];
          }),
        );
      });
    });
    expect(step).toBe(recordedEnd("place"));
    const middles = kinds.map((_, i) => {
      const own = colors.slice(9 * i, 9 * i + 9).map(bright);
      return own.sort((a, b) => a - b)[3]; // not the brightest ones, which may be threads
    });
    const of = (isGate: boolean) => middles.filter((_, i) => kinds[i] === isGate);
    expect(of(true).length).toBeGreaterThan(50);
    expect(of(false).length).toBeGreaterThan(50);
    // The top of a gate is clearly lighter than the floor. A few free sites hide behind a gate.
    expect(of(true).filter((light) => light > 31).length / of(true).length).toBeGreaterThan(0.97);
    expect(of(false).filter((light) => light < 31).length / of(false).length).toBeGreaterThan(0.75);
  });

  test("before the first wire, a loose thread joins the pins of every connection", async ({
    page,
  }) => {
    await open(page);
    const { layout } = recording();
    const { design, floorplan } = layout;
    let count = 0;
    const { colors } = await look(page, 4.5, (seen) => {
      const { gates } = readTo(seen.step);
      const moment = {
        site: Int32Array.from(gates, ({ site }) => site),
        row: Int32Array.from(gates, ({ row }) => row),
      };
      const tops = design.nets.flatMap(({ driver, sinks }) =>
        sinks.flatMap((sink) => {
          const [a, b] = [driver, sink].map((end) => endPlace(layout, moment, end)!);
          // The highest point of the arc, as the shader has it.
          const long = Math.hypot(a.x - b.x, a.y - b.y) / 1000;
          const height = 1.1 + Math.min(7, 0.5 + 0.13 * long);
          const top = placeIn(seen, (a.x + b.x) / 2, (a.y + b.y) / 2, height);
          return isInside(top) ? [top] : [];
        }),
      );
      count = tops.length;
      return tops.flatMap((top) => around(top, 0.0011));
    });
    expect(floorplan.rows).toHaveLength(24);
    expect(count).toBeGreaterThan(250);
    const lit = Array.from({ length: count }, (_, i) =>
      Math.max(...colors.slice(9 * i, 9 * i + 9).map(bright)),
    );
    expect(lit.filter((light) => light > 62).length / count).toBeGreaterThan(0.93);
  });

  test("at the end, it shows the vias, the ports and nothing loose", async ({ page }) => {
    await open(page);
    const { ports } = recording().layout.floorplan;
    let vias = 0;
    const { colors } = await look(page, END, (seen) => {
      const { metal } = readTo(seen.step);
      const wires = metal.filter(({ isVia }) => !isVia);
      /** Whether a wire above lies close to the line of sight. */
      const isCovered = (at: readonly number[], layer: number) =>
        wires.some((wire) => {
          if (wire.layer < layer) return false;
          const height = seen.heights[wire.layer] + 0.07;
          const [a, b] = [
            placeIn(seen, wire.x1, wire.y1, height),
            placeIn(seen, wire.x2, wire.y2, height),
          ];
          const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
          const long = dx * dx + dy * dy;
          const share = long === 0 ? 0 : ((at[0] - a[0]) * dx + (at[1] - a[1]) * dy) / long;
          const on = Math.min(1, Math.max(0, share));
          return Math.hypot(at[0] - a[0] - on * dx, at[1] - a[1] - on * dy) < 0.012;
        });
      // The middle of every via between met1 and met2 that nothing covers.
      const posts = metal
        .filter(({ isVia, layer }) => isVia && layer === 1)
        .map(({ x1, y1 }) => placeIn(seen, x1, y1, (seen.heights[1] + seen.heights[2]) / 2))
        .filter((at) => isInside(at) && !isCovered(at, 1));
      vias = posts.length;
      return [
        ...posts.flatMap((at) => around(at, 0.0011)),
        ...ports.flatMap(({ at }) => {
          const [x, y] = placeIn(seen, at.x, at.y, seen.heights[2] + 0.21);
          return around([x, y], 0.0011);
        }),
      ];
    });
    const light = Array.from({ length: vias + ports.length }, (_, i) =>
      Math.max(...colors.slice(9 * i, 9 * i + 9).map(bright)),
    );
    expect(vias).toBeGreaterThan(80);
    // Vias are gray threads. Without them, one would see the dark floor and the gates.
    const seen = light.slice(0, vias).filter((one) => one > 66).length;
    expect(seen / vias).toBeGreaterThan(0.9);
    // The ports are the lightest things in the picture.
    expect(light.slice(vias).filter((one) => one > 190)).toHaveLength(ports.length);
  });

  test("while nets share places, a white diamond marks every one of them", async ({ page }) => {
    await open(page);
    let layers: number[] = [];
    // Just before the end of the first round, when there are the most conflicts.
    const { colors } = await look(page, 6.5, (seen) => {
      // Those that are a moment old. New ones are still larger.
      const older = new Set(readTo(seen.step - 500).conflicts);
      const places = readTo(seen.step)
        .conflicts.filter((key) => older.has(key))
        .map((key) => key.split(" ").map(Number));
      const { view } = seen;
      const closeness = 1 - smooth((view.position[1] - 14) / 26);
      const size = 0.55 + closeness * (0.3 - 0.55);
      const edges = places.flatMap(([layer, x, y]) => {
        const height = seen.heights[layer] + 0.3;
        const corners = [
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1],
        ].map(([dx, dy]) => placeIn(seen, x + dx * 405 * size, y + dy * 405 * size, height));
        return corners.every(isInside) ? [{ layer, corners }] : [];
      });
      layers = edges.map(({ layer }) => layer);
      return edges.flatMap(({ corners }) => corners.flatMap(([x, y]) => around([x, y], 0.0008)));
    });
    const marked = layers.map((_, i) => {
      const edges = [0, 1, 2, 3].map((k) => {
        const own = colors.slice(36 * i + 9 * k, 36 * i + 9 * k + 9);
        return Math.max(...own.map((color) => Math.min(...color)));
      });
      return edges.filter((white) => white > 175).length >= 2;
    });
    // On each layer. Wires of a higher one may hide a part of a diamond.
    for (const layer of [1, 2]) {
      const own = marked.filter((_, i) => layers[i] === layer);
      expect(own.length, `met${layer}`).toBeGreaterThan(8);
      expect(own.filter(Boolean).length / own.length, `met${layer}`).toBeGreaterThan(0.6);
    }
  });

  // In a later round, when many wires have been ripped up, and at the end.
  for (const time of [6.1, 7.9, END]) {
    test(`after ${time} seconds, it shows no metal that the recording does not have`, async ({
      page,
    }) => {
      test.slow();
      await open(page);
      const { width, height, map, ...seen } = await page.evaluate((to) => {
        const root = document.querySelector<OpeningElement>("#shot")!;
        const { scene, model } = root.opening!;
        root.opening!.seek(to);
        const source = root.querySelector("canvas")!;
        const copy = document.createElement("canvas");
        [copy.width, copy.height] = [source.width, source.height];
        const context = copy.getContext("2d", { willReadFrequently: true })!;
        context.drawImage(source, 0, 0);
        const { data } = context.getImageData(0, 0, copy.width, copy.height);
        // Only pixels with a strong color matter. The others stay dots, which keeps the text short to read.
        let colors = "";
        for (let i = 0; i < data.length; i += 4) {
          const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
          const [low, high] = [Math.min(r, g, b), Math.max(r, g, b)];
          const isStrong = high > 60 && (high - low) / high > 0.6;
          colors += !isStrong ? "." : b === high ? "1" : (g - low) / (high - low) > 0.4 ? "3" : "2";
        }
        return {
          width: copy.width,
          height: copy.height,
          map: colors,
          view: scene.viewAt(to),
          heights: [0, ...scene.heightsAt(to)],
          aspect: scene.aspect,
          step: model.stepAt(to),
        };
      }, time);

      // Where metal may be, on a fine grid for each layer. Wires that were just ripped up fade for a moment.
      const CELL = 100;
      const [columns, rows] = [Math.ceil(63_020 / CELL) + 20, Math.ceil(HEIGHT / CELL) + 20];
      const allowed = Array.from({ length: 5 }, () => new Uint8Array(columns * rows));
      const recent = [seen.step, seen.step - 100, seen.step - 200].flatMap((s) => readTo(s).metal);
      for (const { layer, isVia, x1, y1, x2, y2 } of recent) {
        if (isVia) continue;
        const reach = 520;
        for (let x = Math.min(x1, x2) - reach; x <= Math.max(x1, x2) + reach; x += CELL) {
          for (let y = Math.min(y1, y2) - reach; y <= Math.max(y1, y2) + reach; y += CELL) {
            const [column, row] = [Math.floor(x / CELL) + 10, Math.floor(y / CELL) + 10];
            if (column >= 0 && column < columns && row >= 0 && row < rows) {
              allowed[layer][row * columns + column] = 1;
            }
          }
        }
      }
      /** Follows the line of sight of a pixel down to a layer. This is `project` the other way round. */
      const { position, target, angle } = seen.view;
      const way = target.map((part, k) => part - position[k]);
      const long = Math.hypot(...way);
      const forward = way.map((part) => part / long);
      const flat = Math.hypot(forward[0], forward[2]);
      const right = [-forward[2] / flat, 0, forward[0] / flat];
      const up = [
        -right[2] * forward[1],
        right[2] * forward[0] - right[0] * forward[2],
        right[0] * forward[1],
      ];
      const half = Math.tan((angle * Math.PI) / 360);
      let [strong, extra] = [0, 0];
      for (let i = 0; i < map.length; i++) {
        const layer = Number(map[i]);
        if (!(layer >= 1)) continue;
        strong++;
        const across = (((i % width) + 0.5) / width) * 2 - 1;
        const above = 1 - ((Math.floor(i / width) + 0.5) / height) * 2;
        const ray = forward.map(
          (part, k) => part + right[k] * across * half * seen.aspect + up[k] * above * half,
        );
        const far = (seen.heights[layer] - position[1]) / ray[1];
        const [x, z] = [position[0] + far * ray[0], position[2] + far * ray[2]];
        const column = Math.floor((x * 1000) / CELL) + 10;
        const row = Math.floor((HEIGHT - z * 1000) / CELL) + 10;
        const isInside = column >= 0 && column < columns && row >= 0 && row < rows;
        if (!isInside || allowed[layer][row * columns + column] === 0) extra++;
      }
      expect(strong).toBeGreaterThan(20_000);
      expect(extra / strong, `${extra} of ${strong} pixels`).toBeLessThan(0.002);
    });
  }

  test("at the end, the upper side of a wire has exactly the color of the style sheet", async ({
    page,
  }) => {
    await open(page);
    const wires = readTo(recording().log!.eventCount).metal.filter(({ isVia }) => !isVia);
    // Many points along the long wires. The twist darkens some of them, but the brightest must fit.
    const long = wires.filter(({ x1, y1, x2, y2 }) => Math.abs(x2 - x1 + y2 - y1) > 6000);
    const places = long.flatMap((wire) =>
      Array.from({ length: 60 }, (_, k) => ({ wire, share: (k + 0.5) / 60 })),
    );
    const { colors } = await look(page, END, (seen) =>
      places.map(({ wire: { x1, y1, x2, y2, layer }, share }) => {
        const [x, y] = placeIn(
          seen,
          x1 + share * (x2 - x1),
          y1 + share * (y2 - y1),
          seen.heights[layer] + 0.07,
        );
        return [x, y];
      }),
    );
    for (const [l, color] of Object.values(COLORS).entries()) {
      const exact = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
      const own = colors.filter((_, i) => places[i].wire.layer === l + 1);
      const fits = own.filter((one) => one.every((part, k) => Math.abs(part - exact[k]) <= 12));
      expect(fits.length, `met${l + 1}`).toBeGreaterThan(own.length * 0.05);
      // Nothing is paler than its layer: no wire gets a color that is mixed with white.
      if (l < 2) {
        const pale = own.filter((one) => Math.min(...one) > Math.min(...exact) + 40);
        expect(pale.length / own.length, `met${l + 1}`).toBeLessThan(0.12);
      }
    }
  });

  test("wires that carry a 0 are dark, and those that carry a 1 are bright", async ({ page }) => {
    await open(page);
    const last = recording().log!.eventCount;
    const { metal, signals } = readTo(last);
    const top = metal.filter(({ isVia, layer, y1, y2 }) => {
      return !isVia && layer === 2 && Math.abs(y2 - y1) > 4000;
    });
    // After the last change, and before the lights go out.
    const { colors, step } = await look(page, 12.4, (seen) =>
      top.map(({ x1, y1, y2 }) => {
        const [x, y] = placeIn(seen, x1, (y1 + y2) / 2, seen.heights[2] + 0.07);
        return [x, y];
      }),
    );
    expect(step).toBe(last);
    const bright = (value: number) => {
      const own = colors.filter(
        (color, i) => signals.get(top[i].net) === value && layerOf(color) === 2,
      );
      return own.map((color) => Math.max(...color)).sort((a, b) => a - b);
    };
    const [dark, light] = [bright(0), bright(1)];
    expect(dark.length).toBeGreaterThan(8);
    expect(light.length).toBeGreaterThan(8);
    expect(dark[Math.floor(dark.length / 2)]).toBeLessThan(110);
    expect(light[Math.floor(light.length / 2)]).toBeGreaterThan(180);
  });

  // --- The glow

  /**
   * Draws a time without and with the glow, and compares the two pictures. Gives back the light at some points,
   * which is the difference in red, green and blue, and what the light looks like in the whole picture.
   */
  async function lightAt(
    page: Page,
    time: number,
    points: (view: Seen) => [number, number][] = () => [],
  ) {
    const seen = await page.evaluate((to) => {
      const { scene, model } = document.querySelector<OpeningElement>("#shot")!.opening!;
      return {
        view: scene.viewAt(to),
        heights: [0, ...scene.heightsAt(to)],
        aspect: scene.aspect,
        step: model.stepAt(to),
      };
    }, time);
    return page.evaluate(
      ([to, places, layers]) => {
        const root = document.querySelector<OpeningElement>("#shot")!;
        const { scene } = root.opening!;
        const source = root.querySelector("canvas")!;
        const copy = document.createElement("canvas");
        const context = copy.getContext("2d", { willReadFrequently: true })!;
        const shoot = (glow: boolean) => {
          root.opening!.seek(to);
          scene.glow = glow;
          scene.draw(to);
          [copy.width, copy.height] = [source.width, source.height];
          context.drawImage(source, 0, 0);
          return context.getImageData(0, 0, copy.width, copy.height).data;
        };
        const [without, lit] = [shoot(false), shoot(true)];
        const { width, height } = copy;
        const parts = (hex: string) =>
          [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
        const tints = layers.map(parts).map((own) => own.map((part) => part / Math.max(...own)));
        const all = { strongest: 0, darker: 0, seen: 0, clear: 0, ownColor: 0, atEdge: 0, sum: 0 };
        for (let i = 0; i < lit.length; i += 4) {
          const light = [0, 1, 2].map((k) => lit[i + k] - without[i + k]);
          const most = Math.max(...light);
          all.sum += most;
          all.strongest = Math.max(all.strongest, most);
          if (Math.min(...light) < -1) all.darker++;
          if (most >= 4) all.seen++;
          if (most >= 14) {
            all.clear++;
            const fits = (tint: number[]) =>
              tint.every((part, k) => Math.abs(light[k] / most - part) < 0.16);
            if (tints.some(fits)) all.ownColor++;
          }
          const [column, row] = [(i / 4) % width, Math.floor(i / 4 / width)];
          const isEdge = column === 0 || row === 0 || column === width - 1 || row === height - 1;
          if (isEdge) all.atEdge = Math.max(all.atEdge, most);
        }
        const lights = places.map(([x, y]) => {
          const column = Math.round(((x + 1) / 2) * width - 0.5);
          const row = Math.round(((1 - y) / 2) * height - 0.5);
          const at = 4 * (row * width + column);
          return [0, 1, 2].map((k) => lit[at + k] - without[at + k]);
        });
        return { ...all, pixels: width * height, lights };
      },
      [time, points(seen), Object.values(COLORS)] as const,
    );
  }

  for (const time of [5.6, 7.4, END]) {
    test(`after ${time} seconds, the glow changes the color of no wire`, async ({ page }) => {
      await open(page);
      const { lights } = await lightAt(page, time, (seen) => {
        // A piece needs a moment to grow. So the newest ones do not count, and no net that was just ripped up.
        const older = new Set(readTo(seen.step - 420).metal.map((piece) => JSON.stringify(piece)));
        const { kinds, starts, values } = recording().log!;
        const isNew = new Set<number>();
        for (let i = seen.step - 420; i < seen.step; i++) {
          if (kinds[i] === 6) isNew.add(values[starts[i]]);
        }
        return readTo(seen.step)
          .metal.filter(({ isVia, net }) => !isVia && !isNew.has(net))
          .filter((piece) => older.has(JSON.stringify(piece)))
          .flatMap(({ x1, y1, x2, y2, layer }) =>
            [0, 0.2, 0.4, 0.6, 0.8, 1]
              .map((share) =>
                placeIn(
                  seen,
                  x1 + share * (x2 - x1),
                  y1 + share * (y2 - y1),
                  seen.heights[layer] + 0.07,
                ),
              )
              .filter(([x, y, depth]) => Math.abs(x) < 0.99 && Math.abs(y) < 0.99 && depth > 1)
              .map(([x, y]): [number, number] => [x, y]),
          );
      });
      expect(lights.length).toBeGreaterThan(1500);
      // Not a single point on a wire is paler, darker or of another color than without the glow.
      expect(lights.filter((light) => light.some((part) => part !== 0))).toEqual([]);
    });
  }

  for (const time of [5.6, 7.4, END]) {
    test(`after ${time} seconds, the glow is weak and has the colors of the layers`, async ({
      page,
    }) => {
      await open(page);
      const light = await lightAt(page, time);
      // One can see it, but it stays far below the wires, which reach 244 and more.
      expect(light.seen / light.pixels).toBeGreaterThan(0.05);
      expect(light.strongest).toBeGreaterThan(14);
      expect(light.strongest).toBeLessThan(60);
      expect(light.darker).toBe(0);
      // Red and blue light never mix to pink.
      expect(light.clear).toBeGreaterThan(2000);
      expect(light.ownColor / light.clear).toBeGreaterThan(0.97);
    });
  }

  test("beside a wire that stands alone, the light has the color of this wire", async ({
    page,
  }) => {
    await open(page);
    const wires = readTo(recording().log!.eventCount).metal.filter(({ isVia }) => !isVia);
    let layers: number[] = [];
    const { lights } = await lightAt(page, END, (seen) => {
      const lines = wires.map(({ x1, y1, x2, y2, layer }) => {
        const height = seen.heights[layer] + 0.07;
        const [a, b] = [placeIn(seen, x1, y1, height), placeIn(seen, x2, y2, height)];
        return { layer, a: [a[0] * seen.aspect, a[1]], b: [b[0] * seen.aspect, b[1]] };
      });
      type Line = (typeof lines)[number];
      /** The distance from a point to a wire. All distances here are in half heights of the picture. */
      const far = ([x, y]: readonly number[], { a, b }: Line) => {
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        const share = ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy);
        const on = Math.min(1, Math.max(0, share));
        return Math.hypot(x - a[0] - on * dx, y - a[1] - on * dy);
      };
      // Points close to both sides of each wire, and far away from every wire of another layer.
      const spots = lines.flatMap(({ layer, a, b }) => {
        const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (long < 0.05) return [];
        const across = [-(b[1] - a[1]) / long, (b[0] - a[0]) / long];
        return [0.1, 0.3, 0.5, 0.7, 0.9].flatMap((share) =>
          [-0.02, 0.02].map((side) => {
            const at = [0, 1].map((k) => a[k] + share * (b[k] - a[k]) + side * across[k]);
            return { layer, at };
          }),
        );
      });
      const alone = spots.filter(({ layer, at }) =>
        lines.every((line) => far(at, line) > (line.layer === layer ? 0.015 : 0.08)),
      );
      layers = alone.map(({ layer }) => layer);
      return alone.map(({ at: [x, y] }): [number, number] => [x / seen.aspect, y]);
    });
    for (const [l, color] of Object.values(COLORS).entries()) {
      const own = lights.filter((_, i) => layers[i] === l + 1);
      expect(own.length, `met${l + 1}`).toBeGreaterThan(1);
      const exact = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
      for (const light of own) {
        const most = Math.max(...light);
        expect(most, `met${l + 1}`).toBeGreaterThanOrEqual(4);
        for (const [k, part] of light.entries()) {
          expect(Math.abs(part / most - exact[k] / Math.max(...exact)), `met${l + 1}`).toBeLessThan(
            0.2,
          );
        }
      }
    }
  });

  test("only wires glow, and at the end no light reaches the edge of the picture", async ({
    page,
  }) => {
    await open(page);
    expect((await lightAt(page, 4.5)).strongest).toBe(0); // placing has just ended
    const end = await lightAt(page, END);
    expect(end.atEdge).toBeLessThanOrEqual(1);
    // While some nets carry a 0 and are dark, there is less light.
    expect((await lightAt(page, 12.4)).sum).toBeLessThan(end.sum * 0.95);
  });
});

// --- Playing it

test("it plays by itself, says what happens, and can be skipped and replayed", async ({ page }) => {
  await open(page);
  await expect(stateOf(page)).toHaveAttribute("data-state", "playing");
  await expect(picture(page)).toBeVisible();
  await expect(page.locator("#shot .still")).toBeHidden();
  await expect(page.locator("#about-shot")).toContainText(
    `Replay of a real build: an 8 × 8 multiplier with 320 gates and 3.9 mm of wire, seed ${shown.opening.seed}.`,
  );
  const first = await timeNow(page);
  await expect.poll(() => timeNow(page)).toBeGreaterThan(first + 0.3);
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(stateOf(page)).toHaveAttribute("data-state", "done");
  await expect(page.locator("#now")).toHaveText("Finished. A simulation gives 255 × 255 = 65,025.");
  const end = await timeNow(page);
  await page.waitForTimeout(200);
  expect(await timeNow(page)).toBe(end); // nothing moves any more

  await page.getByRole("button", { name: "Replay" }).click();
  await expect(stateOf(page)).toHaveAttribute("data-state", "playing");
  expect(await timeNow(page)).toBeLessThan(end / 2);
  // It also ends by itself.
  await expect(page.getByRole("button", { name: "Replay" })).toBeVisible({ timeout: 25_000 });
});

/** Lets only every second, third or fourth picture through. On the clock of the tests, one comes every 16 ms. */
async function showOnlyEvery(page: Page, nth: number): Promise<void> {
  await page.clock.install();
  await page.addInitScript((nth) => {
    const next = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (draw) => {
      let left = nth;
      const wait = (time: number) => (--left === 0 ? draw(time) : next(wait));
      return next(wait);
    };
  }, nth);
}
/** How sharp the shot is, and whether it glows. */
const sharpness = (page: Page) =>
  page.evaluate(() => {
    const { density, scene } = document.querySelector<OpeningElement>("#shot")!.opening!;
    return `${density / devicePixelRatio} ${scene.glow ? "with" : "without"} glow`;
  });

test("a slow computer gets fewer pixels, then no glow either, and at the end everything", async ({
  page,
}) => {
  await showOnlyEvery(page, 4);
  await open(page);
  const seen = [await sharpness(page)];
  for (let i = 0; i < 20 && !seen.at(-1)!.includes("without"); i++) {
    await page.clock.runFor(500);
    const now = await sharpness(page);
    if (now !== seen.at(-1)) seen.push(now);
  }
  expect(seen).toEqual(["1 with glow", "0.75 with glow", "0.5625 without glow"]);
  await expect(stateOf(page)).toHaveAttribute("data-state", "playing");
  await page.getByRole("button", { name: "Skip" }).click();
  expect(await sharpness(page)).toBe("1 with glow");
});

test("a phone in low-power mode, which shows half as many pictures, keeps the shot sharp", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await showOnlyEvery(page, 2);
  await open(page);
  const seen = new Set([await sharpness(page)]);
  // It judges its pace about once per second, so it has several chances to be wrong.
  while ((await timeNow(page)) < 5) {
    await page.clock.runFor(500);
    seen.add(await sharpness(page));
  }
  expect([...seen]).toEqual(["1 with glow"]);
});

test("the title, the text and the button are there before anything in 3D", async ({ page }) => {
  await needs3D(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/show.*\.js|opening\.json/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("");
  await expect(page.locator("h1")).toBeVisible();
  await expect(page.locator(".lead")).toBeVisible();
  await expect(page.getByRole("link", { name: "Build a chip" })).toBeVisible();
  // If it takes long, the still picture fills the gap.
  await expect(page.locator("#shot .still")).toBeVisible();
  release();
  await expect(stateOf(page)).toHaveAttribute("data-state", "playing");
  await expect(page.locator("#shot .still")).toBeHidden();
});

test("the finished chip can be turned with the mouse and with the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  await page.getByRole("button", { name: "Skip" }).click();
  const chipPicture = page.getByRole("slider", { name: "Turn the chip" });
  const turned = async () => Number(await chipPicture.getAttribute("aria-valuenow"));
  const pixels = () => chipPicture.screenshot();
  const [start, before] = [await turned(), await pixels()];
  await chipPicture.press("ArrowRight");
  expect(await turned()).toBe(start + 8);
  await chipPicture.press("ArrowLeft");
  expect(await turned()).toBe(start);
  for (let i = 0; i < 6; i++) await chipPicture.press("ArrowUp");
  expect((await pixels()).equals(before)).toBe(false);

  const { x, y, width, height } = (await chipPicture.boundingBox())!;
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width / 4, y + height / 2, { steps: 4 });
  await page.mouse.up();
  expect(await turned()).toBeGreaterThan(start + 40);
  // A new replay starts from the usual side again.
  await page.getByRole("button", { name: "Replay" }).click();
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(stateOf(page)).toHaveAttribute("data-state", "done");
});

test("the words and the chip never overlap, on any screen", async ({ page }) => {
  await open(page);
  for (const [width, height] of [
    [1920, 1080],
    [1440, 900],
    [1100, 700],
    [901, 640],
    [900, 1200],
    [768, 1024],
    [390, 664],
    [340, 600],
  ]) {
    await page.setViewportSize({ width, height });
    for (const time of [2, 6, END]) {
      await seek(page, time);
      const chipBox = (await picture(page).boundingBox())!;
      for (const words of [
        "h1",
        ".lead",
        ".button",
        "#about-shot",
        "#now",
        "#skip",
        "header nav",
      ]) {
        const box = (await page.locator(words).first().boundingBox())!;
        const isApart =
          box.x + box.width <= chipBox.x + 1 ||
          chipBox.x + chipBox.width <= box.x + 1 ||
          box.y + box.height <= chipBox.y + 1 ||
          chipBox.y + chipBox.height <= box.y + 1;
        expect(isApart, `${words} at ${width} x ${height}, ${time} s`).toBe(true);
      }
    }
  }
});

test.describe("with reduced motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });
  test("it shows the finished chip, and plays only by choice", async ({ page }) => {
    await open(page);
    await expect(stateOf(page)).toHaveAttribute("data-state", "done");
    await expect(page.locator("#now")).toContainText("Finished.");
    await page.waitForTimeout(300);
    await expect(stateOf(page)).toHaveAttribute("data-state", "done");
    await page.getByRole("button", { name: "Replay" }).click();
    await expect(stateOf(page)).toHaveAttribute("data-state", "playing");
  });
});

// --- Without 3D

test("without WebGL, the still picture shows at once and the studio works", async ({ page }) => {
  await page.addInitScript(NO_3D);
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.goto("");
  await expect(stateOf(page)).toHaveAttribute("data-state", "flat");
  await expect(page.locator("#shot .still")).toBeVisible();
  await expect(picture(page)).toBeHidden();
  await expect(page.getByText("A finished layout: an 8 × 8 multiplier")).toBeVisible();
  await expect(page.locator("#skip")).toBeHidden();
  // Nothing is loaded that could not be used.
  expect(requests.filter((url) => /show.*\.js|opening\.json/.test(url))).toEqual([]);
  await page.getByRole("link", { name: "Build a chip" }).click();
  await expect(page.locator("#verdict")).toHaveText("Same as the saved chip for seed 1.");
});

for (const [what, address] of [
  ["its data", "**/opening.json"],
  ["its script", "**/show*.js"],
]) {
  test(`if ${what} cannot be loaded, the still picture shows`, async ({ page }) => {
    await page.route(address, (route) => route.abort());
    await page.goto("");
    await expect(stateOf(page)).toHaveAttribute("data-state", "flat");
    await expect(page.locator("#shot .still")).toBeVisible();
  });
}

test("if the graphics card drops the picture, it comes back", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(stateOf(page)).toHaveAttribute("data-state", "done");
  /** How many pixels have a color, and the sum of all colors. An empty picture has none. */
  const colored = () =>
    page.evaluate(() => {
      const root = document.querySelector<OpeningElement>("#shot")!;
      root.opening!.seek(root.opening!.model.duration);
      const source = root.querySelector("canvas")!;
      const copy = document.createElement("canvas");
      [copy.width, copy.height] = [source.width, source.height];
      const context = copy.getContext("2d")!;
      context.drawImage(source, 0, 0);
      const { data } = context.getImageData(0, 0, copy.width, copy.height);
      let [count, sum] = [0, 0];
      for (let i = 0; i < data.length; i += 4) {
        if (Math.max(data[i], data[i + 2]) - Math.min(data[i], data[i + 2]) > 80) count++;
        sum += data[i] + data[i + 1] + data[i + 2];
      }
      return { count, sum };
    });
  const before = await colored();
  expect(before.count).toBeGreaterThan(1000);
  await page.evaluate(() => {
    const gl = document.querySelector<HTMLCanvasElement>("#shot canvas")!.getContext("webgl2")!;
    const tool = gl.getExtension("WEBGL_lose_context")!;
    (window as unknown as { tool: typeof tool }).tool = tool;
    tool.loseContext();
  });
  await expect(stateOf(page)).toHaveAttribute("data-state", "flat");
  await expect(page.locator("#shot .still")).toBeVisible();
  await page.evaluate(() => {
    (window as unknown as { tool: { restoreContext(): void } }).tool.restoreContext();
  });
  await expect(stateOf(page)).toHaveAttribute("data-state", "done");
  expect(await colored()).toEqual(before); // also the weak light around the wires
  problems.set(page, []); // a browser may write the loss into its console
});

test("the published script keeps the notice of Three.js, and its license can be read", async ({
  page,
}) => {
  await open(page);
  const scripts = (await scriptsOf(page)).join("\n");
  expect(scripts).toMatch(
    /Copyright 2010-\d+ Three\.js Authors\s*\*?\s*SPDX-License-Identifier: MIT/,
  );
  const link = page.locator("footer a", { hasText: "Three.js license" });
  const answer = await page.request.get((await link.getAttribute("href"))!);
  expect(await answer.text()).toContain("The MIT License");
});

test("if the graphics card drops the picture while it plays, no empty picture comes back", async ({
  page,
}) => {
  await page.clock.install();
  await open(page);
  await page.clock.runFor(500);
  await page.evaluate(() => {
    const gl = document.querySelector<HTMLCanvasElement>("#shot canvas")!.getContext("webgl2")!;
    const tool = gl.getExtension("WEBGL_lose_context")!;
    (window as unknown as { tool: typeof tool }).tool = tool;
    tool.loseContext();
  });
  await expect(stateOf(page)).toHaveAttribute("data-state", "flat");
  // Longer than the whole shot takes. The still picture has to stay.
  await page.clock.runFor(20_000);
  await expect(stateOf(page)).toHaveAttribute("data-state", "flat");
  // Nor may anything else bring the dead picture back.
  await page.evaluate(() => {
    // The page listens as well, and for longer. So once this one has heard the wish, the page has heard it too.
    const less = matchMedia("(prefers-reduced-motion: reduce)");
    const heard = new Promise<void>((resolve) => {
      less.addEventListener("change", () => resolve(), { once: true });
    });
    Object.assign(window, { heard });
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => (window as unknown as { heard: Promise<void> }).heard);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(stateOf(page)).toHaveAttribute("data-state", "flat");
  await expect(page.locator("#shot .still")).toBeVisible();
  await expect(picture(page)).toBeHidden();
  await page.evaluate(() => {
    (window as unknown as { tool: { restoreContext(): void } }).tool.restoreContext();
  });
  // Less motion was asked for in between, so it shows the finished chip now.
  await expect(stateOf(page)).toHaveAttribute("data-state", "done");
  await expect(picture(page)).toBeVisible();
  problems.set(page, []); // a browser may write the loss into its console
});

// --- Budgets, in bytes after compression

const KB = 1000;
const LIMITS = { page: 200 * KB, data: 300 * KB, scene: 200 * KB };

test("the page stays inside its size budgets", async ({ page }) => {
  const sizes = { page: 0, data: 0, scene: 0 };
  const answers: Promise<void>[] = [];
  page.on("response", (answer) => {
    const url = answer.url();
    const part = url.endsWith("opening.json")
      ? "data"
      : /show[^/]*\.js/.test(url)
        ? "scene"
        : "page";
    answers.push(
      answer.body().then((body) => {
        // Fonts are compressed already. Everything else arrives compressed on any usual server.
        sizes[part] += url.endsWith(".woff2") ? body.length : gzipSync(body).length;
      }),
    );
  });
  await open(page);
  await Promise.all(answers);
  for (const [part, limit] of Object.entries(LIMITS)) {
    const size = sizes[part as keyof typeof sizes];
    expect(size, `${part}: ${size} bytes`).toBeLessThan(limit);
    expect(size, part).toBeGreaterThan(10 * KB); // it was really counted
  }
});
