import { defineConfig } from "@playwright/test";

const port = 5301;
const baseURL = `http://127.0.0.1:${port}`;
export default defineConfig({
  testDir: "./tests/dashboard",
  use: {
    baseURL,
    channel: process.env.NEXORA_DASHBOARD_BROWSER || undefined,
    headless: true,
    launchOptions: { chromiumSandbox: true },
  },
  workers: 1,
  reporter: "list",
  outputDir: "test-results/dashboard",
  webServer: {
    command: `npm run dev -- --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
});
