import { defineConfig, devices } from "playwright/test";

const PORT = 4391;
/** The same folder as at the final address, so that a link that ignores it fails here. */
const ADDRESS = `http://localhost:${PORT}/siliconloom/`;
/** GitHub builds the site once, tests that build in every browser and publishes it. Anywhere else, it is built anew. */
const build = process.env["SITE_IS_BUILT"] === "yes" ? "" : "pnpm build && ";

/** Tests the built page, the same files that would be published, in all three browsers. */
export default defineConfig({
  testDir: "test",
  testMatch: "*.spec.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env["CI"]),
  // A job on GitHub has a time limit. It should end early and say why, instead of being cut off.
  maxFailures: process.env["CI"] ? 10 : 0,
  reporter: "list",
  use: { baseURL: ADDRESS },
  projects: [
    { name: "chromium", use: devices["Desktop Chrome"] },
    { name: "firefox", use: devices["Desktop Firefox"] },
    { name: "webkit", use: devices["Desktop Safari"] },
  ],
  webServer: {
    // --ignore-lock: works while another preview is open, and never moves to the background
    command: `${build}pnpm preview --port ${PORT} --ignore-lock`,
    cwd: import.meta.dirname,
    url: ADDRESS,
    reuseExistingServer: false, // an old build must never pass for the new one
  },
});
