/**
 * START PAGE: loads the 3D opening shot once the page itself is there. The title, the text and the button never
 * wait for it. Where it cannot run, the still picture of the same chip stays.
 */
import type { OpeningData } from "./data.ts";
import { restingPace } from "./pace.ts";

const root = document.querySelector<HTMLElement>("#shot")!;

/** Shows the still picture at once. */
function stayFlat(why: string): void {
  root.dataset["state"] = "flat";
  console.info(`The opening shot shows a still picture. ${why}`);
}

async function load(): Promise<void> {
  // Nothing, if this browser cannot draw in 3D or has it switched off.
  const context = root.querySelector("canvas")!.getContext("webgl2", {
    alpha: false,
    antialias: true,
    powerPreference: "high-performance",
  });
  if (context === null) {
    stayFlat("This browser cannot draw in 3D.");
    return;
  }
  try {
    // While the rest loads, nothing is drawn yet, so this is the time to see how fast the screen is.
    const [{ startShow }, answer, resting] = await Promise.all([
      import("./show.ts"),
      fetch(root.dataset["source"]!),
      restingPace(),
    ]);
    if (!answer.ok) throw new Error(`Its data did not arrive (${answer.status}).`);
    await startShow(root, (await answer.json()) as OpeningData, context, resting);
  } catch (error) {
    stayFlat(error instanceof Error ? error.message : String(error));
  }
}

if (document.readyState === "complete") void load();
else addEventListener("load", () => void load(), { once: true });
