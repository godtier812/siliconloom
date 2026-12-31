# Decisions

One entry per decision: the options, the choice and the reason. "OPEN" numbers refer to a list of open questions in the project plan, which is not part of this repo. Entries describe the choice. `STATUS.md` says what is built. D-26 to D-28 describe how the page behaves and list no options, because none were written down when they were settled.

## Decisions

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

### D-05 Where the code lives

- **Options:** a private GitHub repo, a public one, or local only.
- **Choice:** the existing private repo, `godtier812/siliconloom`. The first push needs the owner's approval. On December 27, 2026, the owner decided that the repo may become public at the end of M1, after one last question. It has been public since December 28, 2026.
- **Reason:** GitHub Actions can only be tested with a push.

### D-06 Toy algorithm for M0

- **Options:** settling dots, a random maze, or randomized quicksort.
- **Choice:** settling dots. Random dots move step by step toward a ring.
- **Reason:** it uses the random numbers and all four custom math functions, so a browser difference can show up in the result.

### D-07 Raw math outputs are compared too

- **Options:** compare only the toy's result, or also the math itself.
- **Choice:** also compare the raw 64-bit outputs of `exp`, `log`, `sin` and `cos` over a large fixed set of inputs, in Node and all three browsers. The outputs themselves are saved, not only a hash of them, so a failure shows which input differs.
- **Reason:** dot positions are rounded, and rounding can hide a difference in the last digits.

### D-08 Saved results change only on purpose

- **Options:** let the test tool refresh saved values, or use a separate command.
- **Choice:** a separate command that the owner runs, `pnpm expected:update --reason "..."`. Tests and GitHub Actions only read the files. Every change gets a line at the end of this page with its reason.
- **Reason:** a test that rewrites its own expected answer can never fail.

### D-09 Pinned tools

- **Options:** exact versions everywhere, or a range for people and exact versions for automation. For Node, 24 or 26.
- **Choice:**
  - *People who install the project:* any Node 26 from 26.15.1 up. The range is in `package.json`, and an install with any other version is refused.
  - *GitHub Actions:* exactly the version in `.github/node-version`, now 26.15.1. The workflow is `.github/workflows/checks.yml`.
  - *Everyone:* an exact pnpm version and a committed lockfile, which automation will never change.
- **Reason:** an exact Node version for everyone blocks people who installed a security update, which is the wrong thing to punish. Automation still needs one exact version, so that a red test means our code changed and not Node. A range is safe here because the engine avoids the math that may differ between versions, and tests compare its results.
- **Why 26.15.1:** Node 26 is the current long-term support line, and this was its newest release on December 25, 2026. It includes the security releases that 26.5.0 lacks.
- **History:** on December 25, 2026, this entry went from Node 24, to exactly 26.5.0, to the rule above.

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

### D-15 Random number generator

- **Options:** Philox4x32-10, Mersenne Twister, PCG32 or xoshiro128**.
- **Choice:** Philox4x32-10, by Salmon, Moraes, Dror and Shaw (2011). The seed is its key. Its counter holds the stream name and the block number.
- **Reason:** two independent sources publish reference outputs for it, the authors' Random123 library and the C++ standard draft. It needs only 32-bit integer math. For one seed, two streams can never share a block of output, because the scramble is one-to-one. That is a guarantee and not only a small chance.
- **Cost:** stream names are limited to 12 characters, and a stream repeats after 2^34 draws.

### D-16 Picking from a range

- **Options:** the remainder of a draw, or the remainder after throwing away the uneven part.
- **Choice:** throw away draws at or above the largest multiple of the range that fits in 2^32, then take the remainder.
- **Reason:** plain remainders favor small results. The effect is tiny for small ranges, but for a range of 3 x 2^30, half of the results land in the lowest third.

### D-17 Method for exp, log, sin and cos

- **Options:** fdlibm (Sun, 1993), a correctly rounded library such as CORE-MATH, or our own series.
- **Choice:** fdlibm, translated to TypeScript, with every constant written as exact bits.
- **Reason:** it is published, documented and widely used. It needs only basic arithmetic and bit operations, and its authors put the error below one unit in the last digit. A correctly rounded library would be more exact but much longer, and the engine needs repeatable results more than perfect ones.
- **Changes from the original:** sine and cosine accept angles from -524288 to 524288, which avoids a much longer method. Inputs without an ordinary answer throw an error instead of giving NaN or infinity, because in the engine they always mean an earlier mistake. Results of `exp` that are too small for a number are 0.

### D-18 What our math is tested against

