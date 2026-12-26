# web

The website. So far it is one page, which shows a toy and no chip stage. The website calls the engine, and the engine never calls the website.

- `src/pages/index.astro`: the page's text and layout
- `src/toy/replay.ts`: works out what to show from the toy's recording and result
- `src/toy/playback.ts`: moves the time forward, without a clock of its own
- `src/toy/draw.ts`: draws the dots, the cloth and the woven hash
- `src/toy/page.ts`: connects all of this to the buttons, keys and pointer
- `src/fonts/`: two fonts with their licenses
- `test/`: `*.test.ts` files test single parts, and `page.spec.ts` drives the built page

Run `pnpm build` and then `pnpm preview` to open it, or `pnpm test:page` to test it.
