/** LESSON PAGE: one picture of a real chip, and five steps that change what it shows. */
import {
  type ChipResult,
  type Design,
  inputBits,
  type Moment,
  type Point,
} from "@siliconloom/engine";
import { Builder } from "../chip/builder.ts";
import { ChipPicture, frameFor, type View } from "../chip/draw.ts";
import { chipColors, chipFonts } from "../chip/look.ts";
import { xIn, yIn } from "../chip/parts.ts";
import { ChipRun, LAYERS } from "../chip/run.ts";
import { find, setText } from "../player/dom.ts";
import { Playback } from "../player/playback.ts";
import { styled } from "../player/styled.ts";
import { EvenTrack } from "../player/track.ts";
import { type Broken, type Plug, plugsOf, withoutPlug } from "./lesson.ts";

const STEPS = ["guess", "try", "watch", "explain", "break"] as const;
type Step = (typeof STEPS)[number];

/** How long the replay of the wires takes, in milliseconds. */
const DURATION = 9000;
/** The next via to take out is this many places further in the list, so that they lie far apart. */
const STRIDE = 37;
/** How close to a via a mouse or a finger has to be, in layout pixels. */
const NEAR = { mouse: 16, touch: 30 };

const page = document.documentElement;
page.dataset["started"] = "true";
await styled();
await chipFonts();

const canvas = find<HTMLCanvasElement>("#picture");
const picture = new ChipPicture(canvas, chipColors());
const lesson = find("#lesson");
const lessMotion = matchMedia("(prefers-reduced-motion: reduce)");
const progress = find<HTMLInputElement>("#progress");
const numbers = ["a", "b", "cin"].map((id) => find<HTMLSelectElement>(`#${id}`));

let run: ChipRun;
let design: Design;
let plugs: Plug[];
let step: Step = "guess";
let hasGuessed = false;
/** The highest layer that the second step shows. */
let top = Number(find<HTMLInputElement>("#layers input:checked").value);
let playback: Playback;
/** The recording's step before the first wire. */
let before = 0;
let missing: number | undefined;
let pointed: number | undefined;
let broken: Broken;

// --- The picture in each step

/** The finished chip before any signal arrives. */
const finished = (): Moment => {
  const { end } = run.replay.stages.find(({ stage }) => stage === "check")!;
  return run.replay.momentAt(end);
};
/** The highest layer that a piece of metal belongs to: 1 for met1, and so on. */
const levelOf = (piece: View["pieces"][number]) =>
  "wire" in piece
    ? LAYERS.indexOf(piece.wire.layer) + 1
    : piece.via.lower === "li1"
      ? 1
      : LAYERS.indexOf(piece.via.lower) + 2;

function viewOf(now: Step): { view: View; words: string } {
  const moment = finished();
  const { pieces } = run.metalAt(run.replay.length);
  switch (now) {
    case "guess":
      return {
        view: { moment, pieces, isPlain: !hasGuessed },
        words: hasGuessed
          ? "The chip from above. Blue wires run sideways on the lower layer, red ones upright on the upper layer."
          : "The chip from above. Gates in rows, covered by wires that cross each other. All wires have the same color.",
      };
    case "try":
      return {
        view: { moment, pieces: pieces.filter((piece) => levelOf(piece) <= top) },
        words: top === 0 ? "The gates without any wire." : `The chip up to the layer met${top}.`,
      };
    case "watch": {
      const at = before + playback.time;
      const { pieces: drawn, conflicts } = run.metalAt(at);
      const view = { moment: run.replay.momentAt(at), pieces: drawn, conflicts };
      return { view, words: find("#routing").textContent };
    }
    case "explain": {
      // Only the net of the side view is bright. Showing values is a way to point at it.
      const shownNet = design.nets.findIndex(({ name }) => name === lesson.dataset["net"]);
      const value = Int32Array.from(design.nets, ({ id }) => Number(id === shownNet));
      const ports = Object.fromEntries(design.ports.map(({ name }) => [name, -1]));
      return {
        view: { moment: { ...moment, value }, pieces, ports },
        words: `The chip from above. Net ${lesson.dataset["net"]} is bright, and all others are dark.`,
      };
    }
    case "break": {
      const gone = missing === undefined ? undefined : plugs[missing];
      const isGone = (piece: View["pieces"][number]) =>
        "via" in piece &&
        piece.net === gone?.net &&
        piece.via.lower === gone.lower &&
        piece.via.at.x === gone.at.x &&
        piece.via.at.y === gone.at.y;
      const inputs = design.ports.filter(({ direction }) => direction === "in");
      const goesIn = Object.fromEntries(inputs.map(({ name }, i) => [name, bits()[i]]));
      return {
        view: {
          moment: { ...moment, value: Int32Array.from(broken.nets) },
          pieces: pieces.filter((piece) => !isGone(piece)),
          ports: { ...goesIn, ...broken.ports },
          gap: gone?.at,
          pointed: pointed === undefined ? undefined : plugs[pointed].at,
        },
        words:
          gone === undefined
            ? "The whole chip while it adds. Bright wires carry a 1, dark ones a 0."
            : "The chip with one via missing. A pink ring marks the gap. Broken pink lines are wires whose value nobody knows.",
      };
    }
  }
}