- **Options:** Node's own Math functions, or a table from high-precision tools.
- **Choice:** a table of correct answers, saved with the script that makes it. The script works out each answer with two unrelated methods and stops if they disagree. It includes the worst inputs found by a search through eleven million random inputs per function.
- **Reason:** Node's functions give nearly the same results as fdlibm, including its rounding errors, so they cannot reveal a shared mistake.

### D-19 How a result becomes bytes

- **Options:** hash its JSON text, or define our own form in bytes.
- **Choice:** our own form, version 1. A format version comes first. Every value starts with a type tag, every list and text starts with its length, record fields are sorted by name, and the highest byte comes first. The top of `engine/src/core/hash.ts` lists every tag.
- **Reason:** different results must never turn into the same bytes. Without lengths, `["ab", "c"]` and `["a", "bc"]` would. JSON has a similar problem with numbers: it writes -0 as 0, and NaN as null.
- **-0 and 0 are different.** The promise is "the same down to the last byte", and their bits differ. If one browser gives 0 and another gives -0, they did not do the same calculation, and the hash should show it.
- **NaN is refused.** It has many bit patterns, and the JavaScript standard lets each browser pick one. In a result it always means an earlier mistake. The error names the place, such as `gates[1].x`.
- **Also refused:** anything without one clear form, such as missing values, functions, dates and class instances. Infinity is allowed.
- **Nothing is left out silently.** A list with extra fields, and a record with hidden fields or symbols as names, are refused. Otherwise two different values would get one hash. One case is not checked: extra fields on a number array such as `Int32Array`, because finding them means listing every position of a possibly huge array.
- **Cost:** any change to these rules changes every hash, so it needs a new version number.

### D-20 What the event log stores, and how damage is noticed

- **Options:** trust every log, check only its lengths, or check its lengths and a checksum.
- **Choice:** the state is a fixed number of 32-bit whole numbers. The log holds the events, a real copy of the state at regular intervals, and a hash of all of that as its checksum. The player checks the format, the lengths and the checksum once, when it opens the log. If anything is wrong, it throws an error and shows nothing.
- **Reason:** a wrong picture looks as believable as a right one, so damage must never reach the screen.
- **Cost:** opening a log reads all of it once. A checksum finds accidents, not forgery: someone who edits a log can also compute a new checksum.

### D-21 Snapshot spacing

- **Options:** a snapshot every 16, 64, 256, 1024 or 4096 events. Close snapshots take more memory, and distant ones make jumps longer. `pnpm log:measure` prints both.
- **Choice:** 1024 by default. Every log stores its own spacing, and the player only uses that one, so older logs still open if the default changes.
- **Reason:** with 1024, the snapshots are a small part of the log, and even the longest jump is far shorter than one screen frame.

### D-22 How the toy works

- **Options for moving:** always drift toward the ring, or try random moves and keep some of them by chance.
- **Choice:** dots only drift. Chance decides where they start and whose turn it is, never whether a move is kept. The toy stops after a fixed number of steps and never looks at a clock.
- **Reason:** keeping moves by chance is the heart of placement, which comes in M1. The toy leaves that to it.
- **Options for the hash:** only the final whole-number positions, or also the exact values from before rounding.
- **Choice:** both, as two hashes. The exact values are the start and the ring place of every dot, and every move before it is rounded.
- **Reason:** in a trial with one math function off by one unit in the last digit on every call, the final positions never changed, but the exact values did.
- **Limit:** if a single `log` result is off by that much, the square root after it hides the difference about half the time. The saved math results compare `log` directly (D-07).
- **Details:** the moves are hashed before they are added to a position, because adding a small number to a large one drops its last digits. The seed is not part of the hash. Otherwise two seeds would always give two hashes, even if the seed had no effect.

### D-23 How the tests run in browsers

- **Options:** a separate browser test that loads the engine and compares hashes, or the same test files in every place.
- **Choice:** the same test files, through Vitest's browser mode, with Playwright starting Chromium, Firefox and WebKit without a window. `pnpm test` runs all tests in Node. `pnpm test:browsers` runs them in the three browsers, except files named `*.node.test.ts`, which need Node itself.
- **Reason:** there is only one set of tests and saved results, so the places cannot drift apart. Two commands keep the quick check free of browsers.
- **Versions:** each Playwright version comes with one fixed version of each browser, so the exact version in `package.json` pins the browsers too.
- **If one browser differs:** the test names the first input that differs, with the saved and the actual bits. The engine gets fixed. The saved results do not change to make a browser pass (D-08).

