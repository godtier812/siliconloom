# Credits

Work of others that this project uses: where it comes from, its license, and how it is used.

| What | Source | How it is used |
| --- | --- | --- |
| Philox4x32-10 random number generator | J. K. Salmon, M. A. Moraes, R. O. Dror and D. E. Shaw, "Parallel Random Numbers: As Easy as 1, 2, 3" (SC11, 2011) | The published method, in `random.ts` |
| Philox constants and three reference outputs | [Random123](https://github.com/DEShawResearch/random123), copyright 2010-2012, D. E. Shaw Research, [BSD 3-clause license](https://github.com/godtier812/siliconloom/blob/main/docs/licenses/random123.txt) | In `random.ts` and its tests |
| One more Philox reference output | [C++ standard draft](https://github.com/cplusplus/draft), section on predefined random number engines | In the tests |
| `exp`, `log`, `sin` and `cos` | [fdlibm](https://netlib.org/fdlibm), copyright 1993 and 2004, Sun Microsystems, Inc. Freely usable if its notice is kept | Translated to TypeScript in `math.ts`, which carries both notices. The page's script keeps them too |
| A simpler last step for `cos` | [FreeBSD's copy of fdlibm](https://github.com/freebsd/freebsd-src/blob/main/lib/msun/src/k_cos.c), same Sun notice | In `math.ts` |
| SHA-256 | [FIPS 180-4](https://csrc.nist.gov/pubs/fips/180-4/upd1/final), Secure Hash Standard, NIST | The published method, in `hash.ts` |
| SHA-256 test values | NIST's [Cryptographic Algorithm Validation Program](https://csrc.nist.gov/projects/cryptographic-algorithm-validation-program/secure-hashing), and the test program in [RFC 6234](https://www.rfc-editor.org/info/rfc6234) | In the tests |
| A round random cloud from `log`, `cos` and `sin` | G. E. P. Box and M. E. Muller, ["A Note on the Generation of Random Normal Deviates"](https://doi.org/10.1214/aoms/1177706645) (1958) | The published method, in the toy |
| Correct answers for the math tests | Made with [mpmath](https://mpmath.org) 1.4.1 and Python's `decimal`. Worst inputs found with MPFR 4.2.2 | Only the numbers they produced |
| Simulated annealing, for placing gates | S. Kirkpatrick, C. D. Gelatt and M. P. Vecchi, ["Optimization by Simulated Annealing"](https://doi.org/10.1126/science.220.4598.671), Science 220 (1983) | The published method, in `engine/src/place/` |
| A* path search, for wires | P. E. Hart, N. J. Nilsson and B. Raphael, ["A Formal Basis for the Heuristic Determination of Minimum Cost Paths"](https://doi.org/10.1109/TSSC.1968.300136), IEEE Transactions on Systems Science and Cybernetics 4 (1968) | The published method, in `engine/src/route/search.ts` |
| Settling conflicts between wires by raising prices | L. McMurchie and C. Ebeling, ["PathFinder: A Negotiation-Based Performance-Driven Router for FPGAs"](https://doi.org/10.1145/201310.201328) (FPGA 1995) | The published idea, in `engine/src/route/route.ts` |
| A pattern of dots that makes steps between colors look soft | B. E. Bayer, "An Optimum Method for Two-Level Rendition of Continuous-Tone Pictures" (IEEE International Conference on Communications, 1973) | The published pattern, in `scripts/make-pictures.ts` |
| SKY130 factory data: three gates, four metal layers and four vias | [sky130_fd_sc_hd](https://github.com/google/skywater-pdk-libs-sky130_fd_sc_hd), copyright 2020 The SkyWater PDK Authors, Apache License 2.0 | Trimmed and rearranged by `scripts/make-sky130.ts` into `pdk/sky130/sky130.json`, which names the exact files. The license lies next to it, and the [licenses page](https://godtier812.github.io/siliconloom/licenses/) of the website holds a copy |
| Three.js, for the 3D view on the start page | [Three.js](https://github.com/mrdoob/three.js) 0.188.0, copyright 2010-2026 three.js authors, MIT License | Unchanged, from the npm package `three`. The published script keeps its notice, and the licenses page holds its full license |
| Jost font, for all ordinary text | [Jost](https://github.com/indestructible-type), copyright 2020 The Jost Project Authors, SIL Open Font License 1.1 | Unchanged file from the npm package `@fontsource-variable/jost` 5.2.7, in `web/src/fonts/jost` with its license |
| B612 Mono font, for hashes | [B612](https://github.com/polarsys/b612), copyright 2012 The B612 Project Authors, SIL Open Font License 1.1 | Unchanged file from the npm package `@fontsource/b612-mono` 5.3.1, in `web/src/fonts/b612-mono` with its license |

## Tools

These programs help to build, test and show the project: TypeScript, Astro, Vite, Vitest, Playwright, ESLint, Prettier and gifenc, which writes the moving picture in the README. None of their code is in this repo. `package.json` and `web/package.json` name their exact versions.