function draw(): void {
  const { view, words } = viewOf(step);
  picture.show(run, view);
  canvas.setAttribute("aria-label", words);
}

// --- Going through the steps

/** Scrolls as little as possible. The style sheet keeps room for the picture, which stays on top on phones. */
const bringIntoView = (element: Element) => {
  element.scrollIntoView({ block: "nearest" });
};

const fromAddress = (): Step => STEPS.find((name) => `#${name}` === location.hash) ?? "guess";

function go(to: Step, { focus = false } = {}): void {
  step = to;
  lesson.dataset["step"] = to;
  for (const link of document.querySelectorAll<HTMLAnchorElement>("#ways a")) {
    if (link.hash === `#${to}`) link.setAttribute("aria-current", "step");
    else link.removeAttribute("aria-current");
  }
  if (to !== "watch") pause();
  pointed = undefined;
  draw();
  if (focus) {
    const title = find(`#${to} h2`);
    title.focus({ preventScroll: true });
    bringIntoView(title);
  }
}

// The links work without this script, but then the page would jump. With it, only the text changes.
lesson.addEventListener("click", (event) => {
  const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
  const to = STEPS.find((name) => `#${name}` === link?.hash);
  if (to === undefined || event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  if (to !== step) history.pushState(null, "", `#${to}`);
  go(to, { focus: true });
});
addEventListener("popstate", () => {
  go(fromAddress());
});

// --- 1. Guess

for (const button of document.querySelectorAll<HTMLButtonElement>("#guesses button")) {
  button.addEventListener("click", () => {
    hasGuessed = true;
    for (const other of document.querySelectorAll("#guesses button")) {
      other.setAttribute("aria-pressed", String(other === button));
    }
    const [guess, truth] = [Number(button.value), LAYERS.filter((_, i) => isUsed(i + 1)).length];
    lesson.dataset["guess"] = guess === truth ? "right" : guess < truth ? "low" : "high";
    draw();
  });
}
const isUsed = (level: number) =>
  run.metalAt(run.replay.length).pieces.some((piece) => levelOf(piece) === level);

// --- 2. Try

const showLayer = () => {
  for (const about of document.querySelectorAll<HTMLElement>("[data-layer]")) {
    about.hidden = Number(about.dataset["layer"]) !== top;
  }
};
find("#layers").addEventListener("change", (event) => {
  top = Number((event.target as HTMLInputElement).value);
  showLayer();
  draw();
});

// --- 3. Watch

let frame = 0;
let last = 0;
function showWatch(): void {
  progress.value = String(playback.time);
  const words =
    playback.time === 0
      ? "The gates have their places, and no net has a wire yet."
      : run.describe(before + playback.time);
  progress.setAttribute("aria-valuetext", words);
  setText("#routing", words);
  setText(
    "#watch-play",
    playback.playing ? "Pause" : playback.time === playback.track.length ? "Watch again" : "Play",
  );
  if (step === "watch") draw();
}
const advance = (now: number) => {
  playback.advance(now - last);
  last = now;
  showWatch();
  frame = playback.playing ? requestAnimationFrame(advance) : 0;
};
function pause(): void {
  playback.pause();
  showWatch();
}
find("#watch-play").addEventListener("click", () => {
  if (playback.playing) {
    pause();
    return;
  }
  playback.stills = lessMotion.matches;
  playback.play();
  last = performance.now();
  if (frame === 0) frame = requestAnimationFrame(advance);
  showWatch();
});
progress.addEventListener("input", () => {
  playback.jump(Number(progress.value));
  showWatch();
});

// --- 5. Break it

const bits = () => {
  const [a, b, cin] = numbers.map(({ value }) => Number(value));
  return inputBits(design, { a, b, cin });
};
const listed = (names: readonly string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

function test(): void {
  const gone = missing === undefined ? undefined : plugs[missing];
  broken = withoutPlug(run.chip.layout, gone, bits());
  const sum = numbers.reduce((total, { value }) => total + Number(value), 0);
  const isWhole = gone === undefined;
  setText("#cut", isWhole ? "The chip is whole." : `You took out ${nameOf(gone)}.`);
  setText(
    "#found",
    isWhole
      ? "The check finds nothing wrong."
      : `The check notices it: ${broken.opens.map(({ message }) => message).join(" ")}`,
  );
  setText(
    "#reads",
    broken.reads === undefined
      ? `The right sum is ${sum}, but nobody can read it. Unknown: ${listed(broken.unknown)}.`
      : isWhole
        ? `The outputs read ${broken.reads}.`
        : `The outputs still read ${broken.reads}. For these numbers, the missing piece does not matter. Try others.`,
  );
  find("#reads").dataset["state"] = broken.unknown.length > 0 ? "unknown" : "right";
  find<HTMLButtonElement>("#whole").disabled = isWhole;
  find("#ask").hidden = !isWhole; // the answer takes the place of the question
}
function nameOf({ net, lower }: Plug): string {
  const { name } = design.nets[net];
  if (lower === "li1") return `a contact between net ${name} and a gate`;
  return `a via of net ${name}, between ${lower} and ${LAYERS[LAYERS.indexOf(lower) + 1]}`;
}
function takeOut(which: number | undefined): void {
  missing = which;
  pointed = undefined;
  test();
  draw();
  bringIntoView(find("#result"));
}

/** The highest via or contact close to the pointer. */
function plugAt(event: PointerEvent | MouseEvent, reach: number): number | undefined {
  const { left, top: above, width, height } = canvas.getBoundingClientRect();
  const view = frameFor(run.chip.layout.floorplan.core, width, height);
  const distance = ({ x, y }: Point) =>
    Math.hypot(xIn(view, x) - (event.clientX - left), yIn(view, y) - (event.clientY - above));
  const order = ["li1", ...LAYERS];
  const [best] = plugs
    .map(({ at, lower }, i) => ({ i, far: distance(at), level: order.indexOf(lower) }))
    .filter(({ far }) => far <= reach)
    .sort((a, b) => a.far - b.far || b.level - a.level);
  return best?.i;
}
canvas.addEventListener("pointermove", (event) => {
  if (step !== "break" || event.pointerType === "touch") return;
  const now = plugAt(event, NEAR.mouse);
  canvas.style.cursor = now === undefined ? "" : "pointer";
  if (now === pointed) return;
  pointed = now;
  draw();
});
canvas.addEventListener("pointerleave", () => {
  if (pointed === undefined) return;
  pointed = undefined;
  draw();
});
canvas.addEventListener("click", (event) => {
  if (step !== "break") return;
  const isTouch = event instanceof PointerEvent && event.pointerType === "touch";
  const now = plugAt(event, isTouch ? NEAR.touch : NEAR.mouse);
  if (now === undefined) return;
  // A click on the gap puts the piece back.
  const isGap = missing !== undefined && samePlace(plugs[now].at, plugs[missing].at);
  takeOut(isGap ? undefined : now);
});
const samePlace = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
find("#another").addEventListener("click", () => {
  takeOut(((missing ?? STRIDE) + STRIDE) % plugs.length);
});
find("#whole").addEventListener("click", () => {
  takeOut(undefined);
});
for (const select of numbers) {
  select.addEventListener("change", () => {
    test();
    draw();
  });
}

// --- Start

function start(chip: ChipResult): void {
  run = new ChipRun(chip);
  design = chip.layout.design;
  plugs = plugsOf(chip.layout);
  const { start: first, end } = run.replay.stages.find(({ stage }) => stage === "route")!;
  before = first;
  playback = new Playback(new EvenTrack(end - first, DURATION));
  progress.max = String(playback.track.length);
  test();
  showLayer();
  showWatch();
  page.dataset["ready"] = "true";
  go(fromAddress());
  const redraw = () => {
    draw();
  };
  new ResizeObserver(redraw).observe(canvas);
  addEventListener("resize", redraw); // also when the page is zoomed or moves to another screen
}

new Builder().build(1, {
  onDone: ({ chip }) => {
    start(chip);
  },
  onFailed: ({ report }) => {
    const stopped = find("#stopped");
    stopped.textContent = `The chip for this lesson could not be built. ${report.message}`;
    stopped.hidden = false;
  },
});