### D-24 Look of the toy page (OPEN-17, first part decided)

- **Options:** look A, "Thread", where the timeline is a cloth that gets woven as time passes, or look B, "Layers", where four counters show how far the dots still have to go.
- **Choice:** look A with B's four counters. Short captions explain the cloth, the woven hash and the pink thread. Phones get thinner threads and large buttons.
- **Reason:** the cloth fits the name, and the counters say in plain numbers what is happening. Someone new should understand the page within 10 seconds.
- **Decided later:** the colors of chip layers, see D-44.

### D-25 How the page is built (OPEN-07, for the toy page only)

- **Options:** an interface framework, or none.
- **Choice:** Astro writes one finished HTML page, plus one script without an interface framework. The fonts are files in this repo, so the page loads nothing from other websites. Astro's usage reports are off in every command.
- **Reason:** the page has one picture, one bar and a few controls, so plain code can keep them in step. For the other pages of M1, see D-45.
- **Tests:** `pnpm test:page` builds the page and drives it in the three browsers with Playwright's own test runner, which is already part of the installed package.

### D-26 What the page shows

- **One meaning per color.** Blue, teal, green and gold always mean how far a dot still has to go: in the dots, their trails, the counters and the cloth. Look A first used two colors for dots that start inside and outside the ring, which would have clashed with the counters.
- **Limits of the four groups:** 25%, 10% and 2% of the ring's radius. With these, dots change groups all through the run.
- **The first run starts by itself** after a short wait and takes 8 seconds, so the page explains itself. Whoever asked their system for reduced motion sees the finished run instead, and Play then shows two still pictures per second.
- **The cloth shows the four counters over time**, and only for the past. In look A, a stitch had the color of the last dot that had a turn there. That looked like the counters but was something else, and the first caption for it was wrong for many stitches. So the cloth now is what it looks like.
- **The pink thread joins two dots only once both are close to the ring.** In look A it joined all dots from the start and hid them in the opening picture. Phones have no pink thread, because its short pieces looked like a mistake there.

### D-27 Keys, mouse and touch on the page

- **Keys** work only while the cloth or a button has the focus. Everywhere else, Space and the arrow keys still scroll the page.
- **Touch:** a finger moves the time after a tap, or once it has gone 8 pixels sideways. Up and down always scrolls the page.
- **Screen readers** get at most one update per second while the run plays.

### D-28 Where the page's numbers come from

- **Published counts** come from `bench/results.json`, written by `pnpm math:compare` together with the versions of Node and the browsers. A test fails if these are no longer the pinned versions.
- **The saved hashes** come from the same file that the engine tests use. The page runs the toy, computes its hashes and compares both of them with that file.
- **Everything else** is computed on the page at that moment. Every position comes from the recording. The place that each dot is heading for comes from the run's result, because the recording does not hold it.
- **Before the script has started**, or if it cannot start, the page shows no numbers of a run and says why.

### D-29 How GitHub Actions runs the checks

- **Options for the machine:** Linux, macOS or Windows, on GitHub's computers.
- **Choice:** Ubuntu 24.04 with an x64 processor. The project is developed on macOS with an ARM processor, so this adds a second system and a second kind of processor. It was also the cheapest choice while the repo was private.
- **Options for the layout:** one long job, or two jobs side by side.
- **Choice:** one job for the linter, the types, the format check, the Node tests and the site build, and one job for each of the three browsers. If one browser fails, the others still report. At first all browsers shared a job, but with the page tests of M1 it ran into its time limit.
- **Rights:** the checks may only read the repo. There are no secrets, and each job has a time limit. All outside actions are GitHub's own, and each is pinned to an exact commit, because a version name can be moved to other code later. Only the job that publishes has more rights (D-48).
- **Versions:** Node comes from `.github/node-version`, pnpm from `package.json`, and packages from the lockfile. The Ubuntu image and its system libraries are not pinned. GitHub updates them.
- **Saved results:** nothing in the workflow writes them. `pnpm expected:update` and `pnpm math:compare` refuse to run in automation, and each job fails if any file in the repo has changed.
- **If Linux gives a different result:** the engine gets fixed. The saved results do not change to make Linux pass (D-08).

### D-30 IDs, units and errors come in M1

- **Options:** write them in M0 before anything uses them, or in M1 together with the first chip data.
- **Choice:** M1. The plan puts these three parts into `engine/src/core` and does not say when.
- **Reason:** no code in M0 needs them, so nothing would show whether they are right.
- **Done** in M1: `types.ts` and `errors.ts` in `engine/src/core/`. An ID is a position in the design's list of gates or nets. The type checker refuses a gate ID where a net ID belongs, and tests check that it does.

