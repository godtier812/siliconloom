import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

const folder = ".github/workflows/";
const files = readdirSync(new URL(folder, root)).filter((name) => /\.ya?ml$/.test(name));

test("there is exactly one workflow", () => {
  expect(files).toEqual(["checks.yml"]);
});

describe.each(files)("%s", (name) => {
  /** The file without its comments. */
  const lines = read(folder + name)
    .split("\n")
    .map((line) => line.replace(/(^|\s)#.*$/, "").trimEnd())
    .filter((line) => line !== "");
  const text = lines.join("\n");
  const all = (pattern: RegExp) => [...text.matchAll(pattern)].map((match) => match[1]);
  const jobs = text
    .slice(text.indexOf("\njobs:"))
    .split(/\n {2}(?=[\w-]+:\n)/)
    .slice(1);

  test("it may only read the repo", () => {
    expect(text).toMatch(/^permissions:\n {2}contents: read\n(?=\S)/m);
    expect(all(/(permissions):/g)).toHaveLength(1); // no job asks for more
    expect(all(/(\bwrite\b|write-all)/g)).toEqual([]);
  });

  test("it uses no secrets, and leaves no login behind in the downloaded repo", () => {
    expect(text).not.toMatch(/secrets|github\.token|GITHUB_TOKEN|environment:/);
    const downloads = all(/(uses: actions\/checkout@)/g);
    expect(all(/(persist-credentials: false)/g)).toHaveLength(downloads.length);
  });

  test("every outside action is pinned to an exact commit", () => {
    const actions = all(/uses: (.*)/g);
    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) expect(action).toMatch(/^actions\/[\w-]+@[0-9a-f]{40}$/);
  });

  test("every job has a time limit and a fixed kind of machine", () => {
    expect(jobs.length).toBeGreaterThan(0);
    for (const job of jobs) {
      expect(Number(/\n {4}timeout-minutes: (\d+)/.exec(job)?.[1])).toBeLessThanOrEqual(20);
      expect(job).toMatch(/\n {4}runs-on: ubuntu-\d+\.\d+\n/);
    }
  });

  test("every job uses the exact Node, pnpm and packages, and ends by looking for changes", () => {
    for (const job of jobs) {
      expect(job).toContain("node-version-file: .github/node-version");
      expect(job).toContain("packageManager");
      expect(job).toContain("run: pnpm install --frozen-lockfile\n");
      expect(job.trimEnd()).toMatch(
        /if: always\(\)\n\s+run: git add --intent-to-add \. && git diff --exit-code$/,
      );
    }
    expect(read(".github/node-version")).toMatch(/^\d+\.\d+\.\d+\n$/);
    expect(JSON.parse(read("package.json"))).toMatchObject({
      packageManager: expect.stringMatching(/^pnpm@\d+\.\d+\.\d+\+sha512\./) as string,
    });
  });

  test("it runs on every push, to any branch", () => {
    expect(all(/^(on:.*(?:\n .*)*)/gm)).toEqual(["on: push"]);
  });

  test("no step is switched off, and no failure is ignored", () => {
    expect(text).not.toContain("continue-on-error");
    // The conditions that exist on purpose, each with the command it belongs to. All of them make a
    // step run more often than usual, never less.
    const conditions = text.matchAll(/\bif: (.*)\n\s+run: (.*)/g);
    expect([...conditions].map(([, condition, command]) => [condition, command])).toEqual([
      ["always()", "git add --intent-to-add . && git diff --exit-code"],
      ["success() || failure()", "pnpm test:page --project ${{ matrix.browser }}"],
      ["always()", "git add --intent-to-add . && git diff --exit-code"],
    ]);
    expect(all(/\b(if):/g)).toHaveLength(3); // none in another place, such as on a whole job
  });

  test("it runs every check and test, and nothing that saves results or publishes", () => {
    const commands = all(/run: (pnpm .*)/g);
    for (const command of [
      "lint",
      "types",
      "format:check",
      "test",
      "build",
      "exec vitest run --project ${{ matrix.browser }}",
      "test:page --project ${{ matrix.browser }}",
    ]) {
      expect(commands).toContain(`pnpm ${command}`);
    }
    // Every browser of `pnpm test:browsers` and of the page tests has its own job.
    expect(all(/^ {8}browser: (.*)$/gm)).toEqual(["[chromium, firefox, webkit]"]);
    expect(JSON.parse(read("package.json"))).toMatchObject({
      scripts: {
        "test:browsers": "vitest run --project chromium --project firefox --project webkit",
      },
    });
    expect(text).not.toMatch(/expected:update|math:compare|deploy|publish|git push|gh /);
  });
});

test.each(["CI", "GITHUB_ACTIONS"])("pnpm math:compare refuses to run when %s is set", (name) => {
  const before = read("bench/results.json");
  const script = fileURLToPath(new URL("scripts/compare-math.ts", root));
  const result = spawnSync(process.execPath, [script], {
    env: { ...process.env, [name]: "true" },
    encoding: "utf8",
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("never in automation");
  expect(read("bench/results.json")).toBe(before);
});
