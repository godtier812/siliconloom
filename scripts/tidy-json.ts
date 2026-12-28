import { format } from "prettier";

/** Data as JSON in the layout of all other files here: a short record or list stays on one line. */
export function tidyJson(data: object): Promise<string> {
  return format(JSON.stringify(data), { parser: "json", printWidth: 100 });
}