### D-31 What the plan asks for and M0 does not have

- **`CITATION.cff`, `CONTRIBUTING.md` and an issue template:** left for when the repo may become public, because nobody can cite a private one or contribute to it. M1 added them.
- **A size budget for the event log:** M0 had none, because a useful limit needs the first log of a real stage. M1 sets one, see D-41.
- **A content security policy**, a list of what a page may load and run: planned for when a host is chosen (OPEN-08), because the host decides how it is set. GitHub Pages cannot send one (D-48), so it would have to stand in each page. That is not done. A test checks that the page loads nothing from other websites.

### D-32 Designs in M1 (OPEN-16, decided)

- **Options for the opening shot:** the 4-bit adder with 20 gates, or the 8 x 8 multiplier with 320.
- **Choice:** the multiplier in the opening shot, and the adder in the studio.
- **Reason:** the adder is small enough to follow gate by gate, but too small for a picture that fills the screen.

### D-33 Where the factory data comes from

- **Options:** type the numbers from the official files, or let a script read them.
- **Choice:** a script, `pnpm pdk:make`. It downloads eight files of the official library at one fixed commit, refuses any file whose SHA-256 has changed, and writes one small JSON file with only the parts this project uses. The engine checks that file again whenever it reads it.
- **Reason:** nobody has to trust numbers typed by hand, and anyone can repeat the steps.
- **Tests** need no network. They compare the data with tables that were worked out separately, find every landing point again in a second way, and run the script on a made-up library.

### D-34 One grid for all layers, and which vias

- **Grid:** all layers share the grid of li1, with lines 460 nm apart across and 340 nm up. The factory suggests lines for met3 and met4 that run halfway between those. This project moves them to the next shared line, so that vias on all layers line up. The suggested lines help routing programs and are not a rule: widths and gaps stay the same.
- **Options for the via between met2 and met3:** the standard one, `M2M3_PR`, or the official rotated one, `M2M3_PR_R`.
- **Choice:** the rotated one. Its met2 pad is 370 nm wide and 280 nm tall, instead of the other way around.
- **Reason:** the met2 pad of the via below is 320 nm tall. If the two belong to different nets and sit one grid step apart, half of each pad has to fit into 340 nm. With the standard via that needs 160 + 185 = 345 nm, so the two nets would touch. With the rotated one it needs 160 + 140 = 300 nm.

### D-35 How the first designs are stored

- **Options:** build them inside the engine, or read them from files.
- **Choice:** two files in `designs/`, `adder4.json` and `mult8.json`. They list ports and gates by name, and `pnpm designs:make` writes them.
- **Reason:** from M2 on, designs come from outside the engine, so it has to read and check them anyway.
- **What is refused:** unknown gates or pins, pins without a net, nets with no driver or with two, nets that nothing reads, names used twice, and gates that feed themselves through a loop. A net without a reader would need a wire that leads nowhere.

### D-36 Size of the chip and place of its ports

- **Density:** gates fill 55% of the rows, or less after rounding up. In trials before the project, 80% still worked for a multiplier and 90% failed. The router of this project also wired it at 90% and 95%, in a trial with three seeds. The 55% stay for now, because all saved chips depend on them.
- **Shape:** the fewest rows that make the chip at least as tall as it is wide. So it is roughly square.
- **Ports:** inputs along the top edge and outputs along the bottom, in the order of the design, spread evenly on met2. They do not move. Improving their order is left for later.
- **A chip with few gates and many ports** gets wider, so that every port has its own grid line.

### D-37 How the checker judges a chip

- **Options:** follow the routing step by step, or look only at the finished metal.
- **Choice:** only the finished metal. The checker gets the design, the floorplan, the places of the gates, the wires and the factory data. It draws every wire, pad, contact, pin and power rail as a rectangle with its own code, and then looks which of them touch. It never sees how a stage worked, and it does not read the recording.
- **Strict in both directions:** two nets that touch even at a corner are a short. Pieces of one net count as connected only if they share an area or an edge. A contact counts only if its whole square lies on the pin.
- **Power rails** count along whole rows, also where no gate stands, because those gaps get filled later.
- **Independence:** a test reads the imports of the checker's files. It allows only their own folder and the file with the plain data types.
- **Order of work:** the checker was written before the stages that it judges, and tested on a small fixed chip with known faults.
- **Not checked yet:** spacing between metal, and everything that needs an outside tool. The results list these as "not run".

