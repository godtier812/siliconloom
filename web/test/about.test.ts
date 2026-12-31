import { buildChip } from "@siliconloom/engine";
import { describe, expect, test } from "vitest";
import adder4 from "../../designs/adder4.json" with { type: "json" };
import sky130 from "../../pdk/sky130/sky130.json" with { type: "json" };
import { cameraAt, grownAt, showsGates } from "../src/about/weave.ts";
import { tiltedPicture } from "../src/about/still.ts";
import { FLOORS, viewOf } from "../src/about/tilt.ts";

const chip = buildChip({ design: adder4, factory: sky130, seed: 1 });
const { core } = chip.layout.floorplan;

describe("the threads are pulled in", () => {
  const times = Array.from({ length: 101 }, (_, i) => i / 100);

  test("at first there is none, and in the end all of them are whole", () => {
    for (const layer of [0, 1, 2, 3]) {
      for (const i of [0, 7, 19]) {
        expect(grownAt(0, layer, i, 20)).toBe(0);
        expect(grownAt(1, layer, i, 20)).toBe(1);
      }
    }
    expect([showsGates(0), showsGates(1)]).toEqual([0, 1]);
  });

  test("a thread only grows, one after the other, and the upper layer after the lower one", () => {
    for (const layer of [0, 1]) {
      for (const i of [0, 10, 19]) {
        const lengths = times.map((time) => grownAt(time, layer, i, 20));
        lengths.forEach((long, k) => {
          expect(long).toBeGreaterThanOrEqual(k === 0 ? 0 : lengths[k - 1]);
        });
      }
    }
    const begins = (layer: number, i: number) =>
      times.find((time) => grownAt(time, layer, i, 20) > 0)!;
    expect(begins(0, 19)).toBeGreaterThan(begins(0, 0));
    expect(begins(1, 0)).toBeGreaterThanOrEqual(begins(0, 19));
  });

  test("the camera starts close to the threads and ends with the whole chip in view", () => {
    for (const size of [
      { width: 760, height: 740 },
      { width: 390, height: 370 },
    ]) {
      const [near, far] = [cameraAt(0, core, size), cameraAt(1, core, size)];
      expect(near.scale).toBeGreaterThan(3 * far.scale);
      const { left, bottom, scale } = far;
      expect(left).toBeGreaterThan(5);
      expect(left + scale * core.x2).toBeLessThan(size.width - 5);
      expect(bottom).toBeLessThan(size.height - 5);
      expect(bottom - scale * core.y2).toBeGreaterThan(5);
    }
  });
});

test("the still picture of the tilted chip holds every wire and every via", () => {
  const svg = tiltedPicture(chip, "A chip from the side");
  const count = (name: string) =>
    (new RegExp(`<path class="${name}" d="([^"]*)"`).exec(svg)![1].match(/M/g) ?? []).length;
  const { routes } = chip.layout;
  for (const layer of ["met1", "met2"]) {
    const wires = routes.flatMap((route) => route.wires).filter((wire) => wire.layer === layer);
    expect(count(`${layer} side`)).toBe(wires.length);
  }
  const vias = routes.flatMap((route) => route.vias);
  const posts = [...svg.matchAll(/<path class="post" d="([^"]*)"/g)];
  expect(posts.flatMap(([, path]) => path.match(/M/g) ?? [])).toHaveLength(vias.length);
  expect(svg.match(/<path class="plate"/g)).toHaveLength(1);
});

describe("the tilted chip", () => {
  const size = { width: 760, height: 740 };
  const corners = [0, core.x2].flatMap((x) => [0, core.y2].map((y) => [x, y] as const));

  test("from above, it is the same flat picture, whatever the floor", () => {
    const { at } = viewOf(core, size, { lean: 0, turn: 0 });
    const flat = cameraAt(1, core, size);
    for (const [x, y] of corners) {
      for (const floor of FLOORS) {
        const [px, py] = at(x, y, floor);
        expect(px).toBeCloseTo(flat.left + flat.scale * x, 6);
        expect(py).toBeCloseTo(flat.bottom - flat.scale * y, 6);
      }
    }
  });

  test("tilted, a higher floor lies further up, straight above the lower one", () => {
    const { at } = viewOf(core, size, { lean: 1, turn: 0.6 });
    for (const [x, y] of corners) {
      const places = FLOORS.map((floor) => at(x, y, floor));
      for (const [i, [px, py]] of places.entries()) {
        expect(px).toBeCloseTo(places[0][0], 6);
        if (i > 0) expect(py).toBeLessThan(places[i - 1][1] - 20);
      }
    }
  });

  test("however far it is turned, nothing leaves the picture", () => {
    for (const area of [size, { width: 390, height: 370 }, { width: 900, height: 480 }]) {
      for (const lean of [0, 0.3, 0.7, 1]) {
        for (let degrees = -180; degrees <= 180; degrees += 15) {
          if (lean < 1 && Math.abs(degrees) > 0) continue; // it is only turned once it is tilted
          const { at } = viewOf(core, area, { lean, turn: (degrees * Math.PI) / 180 });
          for (const [x, y] of corners) {
            for (const floor of FLOORS.slice(0, 3)) {
              const [px, py] = at(x, y, floor);
              expect(px, `${degrees}°`).toBeGreaterThan(3);
              expect(px, `${degrees}°`).toBeLessThan(area.width - 3);
              expect(py, `${degrees}°`).toBeGreaterThan(3);
              expect(py, `${degrees}°`).toBeLessThan(area.height - 3);
            }
          }
        }
      }
    }
  });

  test("a full turn brings back the same picture", () => {
    const [one, other] = [0.4, 0.4 + 2 * Math.PI].map((turn) =>
      viewOf(core, size, { lean: 1, turn }).at(1000, 2000, FLOORS[1]),
    );
    expect(other[0]).toBeCloseTo(one[0], 6);
    expect(other[1]).toBeCloseTo(one[1], 6);
  });
});
