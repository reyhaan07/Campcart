import { defineConfig } from "@playwright/test";

// End-to-end tests drive the production build against the real FastAPI backend and a local
// Postgres seeded by backend/scripts/e2e_seed.py. Only Supabase Auth's HTTP endpoints are stubbed
// (see tests/fixtures.ts). Run with: npm run test:e2e
export default defineConfig({
  testDir: "./tests",
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:4173",
    // Uses the locally installed Chrome when Playwright's own browser can't be downloaded.
    ...(process.env.PW_CHROME_PATH ? { launchOptions: { executablePath: process.env.PW_CHROME_PATH } } : {}),
    screenshot: "only-on-failure",
  },
});
