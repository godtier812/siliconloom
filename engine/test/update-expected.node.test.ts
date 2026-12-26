import { expect, test } from "vitest";
import { refusal } from "../../scripts/update-expected.ts";

const withReason = ["--reason", "a better method for exp"];

test("the update command runs only by hand and only with a reason", () => {
  expect(refusal(withReason, {})).toBeUndefined();
});

test.each(["CI", "GITHUB_ACTIONS", "VITEST"])("it refuses when %s is set", (variable) => {
  expect(refusal(withReason, { [variable]: "true" })).toMatch(/by hand/);
});

test.each([[[]], [["--reason"]], [["--reason", "  "]], [["because"]]])(
  "it refuses without a reason: %j",
  (args) => {
    expect(refusal(args, {})).toMatch(/--reason/);
  },
);
