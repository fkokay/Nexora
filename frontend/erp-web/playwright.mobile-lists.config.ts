import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:5302";
export default defineConfig({
  testDir: "./tests/mobile-lists",
  use: {
    baseURL, channel: process.env.NEXORA_LIST_BROWSER || undefined,
    headless: true, launchOptions: { chromiumSandbox: true },
  },
  workers: 1, reporter: "list", outputDir: "test-results/mobile-lists",
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 5302 --strictPort",
    url: baseURL, reuseExistingServer: !process.env.CI,
  },
});
