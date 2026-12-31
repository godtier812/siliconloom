/**
 * ABOUT PAGE: builds a real chip and pulls in its wires like threads. Then the chip tilts and shows its floors, and
 * the visitor can turn it. Where the engine cannot start, a still picture of the same chip stays.
 */
import { Builder } from "../chip/builder.ts";
import { chipColors } from "../chip/look.ts";
import { find } from "../player/dom.ts";
import { styled } from "../player/styled.ts";
import { Director, evenly, type Scene } from "../story/director.ts";
import { WovenChip } from "./draw.ts";
import type { Look } from "./tilt.ts";
import { WEAVING } from "./weave.ts";

/** How far the chip is turned when it has tilted, and how far it then sways to both sides. In degrees. */
const REST = 36;
const SWAY = 24;
/** How far a drag over the whole width turns the chip, and how far one key does. */
const TURN_PER_WIDTH = 220;
const KEYS: Record<string, number> = { ArrowLeft: -8, ArrowRight: 8, ArrowDown: -8, ArrowUp: 8 };

await styled();

const root = find("#woven");
const canvas = root.querySelector("canvas")!;
const button = find<HTMLButtonElement>("#skip");
const director = new Director();
let chip: WovenChip;
/** How to draw what shows now, after a change of the size. */
let redraw = () => {};
let turn = REST;

function tilt(lean: number, degrees: number): void {
  turn = degrees;
  const look: Look = { lean, turn: (degrees * Math.PI) / 180 };
  redraw = () => {
    chip.drawTilted(look);
  };
  redraw();
}

async function play({ move, wait }: Scene): Promise<void> {
  const weave = (time: number) => {
    redraw = () => {
      chip.drawWoven(time);
    };
    redraw();
  };
  await move(WEAVING, weave, evenly);
  await wait(700);
  await move(500, (share) => {
    chip.drawBetween(share);
  });
  tilt(0, 0);
  await wait(400);
  await move(2600, (share) => {
    tilt(share, REST * share);
  });
  await move(
    5200,
    (share) => {
      tilt(1, REST + SWAY * Math.sin(2 * Math.PI * share));
    },
    evenly,
  );
}

/** The state of the page around the picture. */
director.onChange = (isPlaying) => {
  root.dataset["state"] = isPlaying ? "playing" : "done";
  button.hidden = false;
  button.textContent = isPlaying ? "Skip" : "Replay";
  canvas.tabIndex = isPlaying ? -1 : 0;
  canvas.setAttribute("aria-disabled", String(isPlaying));
  if (!isPlaying) tellTurn();
};
function finish(): void {
  director.stop();
  tilt(1, REST);
}
button.addEventListener("click", () => {
  if (director.isPlaying) finish();
  else director.play(play);
});

// --- Turning the chip

function tellTurn(): void {
  canvas.setAttribute("aria-valuenow", String(Math.round(turn)));
}
function turnBy(degrees: number): void {
  // From -180 to 180, and then on from the other side.
  tilt(1, ((((turn + degrees + 180) % 360) + 360) % 360) - 180);
  tellTurn();
}
canvas.addEventListener("keydown", (event) => {
  const by = KEYS[event.key];
  if (by === undefined || director.isPlaying) return;
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  turnBy(by);
});
let pointer: { id: number; x: number } | undefined;
canvas.addEventListener("pointerdown", (event) => {
  if (director.isPlaying || !event.isPrimary || event.button !== 0) return;
  pointer = { id: event.pointerId, x: event.clientX };
  if (event.pointerType !== "touch") canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove", (event) => {
  if (event.pointerId !== pointer?.id) return;
  turnBy(((event.clientX - pointer.x) * TURN_PER_WIDTH) / canvas.clientWidth);
  pointer = { id: event.pointerId, x: event.clientX };
});
for (const end of ["pointerup", "pointercancel"]) {
  canvas.addEventListener(end, () => (pointer = undefined));
}

// --- Start

new Builder().build(1, {
  onDone: ({ chip: built }) => {
    chip = new WovenChip(canvas, built, chipColors());
    document.documentElement.dataset["ready"] = "true";
    root.dataset["state"] = "playing"; // now the canvas has a size
    director.play(play);
    const again = () => {
      if (!director.isPlaying) redraw();
    };
    new ResizeObserver(again).observe(canvas);
    addEventListener("resize", again); // also when the page is zoomed or moves to another screen
    // Nobody needs a movement that nobody sees.
    new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting && director.isPlaying) finish();
    }).observe(root);
  },
  onFailed: ({ report }) => {
    root.dataset["state"] = "flat";
    console.info(`The page shows a still picture. ${report.message}`);
  },
});
