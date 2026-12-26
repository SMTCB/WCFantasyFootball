// The draft list screen, opened by a signed-in member of the seeded draft league (supabase/seed.sql).
import { test, expect } from '@playwright/test';
import { signInAsMember } from './member-session.js';

const DRAFT_LEAGUE_ID = '11000000-0000-4000-a000-000000000002';

async function skipOnboarding(page) {
  await page.addInitScript(() => {
    localStorage.setItem('forzakit_onboarding_done', 'true');
    localStorage.setItem('forzakit_tour_squad_done', 'true');
    localStorage.setItem('forzakit_tour_market_done', 'true');
  });
}

async function waitForContent(page) {
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(600);
}

test('draft list: no position caps enforced during list-building (caps apply only at allocation)', async ({ page }) => {
  // Position cap enforcement was intentionally removed from list-building.
  // The header now shows informational counts ("0 GK", "0 DEF" etc.) without /cap.
  // Allocation-time caps (GK≤2, DEF≤5, MID≤5, FWD≤3) are enforced by run-draft-lottery.
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));

  await signInAsMember(page);
  await skipOnboarding(page);
  await page.goto(`/league/${DRAFT_LEAGUE_ID}/draft`);
  await waitForContent(page);
  await expect(page.getByText('Build Your List').first()).toBeVisible({ timeout: 10000 });

  const pageText = await page.locator('body').innerText();
  // Informational position labels visible but no /N cap format
  expect(pageText).toMatch(/\bGK\b/);
  expect(pageText).toMatch(/\bDEF\b/);
  expect(pageText).toMatch(/\bMID\b/);
  // The old cap format ("0/4", "0/10") should NOT appear in the header
  const headerText = await page.locator('[class*="sticky"]').first().innerText();
  expect(headerText).not.toMatch(/0\/4/);
  expect(headerText).not.toMatch(/0\/10/);

  expect(errors).toHaveLength(0);
});

test('draft list prevents duplicate players within same manager list', async ({ page }) => {
  // Strategy: search for a specific player → add them → search again → pool shows 0 results.
  // Avoids reading the full 2000+ player DOM which causes CI timeouts.
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));

  await signInAsMember(page);
  await skipOnboarding(page);
  await page.goto(`/league/${DRAFT_LEAGUE_ID}/draft`);
  await page.waitForSelector('text=Build Your List', { timeout: 10000 });
  await page.waitForTimeout(1500); // let players load

  // Search for a specific, unique player name to get exactly 1 result.
  // Seeded WC pool (supabase/seed.sql, tournament_id 429) has 40 players
  // named "Seed WC Player N" (N=1-40) — a two-digit N is a substring-unique
  // search target since no player name embeds another as a suffix.
  const TARGET = 'Seed WC Player 25';
  const searchInput = page.locator('input[placeholder*="Search"]');

  await searchInput.fill(TARGET);
  await page.waitForTimeout(400);

  // ✅ Player appears in pool
  const firstRow = page.locator('[class*="cursor-pointer"]').first();
  await expect(firstRow).toBeVisible();

  // Add the player
  await firstRow.click();
  await page.waitForTimeout(150);
  const addBtn = page.locator('button:has-text("Add to List")').first();
  await addBtn.click();

  // Wait for React to update list state — poll until counter shows ≥ 1 player
  await page.waitForFunction(
    () => {
      const el = [...document.querySelectorAll('span,div')].find(e => /Your List\s*—\s*\d+\/30/.test(e.textContent));
      if (!el) return false;
      const m = el.textContent.match(/(\d+)\/30/);
      return m && parseInt(m[1]) > 0;
    },
    { timeout: 5000 }
  ).catch(() => {}); // don't throw — the expect below will surface the failure

  // ✅ List counter incremented
  const listText = await page.locator('text=/Your List —/').innerText().catch(() => '');
  expect(parseInt(listText.match(/(\d+)\/30/)?.[1] ?? '0')).toBeGreaterThan(0);

  // ✅ Player no longer in pool — clear then re-fill search to force React onChange
  // (re-filling with the same string after the list update may not trigger onChange)
  await searchInput.fill('');
  await page.waitForTimeout(200);
  await searchInput.fill(TARGET);
  await page.waitForTimeout(500);
  const poolRows = await page.locator('[class*="cursor-pointer"]').count();
  const noResults = await page.locator('text=/NO RESULTS/i').isVisible({ timeout: 1000 }).catch(() => false);
  expect(poolRows === 0 || noResults,
    `${TARGET} should have been removed from the available pool`).toBe(true);

  expect(errors).toHaveLength(0);
});