### D-38 How gates are placed

- **Options:** simulated annealing, or treating gates as electric charges that push each other apart.
- **Choice:** annealing for M1. The charges are planned for M3.
- **What it makes small:** the wire estimate. For each net, this is half the way around the box that holds its pins and ports. A pin counts with the middle of the box around its landing points. Counting from the middle of the gate would be simpler, but it cannot tell a flipped gate from an upright one.
- **Moves:** a gate goes into free space, or two gates of the same width swap places. Only the nets of these gates are counted again. All lengths are whole nanometers, so the running total never drifts away from the true one, and a test recounts it after every kept move.
- **Settings:** 4,000 tried moves per gate in 200 steps. The temperature falls from 20 µm to 40 nm, and the reach of a move shrinks along with it. The number of moves is fixed, so the time that a computer needs never changes the result.
- **Limits set before the work began,** for the adder with seeds 1 to 100: a median of at most 215 µm, and no seed above 245 µm. A test enforces them.

### D-39 How wires are drawn

- **Choice:** each net grows like a tree. A* finds the cheapest path from the whole tree to the closest pin that is still missing. Nets may share a place at first. After each round, shared places get more expensive, and only the nets in conflict are routed again. Short nets go first, and ties are decided by ID.
- **Prices:** a step costs its length. A via costs as much as 800 nm of wire between met1 and met2, and 1,200 nm further up, because it takes space on two layers.
- **Both kinds of extra cost are needed.** The price for sharing grows from round to round, which saves rounds. The memory of earlier conflicts is what makes the search end: without it, two nets of the multiplier with seed 13 block each other forever. That seed is now one of the tests.
- **Tried and left out:** keeping the only landing point of a pin free for its own net from the start. Routes, vias and rounds stayed about the same, so the rule was not worth its code.
- **No random numbers:** the same places always give the same wires.
- **When it cannot be done:** after 60 rounds the router stops with an error that names the nets still in conflict. It never looks at a clock.

### D-40 What a build returns, and what its hash covers

- **One function runs all stages:** read, floorplan, place, route, check, signals. It calls a function of the caller after each stage. The engine knows no clock, so whoever wants to measure times or show progress does it there.
- **The hash covers** the name of the design, the floorplan, the place of every gate, all metal, the outcome of every check, and the numbers about the chip.
- **It leaves out** the seed, the recording, and the wording of the checks. Two seeds should only give two hashes if they give two chips, and a better sentence is no other chip.
- **Metal has one fixed form.** Wires that continue each other are joined and everything is sorted, so the hash does not depend on the order in which the router drew the pieces.
- **Saved hashes:** the adder with seeds 1 to 100, and the multiplier with the seed that the opening shot shows.
- **The seed of the opening shot** is 3, the first one whose multiplier passes every check and uses all four metal layers.

### D-41 What the recording of a build holds

- **State:** the site and row of every gate, the last piece of metal of every net, the value of every net, and a few counters.
- **Events:** each gate that is put down, every kept move with the new wire estimate, every temperature, every routing round, every net that is ripped up, every straight piece of a path and every via in the order in which the path grows, the number of conflicts, and every signal that changes.
- **Options for metal:** keep the net of every grid point in the state, or link the pieces.
- **Choice:** links. Each piece names the piece before it, so a viewer walks back from the last piece of a net to the first. The multiplier has more than 100,000 grid points, and copying them into every snapshot would make the recording huge.
- **Size budget for M1:** 200 KB for the adder and 1 MB for the multiplier, before compression. A test enforces both.
- **Limit:** signals have no delays yet. They are recorded by logic level, as if every gate took equally long. Real delays are planned for M3.

### D-42 Numbers in documents

- **Options:** type them and check them by eye, write them into the documents with a script, or compare them in a test.
- **Choice:** a test. In front of each number stands a note that readers do not see. It names the place in `bench/results.json` or the constant in the source code. The test compares the two, and refuses every number without a note, apart from a short list of names and definitions.
- **Reason:** a script that writes into documents could change a sentence nobody looks at. A failing test makes someone read it.

### D-43 Values of a chip with a cut wire

- **Options:** give a pin that no wire reaches the value 0, or call it unknown.
- **Choice:** unknown. A gate still gives 0 or 1 if its output is the same whatever its unknown inputs are. Otherwise its output is unknown too.
- **Reason:** such a pin could read either value. An invented 0 would look like a real result.
- **Limit:** if one unknown value reaches a gate on two ways that cancel out, the result still counts as unknown. That is careful rather than exact.

