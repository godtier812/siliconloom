# Changelog

What changed in each release. Nothing has been released yet.

## Unreleased

- Add the folder plan, working rules and project documents.
- Add pinned tools, strict type checking, and lint rules that keep engine results repeatable.
- Add seeded random numbers with a separate stream for each stage.
- Add `exp`, `log`, `sin` and `cos` built from basic arithmetic, a table of correct answers, and saved raw results.
- Add a hash for results: SHA-256 over one exact form in bytes.
- Add an event log with a snapshot every 1024 events by default. It can jump to any time, and it refuses damaged recordings.
- Add a toy algorithm, settling dots, that uses all of these together. It is not a chip stage.
- Run the engine tests in Chromium, Firefox and WebKit too, against the same saved results.
- Add a command that counts how often the built-in math functions differ between Node and those browsers, and saves the counts in `bench/results.json`.
- Add a page that shows the toy: play, pause, step, drag to any step, speed, seed, and whether its hash matches the saved result.
- Add a GitHub Actions workflow that runs every check and test on each push, on Ubuntu 24.04.
