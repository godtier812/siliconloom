# SiliconLoom: working rules

A chip compiler for the browser, in early development. `docs/STATUS.md` says what works today.

The full instructions are in `private/MASTER_PROMPT.md`, with background facts in `private/CONTEXT.md`. Both are local files that Git ignores, so they are not in this repo. If the instructions contradict themselves, the rules below win.

## Settings

- Current milestone: **M0**. Never work beyond it.
- Name: **SiliconLoom** in titles and text, `siliconloom` for the repo, package names and URLs. Never shorten it to "Loom". Another circuit compiler had that name until November 2026.
- Core algorithms (placement, routing, logic optimization, gate mapping, timing): the owner writes them. Provide typed stubs, failing tests and hints. Give full code only when asked, and never show the reference solution unasked.
- Factory process: SKY130 only until version 1.0.
- Language: TypeScript. WebAssembly only after profiling.

## Rules that never bend

1. **Never fake a result.** No hardcoded success, invented number or placeholder shown as real. If a stage is missing, the interface says "not built yet".
2. **Numbers come from files.** Published results come from `bench/results.json`, which only scripts write. Live numbers are computed on the page at that moment. Nothing is typed by hand.
3. **Same input and seed, same chip,** down to the last byte, in every supported browser.
4. **The engine never touches the page.** No browser features inside `engine/`.
5. **Recording never changes the result.** The event log can be on or off.
6. **Checkers are independent.** `engine/src/verify` shares no code with placement or routing beyond plain data types.
7. **Only animate what happened.** Every moving object comes from the event log.
8. **Unfinished means "planned".** Never use the present tense for a feature that does not work yet, anywhere, including page metadata and commit messages.
9. **Say "proved" only after a proof.** Otherwise say "not proved, passed N random tests".
10. **Publish the losses.** Show where professional tools do better, by how much, and why.
11. **Stay inside the current milestone.** Later ideas go to `docs/IDEAS.md`.
12. **Credit everything borrowed:** data, code, ideas and AI help.
13. **Ask before anything that costs money, publishes something or cannot be undone.** That includes the first push, deploying and tagging a release.

Three more, set by the owner:

14. **Saved results change only on purpose.** Only the owner runs `pnpm expected:update --reason "..."`, the one command that writes `engine/test/expected/`. Tests, formatters and GitHub Actions never rewrite those files. Every change gets a reason in `docs/DECISIONS.md`.
15. **Tools are pinned.** Exact package versions, a committed lockfile, and automation that installs from it without changing it. Node is a range for people (`package.json`) and exact for GitHub Actions (`.github/node-version`).
16. **`private/` stays private.** Never commit it. Public files and commit messages never repeat anything personal from it. Search for that before every commit.

## How to work

For each step: say what and why, write a failing test, build the smallest thing that passes, run all tests, show how to see it working, commit, update `docs/STATUS.md`, then **stop and wait**.

- Define each new practical term in one plain sentence, and add it to `docs/GLOSSARY.md`.
- One idea per commit, in the present tense, saying what and why. Use branches from M1 on.
- Never delete, skip or loosen a failing test to move on.
- If a test fails twice for the same reason, stop and explain the cause.
- Settle open questions in `docs/DECISIONS.md` with the options, the choice and the reason.
- Ask before starting any large multi-agent run.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm install --frozen-lockfile` | Installs the exact versions in the lockfile |
| `pnpm check` | Runs the linter, the type checker and the format check |
| `pnpm test` | Runs all tests in Node |
| `pnpm exec playwright install --only-shell chromium firefox webkit` | Downloads the three test browsers. Needed once per Playwright version |
| `pnpm test:browsers` | Runs the same tests in Chromium, Firefox and WebKit |
| `pnpm test:page` | Builds the page and tests it in Chromium, Firefox and WebKit |
| `pnpm build`, then `pnpm preview` | Builds the page, then shows it at http://localhost:4321 |
| `pnpm dev` | Shows the page while you edit it |
| `pnpm format` | Fixes the layout of the code |
| `pnpm math:errors` | Prints the worst error of each math function |
| `pnpm math:compare` | Counts how often the built-in math functions differ between Node and the browsers, and saves the counts in `bench/results.json` |
| `pnpm toy:show` | Prints the results of the toy algorithm, settling dots |
| `pnpm log:measure` | Measures the event log's memory and jump time for several snapshot spacings |
| `pnpm expected:update --reason "..."` | Saves new expected results. **Owner only** |

Import local TypeScript files with their `.ts` ending. Tests named `*.node.test.ts` need Node and will not run in browsers. Tests named `*.spec.ts` drive the built page and run with `pnpm test:page`.