### D-44 Look of the chip pages and the opening shot (OPEN-17, decided)

The owner chose from still pictures of real builds on December 27, 2026.

- **Options for the pages:** "Thread", where wires are threads that pass over and under each other, gates are stitched patches, and the timeline is a cloth woven from the run. Or "Plan", with exact see-through rectangles, rulers and curves, like the tools of chip designers.
- **Choice:** Thread. It goes on from the toy page (D-24).
- **Options for the opening shot:** "Loom", with the metal layers pulled apart and the whole chip in view. Or "City", a low flight over the chip with its layers close together.
- **Choice:** Loom, starting low like City and then pulling back.
- **Options for the layer colors:** blue, red, green and gold from the plan. Or blue, vermilion, gold and ice.
- **Choice:** the second set. People with red-green color blindness can hardly tell the green and the gold of the first set apart, and its red is almost the pink of the toy page.
- **Asked for as well:** little glow in the opening shot, so that its colors match the studio. Text and chip never overlap, also on phones. No wire covers the name of a gate.

### D-45 How the studio page works (OPEN-06 and OPEN-07, decided for M1)

- **Drawing (OPEN-06):** SVG, a canvas or WebGL. The choice is a canvas, as on the toy page. One picture of the adder takes a few milliseconds, so it is drawn anew for every frame.
- **Interface framework (OPEN-07):** none, as on the toy page. Both pages share one player for buttons, keys, mouse, fingers and screen readers.
- **Building** happens in a worker, so the page never freezes. A new build gives up the one before it. If the worker crashes, the page names the stage that was running and offers a report to copy. It holds the design, the seed, the error and the browser's name, and nothing is sent anywhere.
- **Timeline:** every stage has a part of the timeline of its own, because placing has thousands of steps and routing only hundreds. A step always looks the same, whether it was played, dragged or jumped to.
- **Cloth:** its stitches mean something else in each stage, and a caption says what: the wire estimate, the wires on each layer with the conflicts, the checks, and the values of the nets.
- **Loose threads** show nets that have no wire yet, so a visitor sees what a good placement makes shorter. They follow the gates and the recording.
- **Names of gates** keep one place for the whole run, where no wire of the finished chip runs. For a few gates no such place exists. Then the name lies on a tag on top of the wire. On very small screens the names are left out, and the weave of each patch still tells its kind.
- **Times** are shown in whole milliseconds, because browsers round their clocks.

### D-46 How the other pages get their contents

- **Nothing is written down twice.** `/results/` is made from `bench/results.json`, `/licenses/` from the license files, and the code on `/algorithms/placement/` is cut out of the source file. All of that happens when the site is built. If a part cannot be found, the build stops. The limits and the credits had pages as well, until M1.5 (D-49).
- **Still pictures** of finished chips are SVG, made by the real engine when the site is built. So they show without JavaScript. The build also stops if such a chip differs from the saved one.
- **The start page** has the multiplier as a still picture for everyone who cannot see the 3D scene (D-47). Since M1.5, a small picture of a real chip also leads to each other page. All of them are made when the site is built.
- **The lesson** keeps one picture in view, and its five steps change what the picture shows. Each step has an address, so links and the Back button work. Without JavaScript, all steps can be read one after the other.
- **Taking out a via** in the lesson uses the independent checker and the simulator, not a list of prepared answers. Values that nobody can know are shown as unknown.
- **Code** is shown in the font of the device. In B612 Mono, a dot stands so far left that file names seem to have gaps.

### D-47 How the opening shot works (OPEN-05, decided)

- **3D library (OPEN-05):** Three.js at an exact version, or something lighter. The choice is Three.js, because it is mature and well documented. It loads after the page itself, so nobody has to wait for it.
- **Everything that moves comes from the recording.** While the site is built, a script writes a file with all pieces of metal that were ever drawn, all conflicts, all changes of values, and the places of the gates at some temperatures. The page only turns steps into seconds. Tests read the recording a second time and compare it with this file at many moments, and with the pixels of the drawn picture.
- **A soft glow that lies behind the wires.** In the first sketch, a strong glow lay on top of everything, and red turned pink. After that, the shot had no glow at all for a while. On December 28, 2026, the owner compared pictures of both and chose a soft one.
  - The wires light up only the floor and the gates, and the metal is drawn afterwards. So each wire has exactly the color from the style sheet, as in the studio. Only when a value arrives does a net light up for a moment.
  - Where the light of two layers meets, only the stronger one shows, as far as it is ahead. Red and blue light together would be pink.
  - The glow is about as strong as it can be. An older test counts strongly colored pixels as metal, and at a third more light it fails.
