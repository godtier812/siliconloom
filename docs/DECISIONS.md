# Decisions

One entry per decision: the options, the choice and the reason. "OPEN" numbers refer to the project plan's list of open questions. Entries describe the choice. `STATUS.md` says what is built.

## Decided by the owner

### D-01 Name (OPEN-01, decided)

- **Options:** keep the working name, or rename.
- **Choice:** SiliconLoom in titles and text, `siliconloom` for the repo, package names and URLs. Never "Loom" alone.
- **Reason:** the working name was already used by an npm package and several GitHub projects. On December 25, 2026, `siliconloom` was free on npm, and this repo was the only GitHub match. As for "Loom": an open-source chip language and compiler used that name from September 2024 until November 16, 2026, when it became [Bok](https://github.com/broccolimicro/bok). Its old address, `broccolimicro/loom`, now redirects there. Older links and mentions still say Loom, so the short form would confuse people.

### D-02 License

- **Options:** Apache-2.0, or another open-source license.
- **Choice:** Apache-2.0.
- **Reason:** it matches the license of the SKY130 factory data.

### D-03 Factory process (OPEN-02, decided)

- **Options:** SKY130 only, or several processes from the start.
- **Choice:** SKY130 only until version 1.0.
- **Reason:** one process keeps the first version finishable.

### D-04 Who writes the core algorithms

- **Options:** the owner writes them with hints, both write them together, or AI writes them.
- **Choice:** the owner writes them. AI provides stubs, tests and hints. `AUTHORSHIP.md` keeps the record.
- **Reason:** the owner should understand every core algorithm in depth.

### D-05 Where the code lives

- **Options:** a private GitHub repo, a public one, or local only.
- **Choice:** the existing private repo, `godtier812/siliconloom`. The first push needs the owner's approval. Going public is a separate decision.
- **Reason:** GitHub Actions can only be tested with a push.

### D-06 Toy algorithm for M0

- **Options:** settling dots, a random maze, or randomized quicksort.
- **Choice:** settling dots. Random dots move step by step toward a ring.
- **Reason:** it uses the random numbers and all four custom math functions, so a browser difference can show up in the result.

### D-07 Raw math outputs are compared too

- **Options:** compare only the toy's result, or also the math itself.
- **Choice:** also hash the raw 64-bit outputs of `exp`, `log`, `sin` and `cos` over a large fixed set of inputs, in Node and all three browsers.
- **Reason:** dot positions are rounded, and rounding can hide a difference in the last digits.

### D-08 Expected hashes change only on purpose

- **Options:** let the test tool refresh saved values, or use a separate command.
- **Choice:** a separate command that the owner runs. Tests and GitHub Actions only read the file. Every change gets an entry here with its reason.
- **Reason:** a test that rewrites its own expected answer can never fail.

### D-09 Pinned tools

- **Options:** version ranges, or exact versions. For Node, 24 or 26.
- **Choice:** Node 26, an exact pnpm version and a committed lockfile. The exact numbers are in `package.json`, and GitHub Actions will read them from there and install from the lockfile without changing it.
- **Reason:** every machine should run the same tools. Node 26 is the current long-term support version and is already installed on the development machine.
- **Changed on December 25, 2026:** this entry first said Node 24.
- **Still open:** the pin is 26.5.0, the installed version, from July 8, 2026. Long-term support started later, with 26.13.0 on October 28, and four releases since 26.5.0 are marked as security releases. Moving to 26.15.1 means updating Node on the development machine, so the owner decides.

## Decided by the builder

### D-10 Package manager (OPEN-09, decided)

- **Options:** npm workspaces or pnpm workspaces.
- **Choice:** pnpm workspaces.
- **Reason:** by default, a package can only import what it declares, which helps keep the engine separate from the website.

### D-11 TypeScript version

- **Options:** 7.1.2, the newest, or 6.0.3.
- **Choice:** 6.0.3.
- **Reason:** `typescript-eslint` 8.77.0 accepts only versions below 6.1, and `@astrojs/check` 0.9.12 accepts only versions 5 and 6. Upgrade when both support 7.

### D-12 Linter, formatter and test tools

- **Options:** ESLint with Prettier, or one combined tool such as Biome.
- **Choice:** ESLint and Prettier, with Vitest for unit tests and Playwright for browser tests.
- **Reason:** ESLint and Prettier both have plugins for Astro files, and ESLint makes it easy to ban specific functions in `engine/`. The code rules are TypeScript's strict mode plus the recommended type-aware checks.

### D-13 Replay method (OPEN-10, decided)

- **Options:** events that can be undone, or snapshots plus forward replay.
- **Choice:** regular snapshots (keyframes) plus forward replay.
- **Reason:** there is one replay direction to test, and jumping backward uses the same code.

### D-14 Hash function

- **Options:** a short non-standard hash, or SHA-256.
- **Choice:** SHA-256, written with integer math inside the engine.
- **Reason:** it has published test values and can be checked against Node's own version. The browser's built-in version is a browser feature, which the engine may not use.

## How unclear parts of the plan are read

- **R-1 M0 finish line.** The plan states it twice. The stricter version counts: the same hash in Node and three browsers, not only the same result twice.
- **R-2 Numbers on the site.** Published results come from `bench/results.json`. Live counters are computed on the page at that moment. Nothing is typed by hand.
- **R-3 What the result hash covers.** Everything except measured times. Run times differ between identical runs, so including them would break the comparison.
- **R-4 Banned math in `engine/`.** The JavaScript standard allows small differences in `Math.exp`, `log`, `sin`, `cos`, `pow`, `hypot` and the `**` operator, so banning only `Math.random` is not enough. The linter allows a short list of exact functions, such as `Math.sqrt` and `Math.floor`, and refuses the rest of `Math`. Clock reads are refused too. No comment can switch these rules off.

Still open: whether logic optimization and gate mapping count as core files everywhere in the plan (settle before M2), and the sign of clock skew in the slack formula (settle in M3).
