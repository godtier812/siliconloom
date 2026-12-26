/** Prints the worst error of each math function over the table of correct answers. */
import { measure, names, toBits, worst } from "../engine/test/core/math-errors.ts";

console.table(
  names.map((name) => {
    const rows = measure(name);
    const { input, error } = worst(rows);
    return {
      function: name,
      "inputs checked": rows.length,
      "worst error (last digits)": error.toFixed(3),
      "at input": input,
      "input bits": toBits(input),
    };
  }),
);
