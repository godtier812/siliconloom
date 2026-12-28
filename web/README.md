# web

The website. It calls the engine, and the engine never calls the website.

- `src/pages/`: the text and layout of each page
- `src/layouts/` and `src/components/`: the parts that several pages share, such as the menu and the controls
- `src/styles/`: `site.css` for all pages, `player.css` for pages with a replay, and one file per page
- `src/toy/replay.ts`: works out what to show from the toy's recording and result
- `src/toy/draw.ts`: draws the dots and their cloth
- `src/toy/page.ts`: the toy's page
- `src/player/player.ts`: connects any replay to buttons, keys, mouse, fingers and screen readers
- `src/player/playback.ts`: moves the time forward, without a clock of its own
- `src/player/track.ts`: spreads the steps of a recording over the timeline
- `src/chip/studio.ts`: the studio's page
- `src/chip/run.ts`: what a page shows about a chip at any moment, taken from its recording
- `src/chip/draw.ts`, `names.ts` and `cloth.ts`: draw the chip, find places for the names of its gates, and weave its timeline
- `src/chip/builder.ts`, `build.worker.ts` and `run-build.ts`: build a chip in the background
- `src/chip/shown.ts` and `still.ts`: build a chip while the site is built, and draw it as a still picture
- `src/opening/`: the opening shot on the start page. `data.ts` makes its data while the site is built, `model.ts` says what shows at any time, `camera.ts` says from where, `scene.ts`, `glow.ts` and `shaders.ts` draw it, `pace.ts` notices slow computers, and `show.ts` and `start.ts` connect it to the page
- `src/learn/`: the first lesson. `lesson.ts` works out what happens without a via, and `page.ts` connects it to the page
- `src/algorithms/`: the page about placement, and `code.ts`, which cuts real code out of the engine's files
- `src/results/format.ts`: turns the numbers of `bench/results.json` into text
- `src/fonts/`: two fonts with their licenses
- `test/`: `*.test.ts` files test single parts, and `*.spec.ts` files drive the built pages

Run `pnpm build` and then `pnpm preview` to open it, or `pnpm test:page` to test it.
