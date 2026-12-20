import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 25_000,
  // Each test has its own page and its own game clock, so they can share the machine.
  fullyParallel: true,
  workers: 5,
  reporter: "line",
  use: {
    channel: "chrome",
    baseURL: "http://localhost:4173",
    viewport: { width: 1280, height: 720 },
    launchOptions: { args: ["--enable-gpu", "--use-angle=gl", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] },
  },
  webServer: { command: "npm run preview -- --port 4173 --strictPort", port: 4173, reuseExistingServer: false },
});
