/* global process */
// The live battery: real login, two real test people, no mocks. See docs/testing/LIVE_BATTERY.md.
// Kept apart from playwright.config.js so an ordinary run can never touch a live database.
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e/live',
  timeout: 45_000,
  expect: { timeout: 15_000 },
  // One worker, no retries: both people share one Clubhouse, and a retry would hide a flaky feature.
  workers: 1,
  retries: 0,
  forbidOnly: true,
  reporter: [['list'], ['./scripts/lib/reporter.mjs']],
  outputDir: 'live-results',
  use: {
    baseURL: process.env.LIVE_URL,
    actionTimeout: 15_000,
    // The repo is public and a trace holds sign-in tokens, so screenshots only.
    trace: 'off',
    video: 'off',
    screenshot: 'off',
  },
  projects: process.env.E2E_BROWSER === 'iphone' ? [
    { name: 'iphone', use: { ...devices['iPhone 14'] } },
  ] : [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
});
