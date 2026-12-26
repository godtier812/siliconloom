/**
 * The only program that may write engine/test/expected/. The project owner runs it on purpose:
 *
 *   pnpm expected:update --reason "why the results should change"
 *
 * It saves the raw results and adds the reason to docs/DECISIONS.md.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { names } from "../engine/test/core/math-errors.ts";
import { results } from "../engine/test/core/math-results.ts";

const root = resolve(import.meta.dirname, "..");
const resultsFile = resolve(root, "engine/test/expected/math-results.json");
const decisionsFile = resolve(root, "docs/DECISIONS.md");
const PER_LINE = 4;

function reasonIn(args: readonly string[]): string {
  const at = args.indexOf("--reason");
  return at === -1 ? "" : (args[at + 1] ?? "").trim();
}

/** Why the command must not run now, or undefined if it may. */
export function refusal(
  args: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
): string | undefined {
  if (env["CI"] || env["GITHUB_ACTIONS"] || env["VITEST"]) {
    return "Saved results change only by hand, never in tests or automation.";
  }
  if (reasonIn(args) === "") {
    return 'Say why the results should change: pnpm expected:update --reason "..."';
  }
  return undefined;
}

function main(): void {
  const args = process.argv.slice(2);
  const refused = refusal(args, process.env);
  if (refused !== undefined) {
    console.error(refused);
    process.exitCode = 1;
    return;
  }

  const old = existsSync(resultsFile)
    ? (JSON.parse(readFileSync(resultsFile, "utf8")) as Record<string, string[]>)
    : {};
  const file: Record<string, string | string[]> = {
    about: "Raw 64-bit results, highest byte first. Written only by pnpm expected:update.",
  };
  const changes: string[] = [];
  for (const name of names) {
    const before = (old[name] ?? []).join(" ").split(" ");
    const now = results(name);
    const changed = now.filter((bits, i) => bits !== before[i]).length;
    if (changed > 0 || before.length !== now.length) {
      changes.push(`${name}: ${changed} of ${now.length}`);
    }
    file[name] = Array.from({ length: Math.ceil(now.length / PER_LINE) }, (_, i) =>
      now.slice(i * PER_LINE, (i + 1) * PER_LINE).join(" "),
    );
  }
  if (changes.length === 0) {
    console.log("Every result already matches. Nothing was written.");
    return;
  }

  const summary = changes.join(", ");
  const reason = reasonIn(args).replaceAll(/\s+/g, " ").replaceAll("|", "\\|");
  const decisions = readFileSync(decisionsFile, "utf8").trimEnd();
  const today = new Date();
  const date = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
  writeFileSync(resultsFile, `${JSON.stringify(file, null, 2)}\n`);
  writeFileSync(decisionsFile, `${decisions}\n| ${date} | ${summary} | ${reason} |\n`);
  console.log(`Saved. New or changed results: ${summary}.`);
  console.log(
    "The reason is now the last line of docs/DECISIONS.md. Review both files, then commit.",
  );
}

if (import.meta.main) main();
