# web

The website. So far it is one page, which shows a toy and no chip stage. The website calls the engine, and the engine never calls the website.

- `src/pages/index.astro`: the page's text and layout
- `src/toy/replay.ts`: works out what to show from the toy's recording and result
- `src/toy/draw.ts`: draws the dots, the cloth and the woven hash
- `src/toy/page.ts`: the toy's page
- `src/player/player.ts`: connects any replay to buttons, keys, mouse, fingers and screen readers
- `src/player/playback.ts`: moves the time forward, without a clock of its own
- `src/player/track.ts`: spreads the steps of a recording over the timeline
- `src/chip/run.ts`: what a page will show about a chip at any moment, taken from its recording
- `src/chip/builder.ts`, `build.worker.ts` and `run-build.ts`: build a chip in the background. No page uses these yet
- `src/fonts/`: two fonts with their licenses
- `test/`: `*.test.ts` files test single parts, and `page.spec.ts` drives the built page

Run `pnpm build` and then `pnpm preview` to open it, or `pnpm test:page` to test it.
