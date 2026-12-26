import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

/**
 * Math that the JavaScript standard defines exactly. Everything else on Math, such as exp or sin,
 * may differ in its last digits between browsers, so the engine may not use it.
 */
const exactMath = [
  "abs",
  "ceil",
  "clz32",
  "floor",
  "fround",
  "imul",
  "max",
  "min",
  "round",
  "sign",
  "sqrt",
  "trunc",
  "E",
  "LN10",
  "LN2",
  "LOG10E",
  "LOG2E",
  "PI",
  "SQRT1_2",
  "SQRT2",
];

const noRandom =
  "Math.random gives different numbers on every run. engine/ needs a seeded random stream, so that the same seed gives the same chip.";
const noInexactMath =
  "Browsers may disagree on the last digits of this function. engine/ needs repeatable math built from + - * /.";
const noPower =
  "Browsers may disagree on the last digits of **. In engine/, multiply instead: x * x.";
const noHiddenMath =
  "In engine/, write Math.name directly. Renaming, unpacking or indexing Math hides which function is used.";
const noClock = "engine/ may not read the clock. Time must never affect a result.";
const noGlobalThis = "In engine/, globalThis would be a way around the other bans.";

const mathCall = "MemberExpression[object.name='Math']";

export default defineConfig(
  globalIgnores(["private/", "**/dist/", "**/.astro/", "coverage/"]),
  js.configs.recommended,
  {
    files: ["**/*.ts"],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  {
    // Same seed, same chip: these bans apply to the engine's own code, not to its tests.
    files: ["engine/src/**/*.ts"],
    linterOptions: { noInlineConfig: true }, // no comment can switch a ban off
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: `${mathCall}[computed=false][property.name='random']`, message: noRandom },
        {
          selector: `${mathCall}[computed=false]:not([property.name=/^(random|${exactMath.join("|")})$/])`,
          message: noInexactMath,
        },
        { selector: `${mathCall}[computed=true]`, message: noHiddenMath },
        { selector: ":not(MemberExpression) > Identifier[name='Math']", message: noHiddenMath },
        { selector: "BinaryExpression[operator='**']", message: noPower },
        { selector: "AssignmentExpression[operator='**=']", message: noPower },
      ],
      "no-restricted-globals": [
        "error",
        { name: "Date", message: noClock },
        { name: "performance", message: noClock },
        { name: "globalThis", message: noGlobalThis },
      ],
    },
  },
);
