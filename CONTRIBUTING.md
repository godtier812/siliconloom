# Contributing

Thank you for your interest. SiliconLoom is in early development, and one milestone is worked on at a time. [docs/STATUS.md](docs/STATUS.md) says which one. Reports of bugs and of wrong statements help most.

## Report a problem

Open an issue. For a chip that came out wrong, name the design and the seed. The same seed gives the same chip in Node, Chromium, Firefox and WebKit, so that is usually enough to repeat it.

## Try a change

You need Node 26.15.1 or a later 26, and pnpm.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm test
```

`pnpm check` runs the linter, the type checker and the format check. For the browser tests, run `pnpm exec playwright install --only-shell chromium firefox webkit` once. After that, `pnpm test:browsers` runs the same tests in three browsers, and `pnpm test:page` tests the website.

## Rules for the code

- Every change comes with a test that fails without it.
- The engine never touches the page, reads no clock, and uses no built-in math function that may differ between browsers. The linter checks this.
- The checker in `engine/src/verify` shares no code with the stages it judges.
- Files in `engine/test/expected` change only on purpose. If your change alters a chip, say so in the pull request and leave these files alone.
- Numbers in documents and on the website come from files that scripts write.
- New terms go into [docs/GLOSSARY.md](docs/GLOSSARY.md), and borrowed work into [docs/CREDITS.md](docs/CREDITS.md) with its license.

By contributing, you agree that your work is published under the [Apache 2.0 license](LICENSE).
