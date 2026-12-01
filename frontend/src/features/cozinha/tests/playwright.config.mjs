import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "painel.spec.ts",
  fullyParallel: false,
  workers: 1,
  globalTimeout: 90000,
  outputDir: "../../../../test-results/cozinha",
  use: { baseURL: "http://127.0.0.1:4177", browserName: "chromium", viewport: { width: 1920, height: 1080 }, screenshot: "only-on-failure" },
});
