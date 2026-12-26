import { playwright } from "@vitest/browser-playwright";
import { configDefaults, defineConfig } from "vitest/config";

const include = ["engine/test/**/*.test.ts", "web/test/**/*.test.ts"];

// The same tests run in four places. Only the ones that need Node itself stay out of the browsers.
export default defineConfig({
  test: {
    projects: [
      { test: { name: "node", include } },
      {
        test: {
          name: "browsers",
          include,
          exclude: [...configDefaults.exclude, "**/*.node.test.ts"],
          browser: {
            enabled: true,
            headless: true,
            screenshotFailures: false,
            provider: playwright(),
            instances: [
              { browser: "chromium", name: "chromium" },
              { browser: "firefox", name: "firefox" },
              { browser: "webkit", name: "webkit" },
            ],
          },
        },
      },
    ],
  },
});
