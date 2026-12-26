import { defineConfig, devices } from "playwright/test";

const PORT = 4391;

/** Tests the built page, the same files that would be published, in all three browsers. */
export default defineConfig({
  testDir: "test",
  testMatch: "*.spec.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env["CI"]),
  reporter: "list",
  use: { baseURL: `http://localhost:${PORT}/` },
  projects: [
    { name: "chromium", use: devices["Desktop Chrome"] },
    { name: "firefox", use: devices["Desktop Firefox"] },
    { name: "webkit", use: devices["Desktop Safari"] },
  ],
  webServer: {
    // --ignore-lock: works while another preview is open, and never moves to the background
    command: `pnpm build && pnpm preview --port ${PORT} --ignore-lock`,
    cwd: import.meta.dirname,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: false, // an old build must never pass for the new one
  },
});
