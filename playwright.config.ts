import { defineConfig } from "@playwright/test";

// GitHub's computers have no graphics card, and drawing in software is far too slow there. Chrome then does
// everything except fill in the pixels, which no test looks at.
const graphics = process.env.CI
  ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-gl-drawing-for-tests"]
  : ["--enable-gpu", "--use-angle=gl", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"];

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 25_000,
  // Each test has its own page and its own game clock, so they can share the machine.
  fullyParallel: true,
  workers: process.env.CI ? 4 : 8,
  reporter: "line",
  use: {
    channel: "chrome",
    baseURL: "http://localhost:4173",
    viewport: { width: 1280, height: 720 },
    launchOptions: { args: graphics },
  },
  webServer: { command: "npm run preview -- --port 4173 --strictPort", port: 4173, reuseExistingServer: false },
});
