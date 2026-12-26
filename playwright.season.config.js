/* global process */
// A whole round with real sign-in and made-up matches, on the throwaway local database.
// Run it with: npm run test:e2e:local -- season
import { defineConfig } from '@playwright/test';

const PORT = 5175;
// The helpers shared with the live battery check that the browser stays on this address.
process.env.LIVE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: './e2e/season',
  timeout: 45_000,
  expect: { timeout: 15_000 },
  // The steps build on each other and a round can be played once, so no overlap and no retries.
  workers: 1,
  retries: 0,
  forbidOnly: true,
  reporter: [...(process.env.CI ? [['github']] : []), ['list'], ['./scripts/lib/reporter.mjs']],
  outputDir: 'test-results/season',
  use: {
    baseURL: process.env.LIVE_URL,
    actionTimeout: 15_000,
    ...(process.env.E2E_BROWSER === 'iphone' ? { browserName: 'webkit' } : { channel: 'chrome' }),
  },
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
    url: process.env.LIVE_URL,
    timeout: 120_000,
    env: { ...process.env, VITE_AUTH_ENABLED: 'true' },
  },
});
