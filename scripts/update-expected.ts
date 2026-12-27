/**
 * The only program that may write engine/test/expected/. The project owner runs it on purpose:
 *
 *   pnpm expected:update --reason "why the results should change"
 *
 * It saves the math results and the hashes of the toy and of the chips, and adds the reason to
 * docs/DECISIONS.md.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { type ChipHashes, chipResults } from "../engine/test/chip/chip-results.ts";
import { names } from "../engine/test/core/math-errors.ts";
import { results } from "../engine/test/core/math-results.ts";
import { type ToyHashes, toyResults } from "../engine/test/toy/toy-results.ts";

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

/** What a results file should hold now, and how that differs from what it held before. */
interface Update {
  content: object;
  changes: string[];
}

function mathUpdate(old: Record<string, string[]>): Update {
  const content: Record<string, string | string[]> = {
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
    content[name] = Array.from({ length: Math.ceil(now.length / PER_LINE) }, (_, i) =>
      now.slice(i * PER_LINE, (i + 1) * PER_LINE).join(" "),
    );
  }
  return { content, changes };
}

function toyUpdate(old: Record<string, ToyHashes>): Update {
  const about =
    "Toy: settling dots, not a chip stage. Hashes of the final positions and of the exact values before rounding. Written only by pnpm expected:update.";
  const now = toyResults();
  const seeds = Object.keys(now);
  const changed = seeds.filter(
    (seed) => now[seed].positions !== old[seed]?.positions || now[seed].exact !== old[seed]?.exact,
  );
  const removed = Object.keys(old).filter((name) => name !== "about" && !(name in now));
  const changes: string[] = [];
  if (changed.length > 0) changes.push(`toy: ${changed.length} of ${seeds.length} seeds`);
  if (removed.length > 0) changes.push(`toy: removed ${removed.join(" and ")}`);
  return { content: { about, ...now }, changes };
}

function chipUpdate(old: Record<string, Record<string, string>>, now: ChipHashes): Update {
  const about =
    "Hashes of finished chips. Each covers the places of all gates, all metal, the outcome of every check and the numbers about the chip. Written only by pnpm expected:update.";
  const changes: string[] = [];
  for (const [design, hashes] of Object.entries(now)) {
    const before = old[design] ?? {};
    const seeds = Object.keys(hashes);
    const changed = seeds.filter((seed) => hashes[seed] !== before[seed]);
    const removed = Object.keys(before).filter((seed) => !(seed in hashes));
    if (changed.length > 0) changes.push(`${design}: ${changed.length} of ${seeds.length} seeds`);
    if (removed.length > 0) changes.push(`${design}: removed ${removed.join(" and ")}`);
  }
  return { content: { about, ...now }, changes };
}

/**
 * Writes each results file that changed and adds one line with the reason to the decisions.
 * Returns what changed. If nothing did, it writes nothing.
 */
export function saveResults(root: string, reason: string, chips = chipResults): string[] {
  const prepare = <T>(name: string, make: (old: Record<string, T>) => Update) => {
    const path = resolve(root, "engine/test/expected", name);
    const old = existsSync(path)
      ? (JSON.parse(readFileSync(path, "utf8")) as Record<string, T>)
      : {};
    return { path, ...make(old) };
  };
  // Read and compute everything before writing anything. Otherwise a damaged file could stop the
  // command halfway, with a new result saved but no reason for it.
  const updates = [
    prepare("math-results.json", mathUpdate),
    prepare("toy-results.json", toyUpdate),
    prepare<Record<string, string>>("chip-results.json", (old) => chipUpdate(old, chips())),
  ].filter((update) => update.changes.length > 0);
  const changes = updates.flatMap((update) => update.changes);
  if (changes.length === 0) return changes;

  const decisionsFile = resolve(root, "docs/DECISIONS.md");
  const decisions = readFileSync(decisionsFile, "utf8").trimEnd();
  const today = new Date();
  const date = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
  const cell = reason.replaceAll(/\s+/g, " ").replaceAll("|", "\\|");
  writeFileSync(decisionsFile, `${decisions}\n| ${date} | ${changes.join(", ")} | ${cell} |\n`);
  for (const { path, content } of updates) {
    writeFileSync(path, `${JSON.stringify(content, null, 2)}\n`);
  }
  return changes;
}

function main(): void {
  const args = process.argv.slice(2);
  const refused = refusal(args, process.env);
  if (refused !== undefined) {
    console.error(refused);
    process.exitCode = 1;
    return;
  }
  const changes = saveResults(resolve(import.meta.dirname, ".."), reasonIn(args));
  if (changes.length === 0) {
    console.log("Every result already matches. Nothing was written.");
    return;
  }
  console.log(`Saved. New or changed results: ${changes.join(", ")}.`);
  console.log(
    "The reason is now the last line of docs/DECISIONS.md. Review the changed files, then commit.",
  );
}

if (import.meta.main) main();
