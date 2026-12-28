/** Connects the opening shot to the page: it plays, can be skipped and replayed, and the chip can be turned. */
import { color } from "../player/dom.ts";
import { styled } from "../player/styled.ts";
import type { OpeningData } from "./data.ts";
import { OpeningModel } from "./model.ts";
import { OpeningScene } from "./scene.ts";

/** After a longer break, such as a hidden tab, it goes on from here instead of skipping ahead. */
const LONGEST_FRAME = 0.1;
/** If pictures take longer than this on average, in milliseconds, they get fewer pixels. */
const SLOW = 21;
const FRAMES_TO_JUDGE = 40;
/** How far a drag over the whole width turns the chip, and how far it can be tilted. In degrees. */
const TURN_PER_WIDTH = 220;
const TILTS = [14, 85] as const;
const KEYS: Record<string, readonly [turn: number, tilt: number]> = {
  ArrowLeft: [-8, 0],
  ArrowRight: [8, 0],
  ArrowUp: [0, 5],
  ArrowDown: [0, -5],
};

/** What the tests and the script for the pictures can do with a running shot. */
export interface Opening {
  readonly model: OpeningModel;
  readonly scene: OpeningScene;
  readonly time: number;
  readonly density: number;
  /** Stops at a time, in seconds. */
  seek(time: number): void;
}
export type OpeningElement = HTMLElement & { opening?: Opening };

export async function startShow(
  root: OpeningElement,
  data: OpeningData,
  context: WebGL2RenderingContext,
): Promise<void> {
  await styled();
  const find = <T extends Element>(selector: string) => root.querySelector<T>(selector)!;
  const canvas = find<HTMLCanvasElement>("canvas");
  const stage = find<HTMLElement>(".stage");
  const button = find<HTMLButtonElement>("#skip");
  const now = find<HTMLElement>("#now");
  const lessMotion = matchMedia("(prefers-reduced-motion: reduce)");

  const model = new OpeningModel(data);
  const scene = new OpeningScene(context, model, {
    background: color("--background"),
    ground: color("--ground"),
    rail: color("--rail"),
    patch: color("--patch"),
    thread: color("--text"),
    layers: [1, 2, 3, 4].map((layer) => color(`--met${layer}`)),
  });

  let time = 0;
  let isPlaying = false;
  let isLost = false;
  let isSeen = true;
  /** How a visitor turned the chip. Nothing until then. */
  let look: { turn: number; tilt: number } | undefined;
  /** Fewer pixels than the screen has, if the pictures come too slowly. */
  let quality = 1;
  let frame = 0;
  let before = 0;
  let times: number[] = [];

  const density = () => {
    const full = Math.min(devicePixelRatio, 2);
    return isPlaying ? full * quality : full;
  };
  function draw(): void {
    if (isLost) return;
    scene.draw(time, look);
    const words = model.describe(time);
    if (now.textContent !== words) now.textContent = words;
  }
  function resize(): void {
    const { clientWidth, clientHeight } = stage;
    if (clientWidth === 0 || clientHeight === 0) return;
    scene.resize(clientWidth, clientHeight, density());
    draw();
  }

  const run = (at: number) => {
    const took = Math.max(0, at - before); // the first picture may carry a time before the start
    before = at;
    time = Math.min(model.duration, time + Math.min(took / 1000, LONGEST_FRAME));
    times.push(took);
    if (times.length === FRAMES_TO_JUDGE) {
      const average = times.slice(1).reduce((sum, one) => sum + one, 0) / (times.length - 1);
      times = [];
      if (average > SLOW && quality > 0.4) {
        quality *= 0.75;
        resize();
      }
    }
    if (time === model.duration) stop();
    else draw();
    frame = isPlaying && isSeen ? requestAnimationFrame(run) : 0;
  };
  /** Only draws while something moves and somebody can see it. */
  function wake(): void {
    if (frame !== 0 || !isPlaying || !isSeen || isLost) return;
    before = performance.now();
    times = [];
    frame = requestAnimationFrame(run);
  }
  function play(): void {
    [time, isPlaying, look] = [0, true, undefined];
    show();
    resize();
    wake();
  }
  function stop(): void {
    [time, isPlaying] = [model.duration, false];
    show();
    resize(); // the picture that stays gets all pixels
  }
  /** The state of the page around the picture. */
  function show(): void {
    if (isLost) return; // the still picture stays until the graphics card is back
    root.dataset["state"] = time < model.duration ? "playing" : "done";
    button.hidden = false;
    button.textContent = isPlaying ? "Skip" : "Replay";
    canvas.tabIndex = isPlaying ? -1 : 0;
    canvas.setAttribute("aria-disabled", String(isPlaying));
  }

  button.addEventListener("click", () => {
    if (isPlaying) stop();
    else play();
  });

  // --- Turning the finished chip

  function turnBy(turn: number, tilt: number): void {
    const { turn: from, tilt: height } = look ?? scene.rest;
    const around = ((((from + turn + 180) % 360) + 360) % 360) - 180;
    look = { turn: around, tilt: Math.min(TILTS[1], Math.max(TILTS[0], height + tilt)) };
    canvas.setAttribute("aria-valuenow", String(Math.round(around)));
    draw();
  }
  canvas.setAttribute("aria-valuenow", String(scene.rest.turn));
  canvas.addEventListener("keydown", (event) => {
    const way = KEYS[event.key];
    if (way === undefined || isPlaying || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    turnBy(...way);
  });
  let pointer: { id: number; x: number; y: number } | undefined;
  canvas.addEventListener("pointerdown", (event) => {
    if (isPlaying || !event.isPrimary || event.button !== 0) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    if (event.pointerType !== "touch") canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (event.pointerId !== pointer?.id) return;
    const scale = TURN_PER_WIDTH / canvas.clientWidth;
    // A finger that moves up or down scrolls the page, so it only turns the chip sideways.
    const up = event.pointerType === "touch" ? 0 : event.clientY - pointer.y;
    turnBy((pointer.x - event.clientX) * scale, up * scale);
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  for (const end of ["pointerup", "pointercancel"]) {
    canvas.addEventListener(end, () => (pointer = undefined));
  }

  // --- What can change around it

  new ResizeObserver(resize).observe(stage);
  addEventListener("resize", resize); // also when the page moves to a screen with other pixels
  new IntersectionObserver(([entry]) => {
    isSeen = entry.isIntersecting;
    wake();
  }).observe(stage);
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault(); // or the browser would never give it back
    isLost = true;
    cancelAnimationFrame(frame);
    frame = 0;
    root.dataset["state"] = "flat";
  });
  canvas.addEventListener("webglcontextrestored", () => {
    isLost = false;
    show();
    resize();
    wake(); // it goes on from where it stopped
  });
  lessMotion.addEventListener("change", () => {
    if (lessMotion.matches && isPlaying) stop();
  });

  root.opening = {
    model,
    scene,
    get time() {
      return time;
    },
    get density() {
      return density();
    },
    seek: (to) => {
      isPlaying = false;
      time = Math.min(model.duration, Math.max(0, to));
      show();
      resize();
    },
  };
  if (lessMotion.matches) stop();
  else play();
}