- **The chip and the words have their own parts of the page.** So they cannot overlap, whatever the size of the screen and however the chip is turned.
- **Loose threads** show the connections that still need a wire, as in the studio. Without them, the first seconds were dark and empty.
- **Without 3D,** a still picture of the same chip shows. The same happens if the data or the script cannot be loaded, or if the graphics card drops the picture. For people who asked for less motion, the shot starts with the finished chip.
- **Speed:** it only draws while something moves and somebody can see it, and only the metal that exists by then. If the pictures come too slowly, they get fewer pixels, and then no glow until the last picture.
- **Phones in low-power mode** show 30 pictures per second instead of 60, however little there is to draw. The shot used to take that for a slow computer and got blurry. Now it first measures how fast pictures come while nothing is drawn, and compares with that. Two other ways were left out: asking for the battery, because not every browser tells, and trying fewer pixels first, because a visitor would see it.
- **Size budgets, kept by a test:** 200 KB for the page before the 3D part, 300 KB for the data, and 200 KB for the 3D part itself. All of them compressed.

### D-48 How the website is published (OPEN-08, decided)

- **Options for the host:** GitHub Pages, or another host for static files. The choice is GitHub Pages. It is free for a public repo, and the code is there already.
- **Options for the way:** GitHub publishes by itself after the checks, or a person publishes by hand. On December 28, 2026, the owner chose the first.
- **When:** only from `main`, and only after every check has passed. The last job in `checks.yml` does it.
- **What:** the first job builds the site once. The three browsers test that build, and the last job hands over the same files. It builds nothing itself.
- **Rights:** this one job may write to GitHub Pages and prove to it where the files come from. Everything else still only reads the repo, and nothing uses a secret. A test checks these rules, and it refuses a second job that publishes.
- **Price:** the browsers wait until the first job has passed. So if the linter finds something, they do not start.
- **Address:** <https://godtier812.github.io/siliconloom/>, live since December 28, 2026.

### D-49 What leaves the website in M1.5

The site felt like plain reading, so the owner asked for pages that explain themselves with pictures and motion.

- **The page about limits.** [LIMITS.md](LIMITS.md) stays in the repo, and so does the table in the README.
- **The credits on `/about/`.** [CREDITS.md](CREDITS.md) stays in the repo. One small link in the footer leads to `/licenses/`, which holds the full text of every license that the site itself needs: two fonts, Three.js, the SKY130 data, the borrowed math and the constants of the random numbers. A test compares each text with its file.
- **Rows and tables that say "not measured yet"** (D-52).
- **The row "Not built yet" in the studio.** The stages that are still missing show on `/about/` instead, on the road from code to a finished chip, marked as planned. In the studio, one short line stays: these chips cannot be manufactured yet.

### D-50 Showing before telling

- **The rule for every page:** each part starts with a picture, an animation or something to try, and shows about 40 words at most. A test counts the words of every part and measures what comes first, on a desktop screen and on a phone.
- **Longer texts** open on click, with the browser's own element for that. So they work with the keyboard and without JavaScript.
- **Upright phones** show the picture above the words, and phones held sideways show both next to each other. One media query decides that for scripts and style sheets, and a test compares them.
- **On phones, the chip of the start page** comes right after the name, and the words follow below it.
- **What must not hide:** a fault. If a check fails, the studio opens the list of findings by itself.
- **No claims about "every browser".** The site names the ones that were tested.
- **An address can name a seed,** such as `/studio/?seed=17`, so that other pages can open a certain chip there.

### D-51 How the page about placement tells its story

The owner chose from sketches on December 28, 2026: the chip fills the window, and a camera zooms in on what is being explained.

- **One picture, five steps:** the random start, the box around a net, two real moves, the cooling, and the result next to the start. The chip and the texts have fixed places of their own on the screen, and only empty marks scroll. So the chip cannot slide under the menu or under a text, on any screen. A test scrolls through the page on four screens and looks for overlaps.
- **Everything comes from the recording** of a build on the visitor's device, and the page asks for another seed on demand. Tests read the recording a second time and compare all numbers, the places of the gates in the picture, and both halves of the last one.
- **Which two moves show why bad ones are kept.** In the sketch, a bad move was followed by a good one, but the good one would have helped just as much alone. Now the page looks for two swaps in a row that only help together: each one alone makes the wires longer. Of all such pairs while the chip is hot, it takes the clearest one. Seeds 1 to 100 all have one.
- **What was left out:** the replay step by step with its timeline, speed and seed box. The studio has all of that. Moves that the placer turned down do not show, because the recording does not hold them.
- **The thermometer** only shows in the two steps that use it.
- **Without JavaScript,** or if the engine cannot start, the same five steps stand one below the other, with still pictures of the same chip.
- **The place is kept.** While its script starts, the page is much shorter, so a browser cannot scroll back after a reload. The page remembers the place in the storage of the tab, which the browser forgets when the tab is closed.

