import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, test, vi } from "vitest";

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
  const whole = lines.join("\n");
  const [head, ...every] = whole.split(/\n {2}(?=[\w-]+:\n {4})/);
  const idOf = (job: string) => job.slice(0, job.indexOf(":"));

  // The one job that may publish has strict rules of its own, further down. The other rules know no exception:
  // they see the file without this job.
  const [publishing, jobs] = [true, false].map((is) =>
    every.filter((job) => (idOf(job) === "publish") === is),
  );
  const text = [head, ...jobs].join("\n  ");
  const all = (pattern: RegExp) => [...text.matchAll(pattern)].map((match) => match[1]);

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

  describe("the job that publishes", () => {
    const [job = ""] = publishing;
    const allIn = (part: string, pattern: RegExp) =>
      [...part.matchAll(pattern)].map((match) => match[1]);

    test("there is exactly one, and it has no settings besides these", () => {
      expect(publishing).toHaveLength(1);
      expect(allIn(job, /\n {4}([\w-]+):/g)).toEqual([
        "name",
        "if",
        "needs",
        "permissions",
        "environment",
        "runs-on",
        "timeout-minutes",
        "steps",
      ]);
    });

    test("it runs only on main, and only after every other job has passed", () => {
      // GitHub adds "and all of `needs` have passed" to a condition, unless it asks for something else.
      expect(allIn(job, /\bif: (.*)/g)).toEqual(["github.ref == 'refs/heads/main'"]);
      expect(allIn(job, /\n {4}needs: \[(.*)\]\n/g)).toEqual([jobs.map(idOf).join(", ")]);
      expect(jobs.map(idOf)).toEqual(["checks", "browsers"]);
    });

    test("it alone gets more rights than reading, and exactly two", () => {
      expect(allIn(job, /\n {4}permissions:\n((?: {6}.*\n)+)/g)).toEqual([
        "      pages: write\n      id-token: write\n",
      ]);
      expect(allIn(whole, /([\w-]+): write\b/g)).toEqual(["pages", "id-token"]);
      expect(allIn(whole, /(\bpermissions:)/g)).toHaveLength(2); // the ones above, and those of the whole file
    });

    test("it uses no secrets, and its action is pinned like the others", () => {
      expect(whole).not.toMatch(/secrets|github\.token|GITHUB_TOKEN/);
      for (const action of allIn(whole, /uses: (.*)/g)) {
        expect(action).toMatch(/^actions\/[\w-]+@[0-9a-f]{40}$/);
      }
    });

    test("it only hands over a build, and makes none of its own", () => {
      const steps = job
        .slice(job.indexOf("\n    steps:"))
        .split(/\n {6}- /)
        .slice(1);
      expect(steps).toHaveLength(1);
      expect(steps[0]).toMatch(/^name: .*\n {8}id: site\n {8}uses: actions\/deploy-pages@\w{40}$/);
      expect(job).toMatch(/\n {4}environment:\n {6}name: github-pages\n {6}url: .*\n {4}runs-on: /);
      expect(job).toMatch(/\n {4}runs-on: ubuntu-\d+\.\d+\n {4}timeout-minutes: 10\n/);
    });

    test("the build it hands over is the one that the browsers have tested", () => {
      const [checks, browsers] = jobs;
      const page = "actions\\/upload-pages-artifact@\\w{40}";
      // It is built once, and kept right away, with all files.
      expect(allIn(whole, /run: (pnpm build)\n/g)).toHaveLength(1);
      expect(checks).toMatch(
        new RegExp(
          `run: pnpm build\\n {6}- name: .*\\n {8}uses: ${page}\\n {8}with:\\n` +
            " {10}path: web/dist\\n {10}include-hidden-files: true\\n {6}- ",
        ),
      );
      expect(allIn(whole, /uses: (actions\/upload-[\w-]+)@/g)).toHaveLength(1);
      // The browsers wait for it, unpack it into an empty folder, and test it instead of a build of their own.
      expect(browsers).toContain("\n    needs: checks\n");
      const order = [
        "uses: actions/download-artifact@",
        "name: github-pages\n          path: ${{ runner.temp }}\n",
        'run: mkdir web/dist && tar --extract --file "$RUNNER_TEMP/artifact.tar" --directory web/dist\n',
        'run: pnpm test:page --project ${{ matrix.browser }}\n        env:\n          SITE_IS_BUILT: "yes"\n',
      ].map((part) => browsers.indexOf(part));
      expect(order).not.toContain(-1);
      expect(order).toEqual([...order].sort((a, b) => a - b));
    });

    test.each([
      ["yes", false],
      [undefined, true],
    ])("with SITE_IS_BUILT=%s, the page tests build the site: %s", (value, builds) => {
      vi.stubEnv("SITE_IS_BUILT", value);
      const code = "import c from './web/playwright.config.ts'; console.log(c.webServer.command)";
      const { stdout } = spawnSync(process.execPath, ["--input-type=module", "-e", code], {
        cwd: fileURLToPath(root),
        encoding: "utf8",
      });
      vi.unstubAllEnvs();
      expect(stdout).toContain("pnpm preview");
      expect(stdout.includes("pnpm build")).toBe(builds);
    });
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
