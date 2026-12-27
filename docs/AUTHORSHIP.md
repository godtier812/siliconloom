# Authorship

Who wrote what, and how AI was used.

## M0 in short

**AI wrote all the code of M0.** Claude Code (Claude Opus 5.6) wrote the engine, the page, the tests, the scripts, the tool settings and these documents. The owner has not written any code yet.

The owner set the plan and the rules, made the decisions listed at the top of [DECISIONS.md](DECISIONS.md), chose the page's look, and approved each step. The owner also ran the command that saved the expected results, and tried the page by hand in Safari, in Chrome and on a phone.

Git names the owner as the author of every commit, because Claude Code commits from the owner's computer. That does not show who wrote the code. The last line of a commit message does: it names the AI in every commit except the first, in which GitHub added the license.

## Core files

| Core file | Status | Planned author |
| --- | --- | --- |
| Placement | Not started | Owner |
| Routing | Not started | Owner |
| Logic optimization | Not started | Owner |
| Gate mapping | Not started | Owner |
| Timing | Not started | Owner |

For these files, AI will provide typed stubs, tests and hints. This table will name the real author of each file once it exists.

## Everything else so far

| Part | Written by |
| --- | --- |
| `LICENSE` | Apache 2.0 text, added by GitHub |
| Folder plan, working rules and documents | Claude Code (Claude Opus 5.6), following the owner's plan and decisions |
| Tool settings, the GitHub Actions workflow and the tests that guard them and the engine | Claude Code (Claude Opus 5.6) |
| The page in `web/`, its design and its tests. The owner chose the look from two sketches | Claude Code (Claude Opus 5.6) |
| `random.ts`, `math.ts`, `hash.ts` and `eventlog.ts` in `engine/src/core`, the toy in `engine/src/toy`, their tests and the scripts | Claude Code (Claude Opus 5.6) |
| The numbers in `engine/test/expected/` and `bench/results.json` | The project's own scripts. Only the owner runs the command that saves the expected results |

## Borrowed work

| What | Source | How it is used |
| --- | --- | --- |
| Philox4x32-10 random number generator | J. K. Salmon, M. A. Moraes, R. O. Dror and D. E. Shaw, "Parallel Random Numbers: As Easy as 1, 2, 3" (SC11, 2011) | Our own code for the published method |
| Philox constants and three reference outputs | [Random123](https://github.com/DEShawResearch/random123), copyright 2010-2012, D. E. Shaw Research, BSD 3-clause license | In `random.ts` and its tests |
| One more Philox reference output | [C++ standard draft](https://github.com/cplusplus/draft), section on predefined random number engines | In the tests |
| `exp`, `log`, `sin` and `cos` | [fdlibm](https://netlib.org/fdlibm), copyright 1993 and 2004, Sun Microsystems, Inc. Freely usable if its notice is kept | Translated to TypeScript in `math.ts`, which carries both notices. The page's script keeps them too |
| A simpler last step for `cos` | [FreeBSD's copy of fdlibm](https://github.com/freebsd/freebsd-src/blob/main/lib/msun/src/k_cos.c), same Sun notice | In `math.ts` |
| SHA-256 | [FIPS 180-4](https://csrc.nist.gov/pubs/fips/180-4/upd1/final), Secure Hash Standard, NIST | Our own code for the published method, in `hash.ts` |
| SHA-256 test values | NIST's [Cryptographic Algorithm Validation Program](https://csrc.nist.gov/projects/cryptographic-algorithm-validation-program/secure-hashing), and the test program in [RFC 6234](https://www.rfc-editor.org/info/rfc6234) | In the tests |
| A round random cloud from `log`, `cos` and `sin` | G. E. P. Box and M. E. Muller, ["A Note on the Generation of Random Normal Deviates"](https://doi.org/10.1214/aoms/1177706645) (1958) | Our own code for the published method, in the toy |
| Correct answers for the math tests | Made with [mpmath](https://mpmath.org) 1.4.1 and Python's `decimal`. Worst inputs found with MPFR 4.2.2 | Only the numbers they produced |
| Jost font, for all ordinary text | [Jost](https://github.com/indestructible-type), copyright 2020 The Jost Project Authors, SIL Open Font License 1.1 | Unchanged file from the npm package `@fontsource-variable/jost` 5.2.7, in `web/src/fonts/jost` with its license |
| B612 Mono font, for hashes and code | [B612](https://github.com/polarsys/b612), copyright 2012 The B612 Project Authors, SIL Open Font License 1.1 | Unchanged file from the npm package `@fontsource/b612-mono` 5.3.1, in `web/src/fonts/b612-mono` with its license |