### D-52 How the results page shows its numbers

The owner chose from sketches on December 28, 2026: the chips themselves become the charts.

- **A wall of 100 adders,** seeds 1 to 100, built on the visitor's device by up to four workers. While the page scrolls, the same chips line up as a histogram, then turn into threads that compare the random start with the result. The last step shows the multiplier next to the adder, at the same scale. A click opens a chip, which builds itself again.
- **What a chip hands to the page** is small: its numbers, its gates and its wires. The recording stays in the worker, because 100 of them would need a lot of memory. An opened chip is built once more, with its recording.
- **Words about the check** say what it looks for: shorts and torn nets, but not the spacing that the factory demands. If a chip has a fault, the counter, the title and a cross on the chip say so. A test plants such faults.
- **"The same as the saved chips"** is counted live, by comparing 100 hashes. So the page speaks about the visitor's own browser instead of all browsers.
- **Tables open on click.** They still come from `bench/results.json`, and tests compare every number and every label. Rows for what nobody has measured are gone. If a script writes such a number into the file one day, the site does not build until the page has a place for it.
- **A column of the histogram** stands for 1.5 µm of wire. Of five widths that were tried, this one gives the chips the most room.

### D-53 How the page about the project looks

The owner chose from sketches on December 28, 2026: the animation of one of them, and the road of the other.

- **"It looks woven. It's stacked."** The wires of a real adder, built on the visitor's device, are pulled in like threads. Then the chip tilts, and its layers show as floors that are pulled apart. After that, the visitor can turn it. It plays once, can be skipped, and stops as soon as nobody sees it.
- **A flat drawing** instead of the 3D library of the start page, because lines on floors need nothing more. The page stays small, and it also works where 3D is switched off.
- **The road from code to a finished chip** has eleven steps. The six that work have a picture, and each picture is a moment of the same real build. The five others are small dashed dots marked "planned". A step gets its picture once it works.
- **The picture of the check** shows what the check looks at: the metal alone, with a ring around every pin that it reaches. In the sketch it looked like the picture of the finished wires. If the check had found a fault, the site would not build.

## How unclear parts of the plan are read

- **R-1 M0 finish line.** The plan states it twice. The stricter version counts: the same hash in Node and three browsers, not only the same result twice.
- **R-2 Numbers on the site.** Published results come from `bench/results.json`. Live counters are computed on the page at that moment. Nothing is typed by hand.
- **R-3 What the result hash covers.** Everything except measured times. Run times differ between identical runs, so including them would break the comparison.
- **R-4 Banned math and other bans in `engine/`.** The JavaScript standard allows small differences in `Math.exp`, `log`, `sin`, `cos`, `pow`, `hypot` and the `**` operator, so banning only `Math.random` is not enough. The built-in `exp`, `log`, `sin` and `cos` do differ in the places we test: `pnpm math:compare` counts how often. The linter allows a short list of exact functions, such as `Math.sqrt` and `Math.floor`, and refuses the rest of `Math`. Clock reads are refused too, and so are functions that depend on the language of the computer, such as `localeCompare`, and `eval`, which could hide any of these. The engine may import only its own files, because the rules cover nothing else. No comment can switch these rules off.

Still open: the sign of clock skew in the slack formula (settle in M3).

## Changes to saved results

`pnpm expected:update` adds a line here whenever the files in `engine/test/expected/` change. This section stays last in the file.

| Date | New or changed results | Reason |
| --- | --- | --- |
| 2026-12-25 | exp: 10895 of 10895, log: 10904 of 10904, sin: 11026 of 11026, cos: 11026 of 11026 | First version, saved when the four functions were written (M0 step 4) |
| 2026-12-25 | toy: 6 of 6 seeds | First version of the settling dots toy (M0 step 6) |
| 2026-12-27 | adder4: 100 of 100 seeds, mult8: 1 of 1 seeds | First chip: adder4 for seeds 1 to 100, and mult8 for the opening shot |
