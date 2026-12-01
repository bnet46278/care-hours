// Playwright settings for the Care Hours tests.
import { defineConfig, devices } from "@playwright/test";
import { fileURLToPath } from "url";
import * as path from "path";

// The app works in local time. Run everything on New York time so results are the same on any computer.
process.env.TZ = "America/New_York";

export default defineConfig({
  testDir: ".",
  testMatch: ["specs/**/*.spec.ts", "unit/**/*.spec.ts"],
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"], ["html", { open: "on-failure" }]],
  use: {
    baseURL: "http://localhost:4173",
    timezoneId: "America/New_York",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    // Default: Chrome's engine at a phone-sized window.
    { name: "chromium", use: { browserName: "chromium", viewport: { width: 390, height: 844 } } },
    // Safari's engine with an iPhone screen, closest to how caregivers use it. Run with: npm run test:iphone
    { name: "iphone", use: { ...devices["iPhone 13"] } },
    // Chrome on an Android phone (a Pixel 7's screen, touch and zoom). Run with: npm run test:android
    { name: "android", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "node --experimental-strip-types serve.ts",
    url: "http://localhost:4173/index.html",
    reuseExistingServer: !process.env.CI,
    cwd: path.dirname(fileURLToPath(import.meta.url)),
  },
});
