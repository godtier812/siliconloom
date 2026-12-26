/** TOY: prints how far the settling dots are from their ring, and the hashes of each seed. */
import { Player } from "../engine/src/core/eventlog.ts";
import { applyToyEvent, runToy, TOY_NAME, TOY_RADIUS } from "../engine/src/toy/settling-dots.ts";
import { toyResults } from "../engine/test/toy/toy-results.ts";

function averageDistance(positions: Int32Array): number {
  let sum = 0;
  for (let i = 0; i < positions.length; i += 2) {
    sum += Math.abs(Math.hypot(positions[i], positions[i + 1]) - TOY_RADIUS);
  }
  return Math.round(sum / (positions.length / 2));
}

console.log(`${TOY_NAME}. Not a chip stage.`);
console.table(
  Object.entries(toyResults()).map(([name, { positions, exact }]) => {
    const { log } = runToy({ seed: Number(name.replace("seed ", "")), record: true });
    const player = new Player(log!, applyToyEvent);
    return {
      run: name,
      "distance at the start": averageDistance(player.stateAt(0)),
      "distance at the end": averageDistance(player.stateAt(player.length)),
      "positions hash": positions.slice(0, 16),
      "exact hash": exact.slice(0, 16),
    };
  }),
);
