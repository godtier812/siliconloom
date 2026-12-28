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
- `src/fonts/`: two fonts with their licenses
- `test/`: `*.test.ts` files test single parts, and `*.spec.ts` files drive the built pages

Run `pnpm build` and then `pnpm preview` to open it, or `pnpm test:page` to test it.
