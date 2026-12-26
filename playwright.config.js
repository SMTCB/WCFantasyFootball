/* global process */
import { defineConfig, devices } from '@playwright/test';

const isCI = !!process.env.CI;
// The weekly run (.github/workflows/weekly.yml) sets these.
const onIphone = process.env.E2E_BROWSER === 'iphone';
const noRetry = process.env.E2E_NO_RETRY === 'true'; // a test that only passes the second time then shows up

// These check the database and the server functions. The size of the screen changes nothing.
const RUN_ONCE = ['autofill-draft-classic', 'draft-allocation-e2e', 'draft-mode-complete', 'erase-account', 'p2p-challenge-lifecycle']
  .map(name => `**/${name}.spec.js`);

// These sign in for real and have their own configs: playwright.live.config.js, playwright.season.config.js.
const REAL_LOGIN = ['**/live/**', '**/season/**'];

export default defineConfig({
  testDir: './e2e',
  testIgnore: REAL_LOGIN,
  fullyParallel: false,
  retries: noRetry ? 0 : isCI ? 2 : 1, // More retries on CI to absorb flakiness
  timeout: isCI ? 30000 : 20000,   // Longer timeout on CI (slower VMs)
  reporter: isCI
    ? [['github'], ['html', { open: 'never', outputFolder: 'e2e-report' }], ['./scripts/lib/reporter.mjs']]
    : [['list'],   ['html', { open: 'never', outputFolder: 'e2e-report' }]],

  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:5174',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: isCI ? 'retain-on-failure' : 'off',
  },

  projects: onIphone ? [
    {
      name: 'iphone', // Safari's engine; needs `npx playwright install webkit`
      testIgnore: [...REAL_LOGIN, ...RUN_ONCE],
      use: { ...devices['iPhone 14'] },
    },
  ] : [
    {
      name: 'desktop-chrome',
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chrome',
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'mobile-chrome',
      testIgnore: [...REAL_LOGIN, ...RUN_ONCE],
      use: {
        ...devices['Pixel 5'],
        channel: 'chrome',
        viewport: { width: 375, height: 812 },
      },
    },
  ],

  // Start local dev server automatically (skipped when PLAYWRIGHT_BASE_URL is set).
  // Uses port 5174 (separate from the dev server on 5173) with auth disabled so
  // E2E tests run against demo mode — no Supabase auth session required.
  webServer: process.env.PLAYWRIGHT_BASE_URL ? undefined : {
    command: 'npm run build && npm run preview -- --port 5174',
    url: 'http://localhost:5174',
    reuseExistingServer: !isCI,   // Always start fresh on CI
    timeout: isCI ? 120000 : 60000,
    stdout: 'ignore',
    stderr: 'pipe',
    env: {
      ...process.env,
      VITE_AUTH_ENABLED: 'false',   // Demo mode: bypass auth for all E2E tests
    },
  },
});
