# SiliconLoom

SiliconLoom is an open-source chip compiler for the browser, now in early development. The plan: type a small Verilog design, watch it become a chip layout, and replay every algorithm along the way.

**No chip stage works yet.** The project is at milestone M1, which builds the first chip. What works today is the foundation:

- **A toy page.** 200 dots move to a ring, and you can play, pause, step, or drag to any moment. The toy is not a chip stage. It only tests the tools that chip stages will share.
- **Those tools:** seeded random numbers, math functions, a hash that identifies a result, and a recording that can jump to any step.
- **The same results in four places.** The toy and the math functions match the same saved results in Node, Chromium, Firefox and WebKit. [Limits](docs/LIMITS.md) says what that does not cover, such as Safari itself.

[Status](docs/STATUS.md) lists everything that exists and what comes next.

## Open the toy page

You need [Node](https://nodejs.org) 26.15.1 or a later version 26, and [pnpm](https://pnpm.io/installation).

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm preview
```

Then open <http://localhost:4321> in your browser. Press Ctrl+C in the terminal to stop.

## Read more

- [Decisions and reasons](docs/DECISIONS.md)
- [Limits](docs/LIMITS.md)
- [Glossary](docs/GLOSSARY.md)
- [Credits](docs/CREDITS.md) for the work of others that this project uses

Created by Ashrith Repaka. Licensed under [Apache 2.0](LICENSE).
