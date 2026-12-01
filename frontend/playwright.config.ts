import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./qa",
  fullyParallel: true,
  use: { baseURL: "http://127.0.0.1:4175", browserName: "chromium", viewport: { width: 1920, height: 1080 }, screenshot: "only-on-failure" },
  webServer: { command: "npm run dev -- --host 127.0.0.1 --port 4175 --strictPort", url: "http://127.0.0.1:4175/qa/ui.html", reuseExistingServer: !process.env.CI },
});
