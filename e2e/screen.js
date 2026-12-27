// The one way to check that a screen opens. "The page has some text" is not enough: a blank server
// page has text, and the app catches its own crashes and shows an error screen without a page error.
import { expect } from '@playwright/test';

const CRASHED = 'Something went wrong';

/** Opens a route and fails unless the real app shows it, without a crash. Returns the main area. */
export async function openScreen(page, route) {
  const errors = [];
  const note = e => errors.push(e.message);
  page.on('pageerror', note);
  await page.goto(route);
  const main = page.getByTestId('main-content');
  await expect(main, `${route} does not show the app`).toBeVisible({ timeout: 10000 });
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {}); // a live feed can keep it busy
  await expect(main, `${route} is empty`).toHaveText(/\S/);
  await expect(page.getByText(CRASHED, { exact: true }), `${route} crashed`).toHaveCount(0);
  page.off('pageerror', note);
  expect(errors, `${route} threw errors`).toEqual([]);
  return main;
}

/** Opens the app as someone who has seen the introduction. Call it before the first page. */
export async function skipOnboarding(page) {
  await page.addInitScript(() => {
    for (const tour of ['onboarding', 'tour_squad', 'tour_market', 'tour_league', 'tour_bets']) localStorage.setItem(`forzakit_${tour}_done`, 'true');
  });
}
