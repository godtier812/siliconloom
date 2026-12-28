/** The data of the opening shot, made from a real build while the site is built. */
import shown from "../../../designs/shown.json" with { type: "json" };
import { ChipRun } from "../chip/run.ts";
import { shownChip } from "../chip/shown.ts";
import { openingData } from "../opening/data.ts";

export function GET(): Response {
  const { seed, inputs } = shown.opening;
  return Response.json(openingData(new ChipRun(shownChip("opening")), seed, inputs));
}
