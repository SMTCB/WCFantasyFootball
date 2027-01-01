// @ts-check
import { test, expect } from '@playwright/test';
import { openScreen } from './screen.js';
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase-target.js';
import { openReport } from './fixtures/reportMock.js';
import { openStats } from './fixtures/statsMock.js';
import { openTransfers } from './fixtures/transfersMock.js';
import { mockMyTeam, MOCK_LEAGUE_ID } from './fixtures/myTeamMock.js';
import { mockClubhouse, CLUB, ME } from './fixtures/clubhouseMock.js';
import { mockBets, duel, group } from './fixtures/betsMock.js';

const ROUTES = [
  '/', '/clubhouse', '/squad', '/league', '/live', '/scores', '/market', '/recap', '/bracket', '/bets', '/my-bets',
  '/challenges', '/wallet', '/trophy', '/settings', '/f1', '/tennis', '/tennis/box', '/tennis/leaderboard', '/tennis/finals',
];

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let REAL_PLAYERS = [];

test.beforeAll(async () => {
  const { data: players } = await supabase
    .from('players')
    .select('*')
    .limit(20);
  REAL_PLAYERS = players || [];
});

// ── Helpers ──────────────────────────────────────────────────────────────────

// Skip onboarding wizard by setting localStorage flags BEFORE page loads
async function skipOnboarding(page) {
  await page.addInitScript(() => {
    localStorage.setItem('forzakit_onboarding_done', 'true');
    localStorage.setItem('forzakit_tour_squad_done', 'true');
    localStorage.setItem('forzakit_tour_market_done', 'true');
    localStorage.setItem('forzakit_tour_league_done', 'true');
  });
}

async function waitForContent(page) {
  // Wait for React to hydrate — no skeleton loaders or spinners visible
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(600);
}

// ── 1. All routes load without crash ─────────────────────────────────────────
test.describe('Screen loading', () => {
  for (const route of ROUTES) {
    test(`${route} opens`, async ({ page }) => {
      await skipOnboarding(page);
      await openScreen(page, route);
    });
  }
});

// ── 2. Navigation ─────────────────────────────────────────────────────────────
test.describe('Navigation', () => {
  test('desktop sidebar is visible at 1440px', async ({ page }) => {
    await skipOnboarding(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await waitForContent(page);

    // Use data-testid to find the desktop top bar specifically
    const sidebar = page.locator('[data-testid="desktop-nav"]');
    await expect(sidebar).toBeVisible();

    // The clubhouse switcher pill is hidden on /home, so assert the always-present spine links
    await expect(sidebar.getByText(/^home$/i).first()).toBeVisible();
    await expect(sidebar.locator('a[href="/settings"]')).toBeVisible();
  });

  test('mobile bottom nav is visible at 375px', async ({ page }) => {
    await skipOnboarding(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    await waitForContent(page);

    const bottomNav = page.locator('[data-testid="mobile-nav"]');
    await expect(bottomNav).toBeVisible();
  });

  test('desktop sidebar navigation works', async ({ page }) => {
    await skipOnboarding(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/home');
    await waitForContent(page);

    const topBar = page.locator('[data-testid="desktop-nav"]');
    await topBar.getByText(/^trophies$/i).click();
    await expect(page).toHaveURL('/trophy');
    await waitForContent(page);

    await topBar.getByText(/^bets$/i).click();
    await expect(page).toHaveURL('/bets');
  });

  test('mobile bottom nav navigation works', async ({ page }) => {
    await skipOnboarding(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    await waitForContent(page);

    // Bottom nav is clubhouse-level (Home/Bets/You) — sport screens
    // (Live/Squad/Market/etc.) live in CompetitionScreenNav at the top instead.
    const bottomNav = page.locator('[data-testid="mobile-nav"]');
    await bottomNav.getByText(/^bets$/i).click();
    await expect(page).toHaveURL('/bets');
    await waitForContent(page);

    await bottomNav.getByText(/^home$/i).click();
    await expect(page).toHaveURL('/home');
  });
});

// ── 3. Clubhouse Screen (/ now redirects to /clubhouse) ───────────────────────
test.describe('ClubhouseScreen', () => {
  test.beforeEach(async ({ page }) => {
    await skipOnboarding(page);
    await page.goto('/');
    await waitForContent(page);
  });

  test('shows Clubhouse heading', async ({ page }) => {
    const bodyText = await page.locator('body').innerText();
    expect(bodyText.toUpperCase()).toMatch(/CLUBHOUSE/);
  });

  test('shows create or join prompt', async ({ page }) => {
    const bodyText = await page.locator('body').innerText();
    // ClubhouseLobby (no circles) shows CREATE/JOIN; active circle shows HOME tab
    expect(bodyText.toUpperCase()).toMatch(/CLUBHOUSE|CREATE|JOIN|HOME|SETTINGS/);
  });

  test('shows settings or community navigation', async ({ page }) => {
    const bodyText = await page.locator('body').innerText();
    expect(bodyText.toUpperCase()).toMatch(/SETTINGS|CLUBHOUSE|TROPHY|COMMUNITY/);
  });

  test('shows key navigation text', async ({ page }) => {
    const bodyText = await page.locator('body').innerText();
    expect(bodyText.toUpperCase()).toMatch(/CLUBHOUSE|SETTINGS|TROPHY/);
  });

  test('mobile — no horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openScreen(page, '/');

    const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
    const viewportWidth = 375;
    expect(bodyWidth, 'Page overflows horizontally on mobile').toBeLessThanOrEqual(viewportWidth + 2);
  });
});

// ── 4. My team tab (the old Squad page, S30 / MD-11) ─────────────────────────
// /squad now redirects into the league's My team tab. The demo user has no
// league in the live database, so these tests answer Supabase from a fixed
// test league and squad (e2e/fixtures/myTeamMock.js).
async function openMyTeam(page, opts) {
  const calls = await mockMyTeam(page, opts);
  await page.goto(`/league/${MOCK_LEAGUE_ID}?tab=team`);
  await waitForContent(page);
  return calls;
}

test.describe('My team tab', () => {
  test.beforeEach(async ({ page }) => {
    await skipOnboarding(page);
  });

  test('/squad redirects instead of 404ing', async ({ page }) => {
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.goto('/squad');
    await waitForContent(page);
    await expect(page).not.toHaveURL(/\/squad/);
    expect(errors, `redirect threw: ${errors.join(', ')}`).toHaveLength(0);
  });

  test('/squad?leagueId= lands on that league My team tab', async ({ page }) => {
    await mockMyTeam(page);
    await page.goto(`/squad?leagueId=${MOCK_LEAGUE_ID}`);
    await waitForContent(page);
    await expect(page).toHaveURL(new RegExp(`/league/${MOCK_LEAGUE_ID}\\?tab=team`));
  });

  test('league opens on My team with the pitch, budget and chips', async ({ page }) => {
    test.setTimeout(45000);
    await openMyTeam(page);
    await expect(page.getByText(/^my team$/i).filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText('€3.5M').filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
    await expect(page.locator('[data-testid="mobile-pitch-field"]:visible, [data-testid="pitch-view"]:visible').first()).toBeVisible();
  });

  test('mobile — needs-attention line, chips row, no CHIPS tab, no horizontal overflow', async ({ page }) => {
    test.setTimeout(45000);
    await page.setViewportSize({ width: 375, height: 812 });
    await openMyTeam(page);
    await expect(page.getByTestId('needs-attention')).toContainText(/2 need attention/i, { timeout: 15000 });
    await expect(page.getByTestId('mobile-pitch-field')).toBeVisible();
    // The old 4-tab strip had a CHIPS tab; chips now sit in a row under the bench.
    await expect(page.getByRole('button', { name: /^chips$/i })).toHaveCount(0);
    const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
    expect(bodyWidth).toBeLessThanOrEqual(377);
  });

  test('mobile — make a player captain from the tab', async ({ page }) => {
    test.setTimeout(45000);
    await page.setViewportSize({ width: 375, height: 812 });
    const calls = await openMyTeam(page);
    await page.getByTestId('mobile-pitch-token-p15').click();
    await page.getByRole('button', { name: /make captain/i }).click();
    // Palmer already scored as captain this round, so the switch asks to confirm.
    const confirm = page.getByRole('button', { name: /^confirm/i });
    if (await confirm.isVisible({ timeout: 2000 }).catch(() => false)) await confirm.click();
    await expect.poll(() => calls.find(c => c.name === 'set_captain')?.args?.p_player_id).toBe('p15');
  });

  test('desktop — My team renders without crash', async ({ page }) => {
    test.setTimeout(45000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await openMyTeam(page);
    await expect(page.getByTestId('pitch-view')).toBeVisible({ timeout: 15000 });
    expect(errors, `My team threw: ${errors.join(', ')}`).toHaveLength(0);
  });
});

// S31 (MD-12): Replace, pending changes and Confirm transfers on My team.
const transfersSent = calls => calls.filter(c => c.name === 'process-transfer').map(c => ({ sells: c.args.sells, buys: c.args.buys }));

test.describe('My team — Replace and Confirm transfers', () => {
  test.beforeEach(async ({ page }) => {
    await skipOnboarding(page);
    await page.setViewportSize({ width: 375, height: 812 });
  });

  for (const backwards of [false, true]) {
    test(`a new team starts with the players bought first${backwards ? ', whatever order the database lists them in' : ''}`, async ({ page }) => {
      await openMyTeam(page, { xi: [], backwards });
      const started = page.locator('[data-testid^="mobile-pitch-token-"]');
      await expect(started).toHaveCount(11);
      const ids = await started.evaluateAll(shirts => shirts.map(s => s.dataset.testid.replace('mobile-pitch-token-', '')).sort());
      // Bought first: one keeper, then the first who fit, and the first forward for the last defender.
      expect(ids).toEqual(['p1', 'p10', 'p11', 'p12', 'p13', 'p3', 'p4', 'p5', 'p6', 'p8', 'p9']);
    });
  }

  test('replace one player, then confirm', async ({ page }) => {
    test.setTimeout(45000);
    const calls = await openMyTeam(page);
    await page.getByTestId('mobile-pitch-token-p15').click();
    await page.getByTestId('player-sheet-replace').click();
    await expect(page.getByText('Replace Wissa')).toBeVisible();
    // €3.5M in the bank + €6.0M for Wissa: the €12.0M striker is not offered.
    await expect(page.getByText('Expensive', { exact: true })).toHaveCount(0);
    await page.getByTestId('picker-pick-m1').click();

    // Pending: Watkins stands in Wissa's place, marked IN, and nothing is sent yet.
    await expect(page.getByTestId('mobile-pitch-field').getByTestId('pending-in-m1')).toBeVisible();
    await expect(page.getByTestId('mobile-pitch-token-p15')).toHaveCount(0);
    await expect(page.getByTestId('transfer-review-count')).toHaveText('1');
    await expect(page.getByTestId('transfer-review-money')).toContainText('€0.5M left');
    expect(transfersSent(calls)).toEqual([]);

    await page.getByTestId('transfer-review-confirm').click();
    await expect.poll(() => transfersSent(calls)).toEqual([{ sells: ['p15'], buys: ['m1'] }]);
    await expect(page.getByTestId('transfer-review-bar')).toHaveCount(0);
  });

  test('replace three players, then confirm them in one go', async ({ page }) => {
    test.setTimeout(60000);
    const calls = await openMyTeam(page);
    const replace = async (tap, pick) => {
      await tap.click();
      await page.getByTestId('player-sheet-replace').click();
      await page.getByTestId(`picker-pick-${pick}`).click();
      await expect(page.getByTestId(`picker-pick-${pick}`)).toHaveCount(0);
    };
    await replace(page.getByTestId('mobile-pitch-token-p15'), 'm2');
    await replace(page.locator('button', { hasText: /mykolenko/i }).first(), 'm6');
    await replace(page.locator('button', { hasText: /andreas/i }).first(), 'm5');

    await expect(page.getByTestId('transfer-review-count')).toHaveText('3');
    await expect(page.getByTestId('transfer-review-money')).toContainText('€2.5M left');
    expect(transfersSent(calls)).toEqual([]);

    await page.getByTestId('transfer-review-confirm').click();
    await expect.poll(() => transfersSent(calls)).toEqual([{ sells: ['p15', 'p7', 'p12'], buys: ['m2', 'm6', 'm5'] }]);
    await expect(page.getByTestId('transfer-review-bar')).toHaveCount(0);
  });

  test('a full club is blocked in the replacements list', async ({ page }) => {
    test.setTimeout(45000);
    await openMyTeam(page);
    // Five Arsenal players already: Odegaard shows CLUB LIMIT and cannot be picked.
    await page.getByTestId('mobile-pitch-token-p10').click();
    await page.getByTestId('player-sheet-replace').click();
    await expect(page.getByText('Odegaard')).toBeVisible();
    await expect(page.getByText('CLUB LIMIT')).toBeVisible();
    await expect(page.getByTestId('picker-pick-m4')).toHaveCount(0);
    await expect(page.getByTestId('picker-pick-m5')).toBeVisible();
  });

  test('a refused transfer changes nothing, and everything stays pending', async ({ page }) => {
    test.setTimeout(45000);
    const calls = await openMyTeam(page, { failTransfer: () => true });
    await page.getByTestId('mobile-pitch-token-p15').click();
    await page.getByTestId('player-sheet-replace').click();
    await page.getByTestId('picker-pick-m1').click();
    await page.getByTestId('transfer-review-confirm').click();
    await expect(page.getByText(/nothing was changed\. .*watkins: squad full/i)).toBeVisible();
    expect(transfersSent(calls)).toEqual([{ sells: ['p15'], buys: ['m1'] }]);
    await expect(page.getByTestId('transfer-review-count')).toHaveText('1');
  });

  test('a closed transfer window hides Replace', async ({ page }) => {
    test.setTimeout(45000);
    await openMyTeam(page, { window: 'upcoming' });
    await page.getByTestId('mobile-pitch-token-p15').click();
    await expect(page.getByRole('button', { name: /make captain/i })).toBeVisible();
    await expect(page.getByTestId('player-sheet-replace')).toHaveCount(0);
  });

  test('the Joker has its own button in the chips row', async ({ page }) => {
    test.setTimeout(45000);
    await openMyTeam(page, { joker: 'available' });
    await page.getByTestId('chips-row-joker').click();
    await expect(page.getByRole('dialog', { name: /choose your joker/i })).toBeVisible();
  });
});

// S32 (MD-13): desktop side column, and draft leagues hide Replace.
test.describe('My team — desktop side column and draft leagues', () => {
  test.beforeEach(async ({ page }) => {
    await skipOnboarding(page);
  });

  test('desktop — side column holds Needs attention, Chips and the round matches', async ({ page }) => {
    test.setTimeout(45000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await openMyTeam(page);
    const side = page.getByTestId('my-team-side');
    await expect(side).toBeVisible({ timeout: 15000 });
    await expect(side.getByTestId('needs-attention-card')).toContainText('Saka');
    await expect(side.getByTestId('attention-reason-p8')).toHaveText('Hamstring');
    await expect(side.getByTestId('chips-card')).toBeVisible();
    await expect(side.getByTestId('side-matches')).toBeVisible();
    await expect(page.getByTestId('pitch-view')).toBeVisible();
    // The old page chrome is gone: no Squad header tabs, no CHIPS tab.
    await expect(page.getByRole('button', { name: /^chips$/i })).toHaveCount(0);
  });

  test('desktop — Replace from Needs attention opens the replacements list', async ({ page }) => {
    test.setTimeout(45000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await openMyTeam(page);
    await page.getByTestId('attention-replace-p8').click();
    await expect(page.getByText('Replace Saka')).toBeVisible();
  });

  test('desktop — Player status opens in the side column', async ({ page }) => {
    test.setTimeout(45000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openMyTeam(page);
    await page.getByTestId('my-team-side').getByRole('button', { name: /player status/i }).click();
    await expect(page.getByTestId('side-status')).toBeVisible();
    await page.getByTestId('my-team-side').getByRole('button', { name: /back/i }).click();
    await expect(page.getByTestId('needs-attention-card')).toBeVisible();
  });

  test('draft league in its wishlist window hides Replace', async ({ page }) => {
    test.setTimeout(45000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await openMyTeam(page, { draft: true });
    await expect(page).toHaveURL(new RegExp(`/league/${MOCK_LEAGUE_ID}\\?tab=team`));
    await expect(page.getByTestId('needs-attention-card')).toContainText('Saka', { timeout: 15000 });
    await expect(page.getByTestId('attention-replace-p8')).toHaveCount(0);
    await page.getByTestId('token-p8').first().click();
    await expect(page.getByRole('button', { name: /make captain/i })).toBeVisible();
    await expect(page.getByTestId('player-sheet-replace')).toHaveCount(0);
  });

  test('non-draft league shows Replace on desktop', async ({ page }) => {
    test.setTimeout(45000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await openMyTeam(page);
    await expect(page.getByTestId('attention-replace-p8')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('token-p8').first().click();
    await expect(page.getByTestId('player-sheet-replace')).toBeVisible();
  });
});

// Owner fixes 2026-11-21: Sell left the player card for a Market button, no fixtures
// under the mobile pitch, 5-man rows don't overlap, desktop sub out keeps the bench
// on screen, and The Room opens with its composer on the bottom edge.
const XI_352 = ['p1', 'p3', 'p4', 'p5', 'p8', 'p9', 'p10', 'p11', 'p12', 'p13', 'p14'];
async function expectNoOverlap(page, selector) {
  const boxes = await page.locator(selector).evaluateAll(els => els
    .filter(e => e.offsetParent)
    .map(e => { const r = e.getBoundingClientRect(); return { id: e.dataset.testid, l: r.left, r: r.right, t: r.top, b: r.bottom }; }));
  expect(boxes.length).toBeGreaterThanOrEqual(11);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], c = boxes[j];
    const overlaps = a.l < c.r - 1 && c.l < a.r - 1 && a.t < c.b - 1 && c.t < a.b - 1;
    expect(overlaps, `${a.id} overlaps ${c.id}`).toBe(false);
  }
}

test.describe('My team — owner fixes 2026-11-21', () => {
  test.beforeEach(async ({ page }) => {
    await skipOnboarding(page);
  });

  test('mobile — no Sell on the player card; Market button opens the market; no fixtures under the pitch', async ({ page }) => {
    test.setTimeout(45000);
    await page.setViewportSize({ width: 375, height: 812 });
    await openMyTeam(page);
    await expect(page.getByText(/this week's fixtures/i)).toHaveCount(0);
    await page.getByTestId('mobile-pitch-token-p9').click();
    await expect(page.getByRole('button', { name: /make captain/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /^sell/i })).toHaveCount(0);
    await openMyTeam(page);
    await page.getByTestId('squad-market-btn').click();
    await expect(page.getByTestId('market-panel')).toBeVisible();
  });

  test('desktop — Market button sits next to the pitch', async ({ page }) => {
    test.setTimeout(45000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await openMyTeam(page);
    await page.getByTestId('squad-market-btn-desktop').click();
    await expect(page.getByTestId('market-panel')).toBeVisible();
  });

  test('5 midfielders — tokens do not overlap on desktop and mobile', async ({ page }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await openMyTeam(page, { xi: XI_352 });
    await expect(page.getByTestId('pitch-view')).toBeVisible({ timeout: 15000 });
    await expectNoOverlap(page, '[data-testid="pitch-view"] [data-testid^="token-"]');
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(page.getByTestId('mobile-pitch-field')).toBeVisible();
    await expectNoOverlap(page, '[data-testid="mobile-pitch-field"] [data-testid^="mobile-pitch-token-"]');
  });

  test('desktop — sub out keeps the goalkeeper and the bench on screen', async ({ page }) => {
    test.setTimeout(45000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await openMyTeam(page);
    await page.locator('[data-testid="pitch-view"] [data-testid="token-p9"]').click();
    await page.getByRole('button', { name: 'Sub out' }).click();
    await expect(page.getByText(/select a bench player/i)).toBeVisible();
    await expect(page.locator('[data-testid="pitch-view"] [data-testid="token-p1"]')).toBeInViewport();
    await expect(page.getByTestId('bench-strip-desktop')).toBeInViewport({ ratio: 1 });
  });
});

// Substitutions, the list and what happens when something goes wrong. Written before the
// screen was split into parts (SPLIT-1), so the parts have to keep doing this.
test.describe('My team — substitutions and the list', () => {
  test.beforeEach(async ({ page }) => {
    await skipOnboarding(page);
    await page.setViewportSize({ width: 375, height: 812 });
  });
  const sent = (calls, name) => calls.filter(c => c.name === name).map(c => c.args);
  const bench = (page, name) => page.locator('button', { hasText: name }).filter({ visible: true }).first();
  const subOut = async (page, id) => {
    await page.getByTestId(`mobile-pitch-token-${id}`).click();
    await page.getByRole('button', { name: 'Sub out' }).click();
  };
  const openList = async (page) => page.getByRole('tab', { name: 'List' }).click();

  test('taking off a player who scored says what it costs, and the armband moves on', async ({ page }) => {
    const calls = await openMyTeam(page, { lineup: { ok: true, locked: true, deduction: 8, captain_id: 'p8' } });
    await subOut(page, 'p10');
    await bench(page, /andreas/i).click();
    await expect(page.getByText(/Palmer has scored 8 pts this round/)).toBeVisible();
    expect(sent(calls, 'set_lineup')).toEqual([]);
    await page.getByRole('button', { name: 'Confirm (-8 pts)' }).click();
    await expect.poll(() => sent(calls, 'set_lineup')).toEqual([{ p_squad_id: 'TEST_S1', p_player_out: 'p10', p_player_in: 'p12' }]);
    await expect(page.getByText(/armband passed to Saka/)).toBeVisible();
    await expect(page.getByTestId('mobile-pitch-token-p8').getByText('C', { exact: true })).toBeVisible();
    await expect(page.getByTestId('mobile-pitch-token-p12')).toBeVisible();
    await expect(bench(page, /palmer/i)).toContainText('LOCKED');
  });

  test('a refused substitution leaves the team as it was', async ({ page }) => {
    const calls = await openMyTeam(page, { lineup: { ok: false, code: 'FIXTURE_COMPLETED', error: 'Fixture finished' } });
    await subOut(page, 'p9');
    await bench(page, /andreas/i).click();
    await expect(page.getByText(/Cannot sub in Andreas/)).toBeVisible();
    expect(sent(calls, 'set_lineup')).toHaveLength(1);
    await expect(page.getByTestId('mobile-pitch-token-p9')).toBeVisible();
    await expect(page.getByTestId('mobile-pitch-token-p12')).toHaveCount(0);
  });

  test('a player taken off this round is shown as locked and cannot come back', async ({ page }) => {
    const calls = await openMyTeam(page, { locks: ['p12'] });
    await expect(bench(page, /andreas/i)).toContainText('LOCKED');
    await subOut(page, 'p9');
    await bench(page, /andreas/i).click();
    await expect(page.getByText(/already subbed out this round/)).toBeVisible();
    expect(sent(calls, 'set_lineup')).toEqual([]);
  });

  test('a substitution that breaks the formation is not sent', async ({ page }) => {
    const calls = await openMyTeam(page);
    await subOut(page, 'p1');
    await bench(page, /andreas/i).click();
    await expect(page.getByText(/only 0 GK on the pitch/)).toBeVisible();
    expect(sent(calls, 'set_lineup')).toEqual([]);
  });

  test('a new signing takes the place and the armband of the captain it replaces', async ({ page }) => {
    const calls = await openMyTeam(page);
    await page.getByTestId('mobile-pitch-token-p10').click();
    await page.getByTestId('player-sheet-replace').click();
    await page.getByTestId('picker-pick-m5').click();
    await page.getByTestId('transfer-review-confirm').click();
    await expect(page.getByText('Transfers confirmed: 1 change.')).toBeVisible();
    expect(sent(calls, 'PATCH squads')).toContainEqual({ starting_xi: ['p1', 'p3', 'p4', 'p5', 'p8', 'p9', 'm5', 'p11', 'p13', 'p14', 'p15'] });
    expect(sent(calls, 'set_captain')).toEqual([{ p_squad_id: 'TEST_S1', p_player_id: 'm5' }]);
  });

  test('tapping an incoming player can undo that change', async ({ page }) => {
    const calls = await openMyTeam(page);
    await page.getByTestId('mobile-pitch-token-p15').click();
    await page.getByTestId('player-sheet-replace').click();
    await page.getByTestId('picker-pick-m1').click();
    await page.getByTestId('mobile-pitch-token-m1').click();
    await page.getByRole('button', { name: 'Undo change' }).click();
    await expect(page.getByTestId('mobile-pitch-token-p15')).toBeVisible();
    await expect(page.getByTestId('transfer-review-bar')).toHaveCount(0);
    expect(transfersSent(calls)).toEqual([]);
  });

  test('a manager without a team can spend the whole budget on the first players', async ({ page }) => {
    const calls = await openMyTeam(page, { owned: null });
    await expect(page.getByText(/no squad built yet/i).filter({ visible: true })).toBeVisible();
    await page.getByRole('button', { name: /transfer market/i }).filter({ visible: true }).first().click();
    const market = page.getByTestId('market-panel');
    for (const player of ['Haaland', 'Raya']) {
      await market.getByTestId('market-row').filter({ hasText: player }).getByRole('button', { name: 'BUY', exact: true }).click();
    }
    await expect(page.getByTestId('transfer-review-bar')).toContainText('€80.0M left');
    await page.getByTestId('transfer-review-confirm').click();
    await expect.poll(() => transfersSent(calls)).toEqual([{ sells: [], buys: ['p14', 'p1'] }]);
    await expect(page.getByTestId('mobile-pitch-token-p14')).toHaveCount(1);
  });

  test('an empty place in the list signs a player for that position', async ({ page }) => {
    const calls = await openMyTeam(page, { owned: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10', 'p11', 'p12', 'p13', 'p14'], budget: 9.5, xi: ['p1', 'p3', 'p4', 'p5', 'p6', 'p8', 'p9', 'p10', 'p11', 'p13', 'p14'] });
    await expect(page.getByText('Squad incomplete — 14/15 players').filter({ visible: true })).toBeVisible();
    await openList(page);
    await page.getByRole('button', { name: 'SIGN', exact: true }).click();
    await page.getByTestId('picker-pick-p15').click();
    await expect.poll(() => transfersSent(calls)).toEqual([{ sells: [], buys: ['p15'] }]);
    await expect(page.getByText(/^15\/15 SIGNED/)).toBeVisible();
  });

  test('a team of a few players can grow from the list, whatever is still missing', async ({ page }) => {
    const calls = await openMyTeam(page, { owned: ['p1', 'p3', 'p4', 'p8'], budget: 72, xi: [] });
    await openList(page);
    await page.getByRole('button', { name: 'SIGN', exact: true }).nth(1).click(); // a defender, while there is no forward yet;
    await page.getByTestId('picker-pick-p5').click();
    await expect.poll(() => transfersSent(calls)).toEqual([{ sells: [], buys: ['p5'] }]);
    await expect(page.getByText(/^5\/15 SIGNED/)).toBeVisible();
  });

  test('in a draft league a player goes to auction from the list, and comes back only after a second tap', async ({ page }) => {
    const calls = await openMyTeam(page, { draft: true, auctions: [{ id: 'A1', player_id: 'p15' }, { id: 'A2', player_id: 'p14', highest_bidder_id: 'u2' }] });
    await openList(page);
    const row = name => page.getByRole('button', { name }).filter({ has: page.getByRole('button', { name: /stats/i }), visible: true });
    await row(/raya/i).getByRole('button', { name: 'AUCTION' }).click();
    await expect.poll(() => sent(calls, 'POST auction_listings').map(a => [a.player_id, a.starting_bid, a.seller_id])).toEqual([['p1', 5.5, 'TEST_S1']]);

    await row(/haaland/i).getByRole('button', { name: 'On auction' }).click();
    await expect(page.getByText(/a bid has already been placed/i)).toBeVisible();
    await row(/wissa/i).getByRole('button', { name: 'On auction' }).click();
    await expect(row(/wissa/i).getByRole('button', { name: 'Cancel?' })).toBeVisible();
    expect(sent(calls, 'PATCH auction_listings')).toEqual([]);
    await row(/wissa/i).getByRole('button', { name: 'Cancel?' }).click();
    await expect.poll(() => sent(calls, 'PATCH auction_listings')).toEqual([{ status: 'cancelled' }]);
  });

  test('a red card counts for the next match only', async ({ page }) => {
    // Rice was sent off in Arsenal's last match, Van Dijk in one before Liverpool's last.
    await openMyTeam(page, { sentOff: [['p9', 'Arsenal', '2026-11-20T15:00:00Z'], ['p6', 'Liverpool', '2026-11-01T15:00:00Z']] });
    await expect(page.getByTestId('needs-attention')).toContainText('1 suspended', { timeout: 15000 });
    await page.getByTestId('needs-attention').click();
    await expect(page.getByTestId('status-reason-p9')).toHaveText('Red card');
    await expect(page.getByTestId('status-reason-p6')).toHaveCount(0);
  });

  test('desktop — clubs that are out are marked, but nobody is while no next match is known', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openMyTeam(page, { next: ['Arsenal', 'Chelsea'] });
    await expect(page.getByTestId('token-p14')).toContainText(/eliminated/i, { timeout: 15000 }); // Manchester City
    await expect(page.getByTestId('token-p8')).not.toContainText(/eliminated/i); // Arsenal
    await expect(page.getByTestId('token-p13')).not.toContainText(/eliminated/i); // Liverpool: no next match, but it lost no knockout tie
    await openMyTeam(page);
    await expect(page.getByTestId('token-p14')).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(500); // the marks arrive after the team
    await expect(page.getByTestId('pitch-view')).not.toContainText(/eliminated/i);
  });

  test('a team that could not be loaded says so, with a way to try again', async ({ page }) => {
    let down = true;
    await openMyTeam(page, { refuse: (method, table) => down && method === 'GET' && table === 'squads' });
    await expect(page.getByText(/could not load your squad/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/no squad built yet/i)).toHaveCount(0);
    down = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByTestId('mobile-pitch-token-p1')).toBeVisible();
    await expect(page.getByText(/could not load your squad/i)).toHaveCount(0);
  });

  test('desktop — a player is opened for trade from the list, and I am told when that fails', async ({ page }) => {
    let down = false;
    await page.setViewportSize({ width: 1280, height: 800 });
    const calls = await openMyTeam(page, { refuse: (method, table) => down && method === 'POST' && table === 'player_availability_flags' });
    await page.getByRole('button', { name: 'List', exact: true }).click();
    await page.getByRole('button', { name: 'LIST FOR TRADE', exact: true }).first().click();
    await expect.poll(() => sent(calls, 'POST player_availability_flags').map(a => a[0].player_id)).toEqual(['p1']);
    await expect(page.getByRole('button', { name: 'AUCTION' })).toHaveCount(0); // draft leagues only
    await expect(page.getByText('OPEN FOR TRADE', { exact: true })).toHaveCount(1);
    await expect(page.getByText(/could not be/i)).toHaveCount(0);
    down = true;
    await page.getByRole('button', { name: 'LIST FOR TRADE', exact: true }).last().click();
    await expect(page.getByText(/Wissa could not be opened for trade/i)).toBeVisible();
  });
});

// ── 3a. The lists of a draft league: before the season, and between rounds ────

test.describe('Round report — who scored what', () => {
  test.beforeEach(({ page }) => skipOnboarding(page));
  const manager = (page, name) => page.getByRole('button').filter({ hasText: name, visible: true });
  const player = (page, name) => page.locator('[role=button], [data-player]').filter({ hasText: name, visible: true }).last();
  const order = page => page.getByRole('button').filter({ hasText: /Demo Manager|Priya|Tom/, visible: true }).evaluateAll(rows => rows.map(r => r.textContent.match(/Demo Manager|Priya|Tom/)[0]).join(' '));
  const round = (page, n) => page.getByRole('button', { name: new RegExp(`^(Round )?${n}$`) }).click();
  const settledIn = page => expect(manager(page, 'Priya')).toContainText('45');

  test('opens on the last round, best first, with points won on bets', async ({ page }) => {
    await openReport(page);
    await settledIn(page);
    await expect.poll(() => order(page)).toBe('Tom Priya Demo Manager');
    await expect(manager(page, 'Tom')).toContainText('48');
    await expect(manager(page, 'Tom')).toContainText('incl. +10 bet');
    await expect(manager(page, 'Demo Manager')).toContainText('41');
    await expect(manager(page, 'Demo Manager')).toContainText('412'); // the whole season
    await expect(page.getByText('Manchester City', { exact: true })).toBeVisible();
  });

  test('a round that is over can be sent to a chat as a picture, one being played cannot', async ({ page }) => {
    await openReport(page);
    await settledIn(page);
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Share this round' });
    await expect(sheet.getByRole('img')).toHaveAttribute('alt', /, round 5\. Tom takes it\. Tom 48, Priya 45, Demo Manager 41$/);
    await sheet.getByRole('button', { name: 'Not now' }).click();
    await expect(sheet).toHaveCount(0);
  });

  test('another round shows that round', async ({ page }) => {
    await openReport(page);
    await settledIn(page);
    await round(page, 4);
    await expect.poll(() => order(page)).toBe('Demo Manager Priya Tom');
    await expect(manager(page, 'Demo Manager')).toContainText('60');
    await expect(page.getByText('Fulham', { exact: true })).toBeVisible();
    await expect(page.getByText('Manchester City', { exact: true })).toHaveCount(0);
  });

  test('a team shows who counted: captain, substitute, transfer costs and bench', async ({ page }) => {
    await openReport(page);
    await settledIn(page);
    await manager(page, 'Demo Manager').click();
    await expect(player(page, 'Palmer')).toContainText('16'); // 8, twice
    await expect(player(page, 'Andreas')).toContainText(/auto-sub/i);
    await expect(player(page, 'Isak')).toContainText('-1');
    await expect(page.getByText(/^Transfer (penalty|costs)$/i)).toBeVisible();
    await expect(page.getByText('−4', { exact: true })).toBeVisible();
    await expect(page.getByText('Van Dijk')).toBeVisible();
    await expect(page.getByText('Wissa')).toBeVisible();
  });

  test('a player shows what the points are for', async ({ page }) => {
    await openReport(page);
    await settledIn(page);
    await manager(page, 'Demo Manager').click();
    await player(page, 'Palmer').click();
    for (const [what, pts] of [['Goals', '+5'], ['Shots on target', '+1'], ['Captain ×2', '16']]) {
      await expect(page.locator('div').filter({ hasText: new RegExp(`^${what}\\${pts[0] === '+' ? pts : `x?${pts}`}$`, 'i') }).last()).toBeVisible();
    }
  });

  test('a team that arrives late does not show under another round', async ({ page }) => {
    await openReport(page);
    let release;
    const held = new Promise(done => { release = done; });
    await page.route('**/rest/v1/player_match_stats*F51*', async route => { await held; await route.fallback(); });
    await settledIn(page);
    await manager(page, 'Demo Manager').click();
    await round(page, 4);
    await expect(manager(page, 'Demo Manager')).toContainText('60');
    const late = page.waitForResponse(r => /player_match_stats.*F51/.test(r.url()));
    release();
    await late;
    await manager(page, 'Demo Manager').click();
    await expect(player(page, 'Saka')).toContainText('12');
  });

  for (const [what, table, when] of [['the rounds', 'matchday_deadlines', null], ['the points', 'fantasy_points', null], ['the teams', 'squads', null], ['a team', 'player_match_stats', 'Demo Manager']]) {
    test(`when ${what} cannot be read I am told, and can try again`, async ({ page }) => {
      let down = true;
      await openReport(page, { refuse: (method, name) => down && name === table });
      if (when) await manager(page, when).click();
      await expect(page.getByText(/could not load/i).first()).toBeVisible({ timeout: 10000 });
      await expect(page.getByText(/Scores pending|No completed/i)).toHaveCount(0);
      down = false;
      await page.getByRole('button', { name: 'Try again' }).first().click();
      if (when) await expect(player(page, 'Palmer')).toContainText('16');
      else await settledIn(page);
    });
  }

  test('while a round is played it shows the team that counts, with the armband of a captain who is not in it', async ({ page }) => {
    await openReport(page, { live: true, squad: { players: ['m1'], starting_xi: ['m1'] } }); // already changed for the next round
    await expect(manager(page, 'Demo Manager')).toContainText('~14');
    await expect(page.getByRole('button', { name: 'Share', exact: true })).toHaveCount(0);
    await manager(page, 'Demo Manager').click();
    await expect(player(page, 'Saka')).toContainText('10'); // 5.4 is 5, twice
    await expect(player(page, 'Mykolenko')).toContainText('4');
    await expect(page.getByText('Watkins')).toHaveCount(0);
  });

  test('before the first round it says when the report comes', async ({ page }) => {
    await openReport(page, { rows: { matchday_deadlines: [] } });
    await expect(page.getByText(/first (matchday|round)/i)).toBeVisible();
  });

  test('a round without points yet says so', async ({ page }) => {
    await openReport(page, { rows: { fantasy_points: [], bet_submissions: [] } });
    await expect(page.getByText(/scores pending|no points yet/i)).toBeVisible();
  });
});

test.describe('Transfers of the league — who bought whom', () => {
  test.beforeEach(({ page }) => skipOnboarding(page));
  const manager = (page, name) => page.locator('button[aria-expanded]').filter({ hasText: name });
  const wanted = page => page.locator('section, div').filter({ has: page.getByText(/^most wanted$/i) }).last().locator('xpath=ancestor-or-self::*[2]');
  const openAudit = async page => {
    await page.getByRole('button', { name: /^show/i }).click();
    await expect(page.getByText('DRAFT SETTLED: 3 squads allocated')).toBeVisible();
  };

  test('opens on the last round, with my own moves unfolded', async ({ page }) => {
    await openTransfers(page);
    await expect(manager(page, 'Priya')).toContainText('1 in · 1 out');
    await expect(manager(page, 'Demo Manager')).toHaveAttribute('aria-expanded', 'true');
    await expect(manager(page, 'Priya')).toHaveAttribute('aria-expanded', 'false');
    await expect(manager(page, 'Tom')).toHaveCount(0); // round 4
    await expect(page.getByText('Rice')).toHaveCount(0);
    await manager(page, 'Priya').click();
    await expect(page.getByText('Rice')).toBeVisible();
  });

  test('another round, and all rounds', async ({ page }) => {
    await openTransfers(page);
    await expect(manager(page, 'Priya')).toBeVisible();
    await page.getByRole('button', { name: /^(MD|Round) 4$/ }).click();
    await expect(manager(page, 'Tom')).toBeVisible();
    await expect(manager(page, 'Priya')).toHaveCount(0);
    await page.getByRole('button', { name: /^all$/i }).click();
    await expect(manager(page, /Priya|Tom|Demo Manager/)).toHaveCount(3); // what happened before the first round is not shown
    await page.getByRole('button', { name: /^(expand|open) all$/i }).last().click();
    await expect(page.getByText('Isak')).toBeVisible();
  });

  test('the players most wanted, by name, however slow the moves are', async ({ page }) => {
    await openTransfers(page, { draft: true, slowMoves: true });
    await expect(manager(page, 'Priya')).toBeVisible();
    await expect(wanted(page)).toContainText(/Haaland\D*3/); // on two draft lists and a wishlist
    await expect(wanted(page)).toContainText(/Wharton\D*1/);
  });

  test('in a league without a draft, the players bought most', async ({ page }) => {
    await openTransfers(page);
    await expect(wanted(page)).toContainText(/Saka\D*2/);
    await expect(page.getByText(/draft audit|how the draft went/i)).toHaveCount(0);
  });

  test('nobody has moved yet', async ({ page }) => {
    await openTransfers(page, { answers: { get_league_market_events: [] } });
    await expect(page.getByText(/no transfers yet/i)).toBeVisible();
  });

  for (const [what, table] of [['the moves', 'get_league_market_events'], ['the players', 'players'], ['the draft', 'gazette_entries']]) {
    test(`when ${what} cannot be read I am told, not that nobody moved`, async ({ page }) => {
      let broken = true;
      await openTransfers(page, { draft: true, refuse: (method, name) => broken && name === table });
      await expect(page.getByText(/could not load the transfers/i)).toBeVisible();
      await expect(page.getByText(/no transfers yet/i)).toHaveCount(0);
      broken = false;
      await page.getByRole('button', { name: 'Try again' }).click();
      await expect(manager(page, 'Priya')).toBeVisible();
    });
  }

  test('the season draft: order, contested players, every pick and what each asked for', async ({ page }) => {
    await openTransfers(page, { draft: true });
    await openAudit(page);
    await expect(page.getByText('1 manager enters with an incomplete squad')).toBeVisible();
    await expect(page.getByText(/wanted by 3 managers/)).toBeVisible();
    await page.getByRole('button', { name: /draft log|every pick/i }).first().click();
    await expect(page.getByText('Round 2', { exact: true })).toBeVisible();
    await expect(page.getByText('Isak').last()).toBeVisible();
    await page.getByRole('button', { name: /priority lists/i }).click();
    await expect(page.getByText(/^✓ won$/)).toHaveCount(3); // Haaland for me, Palmer and Isak for Tom
    await expect(page.getByText(/^→ Tom$/)).toHaveCount(1); // Palmer, on my list too
    await page.getByRole('button', { name: /full draft results/i }).click();
    await expect(page.getByText('13/15')).toBeVisible();
    await expect(page.getByText('2 missing')).toBeVisible();
  });

  test('a wishlist round: why a wish did not come true', async ({ page }) => {
    await openTransfers(page, { draft: true });
    await openAudit(page);
    await expect(page.getByText(/ran at the scheduled time/)).toBeVisible();
    await expect(page.getByText(/taken earlier in this draft by Priya/)).toBeVisible();
    await expect(page.getByText(/over budget/)).toBeVisible();
    await expect(page.getByText('unknown_player')).toHaveCount(0);
    await expect(page.getByText('Solanke')).toBeVisible(); // given so that Tom can play a formation
    await expect(page.getByText('+1', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /wishlists/i }).click();
    await expect(page.getByText(/^✓ gained$/)).toBeVisible();
    await expect(page.getByText(/^offered$/)).toBeVisible();
  });
});

test.describe('League statistics', () => {
  test.beforeEach(({ page }) => skipOnboarding(page));
  const part = (page, title) => page.locator('section').filter({ has: page.getByText(title, { exact: false }) }).last();
  const names = el => el.evaluate(e => (e.innerText.match(/Demo Manager|Priya/gi) ?? []).map(n => n.toLowerCase()).filter((n, i, all) => n !== all[i - 1]).join(' '));

  test('the totals count everybody, also in a big league', async ({ page }) => {
    await openStats(page);
    for (const [what, value] of [['Total', '208'], ['Avg|Average', '17'], ['Leader', '62']]) {
      await expect(page.locator('div').filter({ hasText: new RegExp(`^(${what})${value}$`, 'i') }).last()).toBeVisible();
    }
  });

  test('the season so far: the lines, the points by position, bets and transfer costs', async ({ page }) => {
    await openStats(page);
    const lines = part(page, /score progression/i);
    await expect(lines).toContainText(/Priya\s*56/i);
    await expect(lines).toContainText(/Demo Manager\s*52/i);
    const totals = part(page, /points by position/i);
    await expect(totals).toContainText('62');
    await expect(totals).toContainText('Guest 8'); // the eleventh
    await expect(totals.locator('[title^="Bets and trades: 10 "]').first()).toBeAttached();
    await expect(totals.locator('[title^="FWD: 3"]').first()).toBeAttached(); // 6 and 24, of which a little is the round being played
    await expect(totals).toContainText(/includes −4 for extra/i);
  });

  test('the best round of each manager, the best first', async ({ page }) => {
    await openStats(page);
    const best = part(page, /best single/i);
    await expect(best).toContainText('33');
    await expect(best).toContainText('26');
    expect(await names(best)).toBe('priya demo manager');
  });

  test('how often the captain was the best choice, and why', async ({ page }) => {
    await openStats(page);
    const captains = part(page, /captaincy/i);
    await expect(captains.getByText('1/2')).toHaveCount(2);
    const mine = captains.getByRole('button', { name: '1' }).filter({ visible: true });
    const first = (await names(captains)).startsWith('demo') ? mine.first() : mine.last();
    await first.click();
    await expect(captains).toContainText(/Striker scored 3 pts.*6 pts/);
  });

  test('points left on the bench, in total and by round', async ({ page }) => {
    await openStats(page);
    const bench = part(page, /missed pts|left on the bench/i);
    await expect(bench).toContainText(/Priya\s*9/);
    await expect(bench).toContainText(/Demo Manager\s*13/);
    expect(await names(bench)).toBe('priya demo manager');
    await bench.getByRole('button', { name: /^(Round )?1$/ }).click();
    await expect(bench).toContainText(/Demo Manager\s*10/);
  });

  test('value for money, with the price of this tournament', async ({ page }) => {
    await openStats(page);
    await expect(part(page, /pts per £M|points per £M/i)).toBeVisible();
    await expect(page.getByText('1.94')).toBeVisible(); // 62 points from 32 million
    const players = part(page, /value picks|worst player|best value/i);
    await expect(players).toContainText(/Mid Two[\s\S]*2\.17[\s\S]*Striker[\s\S]*17\s*10\.0\s*1\.70/);
    await page.getByRole('button', { name: /worst/i }).click();
    await expect(page.locator('section').filter({ hasText: /worst/i }).last()).toContainText(/Keeper One[\s\S]*0\.60[\s\S]*Striker/);
  });

  for (const [what, table] of [['the managers', 'league_members'], ['the points', 'fantasy_points'], ['the players', 'player_match_stats']]) {
    test(`when ${what} cannot be read I am told, not shown empty statistics`, async ({ page }) => {
      let down = false;
      await openStats(page, { refuse: (method, name, url) => down && name === table && (name !== 'league_members' || url.searchParams.has('order')) });
      await expect(page.getByText('1.94')).toBeVisible();
      down = true;
      await page.reload();
      await expect(page.getByText(/could not load/i).first()).toBeVisible({ timeout: 10000 });
      await expect(page.getByText(/available after|no match data/i)).toHaveCount(0);
      down = false;
      await page.getByRole('button', { name: 'Try again' }).first().click();
      await expect(page.getByText('1.94')).toBeVisible();
    });
  }

  test('before the first round it says when there is something to see', async ({ page }) => {
    await openStats(page, { played: false });
    await expect(page.getByText(/first (completed|scored) (matchday|round)|first round/i).first()).toBeVisible();
  });
});

test.describe('Draft lists — what I want is what is saved', () => {
  const wait = async (page, seconds) => { await page.clock.runFor(seconds * 1000); await page.waitForTimeout(150); };

  const openWishlist = async (page, { status, sub, answers, ...more } = {}) => {
    const calls = await mockMyTeam(page, {
      draft: true, rivals: [['u2', ['m1']]], ...more,
      rows: { users: [{ id: 'u2', username: 'Priya' }], wishlist_draft_submissions: sub ? [{ league_id: MOCK_LEAGUE_ID, round_number: 4, status: 'pending', target_ids: [], drop_ids: [], ...sub }] : [], ...more.rows },
      answers: {
        get_wishlist_draft_status: { available: true, round_number: 4, phase: 'pre_draft', mode: 'auto', scheduled_at: '2027-01-15T18:00:00Z', max_targets: 4, max_drops: 2, ...status },
        submit_wishlist_draft: { ok: true }, ...answers,
      },
    });
    await skipOnboarding(page);
    await page.clock.install();
    await page.goto(`/league/${MOCK_LEAGUE_ID}/wishlist`);
    return { saved: () => calls.filter(c => c.name === 'submit_wishlist_draft').map(c => [c.args.p_target_ids, c.args.p_drop_ids]) };
  };
  const ready = page => expect(page.getByText(/Your Targets/)).toBeVisible({ timeout: 15000 });
  const add = (page, name) => page.getByLabel(`Add ${name} to wishlist`, { exact: true }).click();
  const release = (page, name) => page.locator('label', { hasText: name }).getByRole('checkbox').click();
  const remove = (page, at = 0) => page.locator('button', { hasText: '✕' }).nth(at).click();
  const SAVED = { target_ids: ['m4', 'm1'], drop_ids: ['p15'] };

  test('wishlist — opens as I left it, without what is no longer true, and saves nothing by itself', async ({ page }) => {
    const { saved } = await openWishlist(page, { sub: { target_ids: ['m4', 'p8', 'm1'], drop_ids: ['p15', 'm2'] } });
    await ready(page);
    await expect(page.getByText('Your Targets — 2/4')).toBeVisible();
    await expect(page.getByText('Willing to Release — 1/2')).toBeVisible();
    await expect(page.getByTestId('main-content')).toContainText(/1MIDOdegaard.*2FWDWatkins.*Owned by Priya/s);
    await wait(page, 40);
    expect(saved()).toEqual([]);
  });

  test('wishlist — what I change is saved by itself, once, in my order', async ({ page }) => {
    const { saved } = await openWishlist(page, { sub: SAVED });
    await ready(page);
    await add(page, 'Wharton');
    await page.locator('button', { hasText: '▲' }).nth(2).click();
    await release(page, 'Andreas');
    await wait(page, 4);
    expect(saved()).toEqual([[['m4', 'm5', 'm1'], ['p15', 'p12']]]);
    await expect(page.getByText(/^Saved \d/)).toBeVisible();
    await expect(page.getByRole('checkbox', { disabled: true }).first()).toBeAttached(); // two is the most
  });

  test('wishlist — taking off the last player and the last release is saved too', async ({ page }) => {
    const { saved } = await openWishlist(page, { sub: { target_ids: ['m4'], drop_ids: ['p15'] } });
    await ready(page);
    await remove(page);
    await release(page, 'Wissa');
    await wait(page, 4);
    expect(saved().at(-1)).toEqual([[], []]);
  });

  test('wishlist — leaving right after a change still saves that change', async ({ page }) => {
    const { saved } = await openWishlist(page, { sub: SAVED });
    await ready(page);
    await add(page, 'Wharton');
    await page.waitForTimeout(300);
    await add(page, 'Munoz');
    await page.evaluate(() => { history.pushState({}, '', '/home'); dispatchEvent(new PopStateEvent('popstate')); });
    await expect.poll(() => saved().at(-1), { timeout: 1500 }).toEqual([['m4', 'm1', 'm5', 'm6'], ['p15']]); // at once, not after the usual wait
  });

  test('wishlist — a save that fails is tried again with what is on the screen', async ({ page }) => {
    let down = true;
    const { saved } = await openWishlist(page, { sub: SAVED, refuse: (method, name) => down && name === 'submit_wishlist_draft' });
    await ready(page);
    await add(page, 'Wharton');
    await wait(page, 4);
    await expect(page.getByText(/not saved|save failed/i)).toBeVisible();
    down = false;
    const before = saved().length;
    await wait(page, 31);
    expect(saved().slice(before)).toEqual([[['m4', 'm1', 'm5'], ['p15']]]);
  });

  for (const [what, refuse] of [
    ['the player list', (method, name) => name === 'players'],
    ['my team', (method, name) => name === 'squads'],
    ['my saved list', (method, name) => name === 'wishlist_draft_submissions'],
    ['the draft of this round', (method, name) => name === 'get_wishlist_draft_status'],
  ]) {
    test(`wishlist — when ${what} cannot be read I am told, and my list is left alone`, async ({ page }) => {
      let down = true;
      const { saved } = await openWishlist(page, { sub: SAVED, refuse: (...a) => down && refuse(...a) });
      await expect(page.getByText('Could not load your wishlist')).toBeVisible({ timeout: 15000 });
      await wait(page, 40);
      expect(saved()).toEqual([]);
      down = false;
      await page.getByRole('button', { name: 'Try again' }).click();
      await expect(page.getByText('Your Targets — 2/4')).toBeVisible();
    });
  }

  test('wishlist — sending it shows the list and when the draft runs, and I can still change it', async ({ page }) => {
    const { saved } = await openWishlist(page, { sub: SAVED });
    await ready(page);
    await page.getByRole('button', { name: 'Submit (2 targets, 1 releases)' }).click();
    await expect(page.getByText('Wishlist Submitted')).toBeVisible();
    await expect(page.getByText(/2 targets ranked, 1 player released for round 4\. Draft runs .*15/)).toBeVisible();
    expect(saved()).toEqual([[SAVED.target_ids, SAVED.drop_ids]]);
    await page.getByRole('button', { name: 'Edit list' }).click();
    await ready(page);
  });

  test('wishlist — when the draft starts while I am changing my list, I am told and the list closes', async ({ page }) => {
    let phase = 'pre_draft';
    await openWishlist(page, { sub: SAVED, answers: {
      get_wishlist_draft_status: () => ({ available: true, round_number: 4, phase, mode: 'manual', max_targets: 4, max_drops: 2 }),
      submit_wishlist_draft: { ok: false, code: 'DRAFT_RUNNING', error: 'The draft is running right now — wishlists are locked for a minute' },
    } });
    await ready(page);
    phase = 'running';
    await add(page, 'Wharton');
    await wait(page, 4);
    await expect(page.getByText('Draft running — list locked')).toBeVisible();
  });

  for (const [phase, words] of [['free_market', /free market\. Your list is kept/], ['awaiting_round', /Preparing for the next round/]]) {
    test(`wishlist — says what happens this round (${phase})`, async ({ page }) => {
      await openWishlist(page, { status: { phase, carried_over_from: 3 } });
      await ready(page);
      await expect(page.getByText(words)).toBeVisible();
      await expect(page.getByText(/Carried over from round 3/)).toBeVisible();
    });
  }

  test('wishlist — the round in the header can be read', async ({ page }) => {
    await openWishlist(page);
    await ready(page);
    const colour = await page.getByText('Round 4', { exact: true }).evaluate(e => getComputedStyle(e).color.match(/\d+/g).slice(0, 3).map(Number));
    expect(Math.max(...colour)).toBeLessThan(120); // dark on the white header
  });

  test('wishlist — I find players by name, position and club, and never my own', async ({ page }) => {
    await openWishlist(page);
    await ready(page);
    const pool = page.getByTitle('Add to wishlist');
    await expect(pool).toHaveCount(6);
    await page.getByRole('button', { name: 'FWD', exact: true }).click();
    await expect(pool).toHaveCount(3);
    await page.getByRole('button', { name: 'Club ▾' }).click();
    await page.getByRole('checkbox', { name: 'Aston Villa' }).click();
    await page.getByRole('button', { name: 'Show 1 Club' }).click();
    await expect(pool).toHaveCount(1);
    await page.getByPlaceholder('Search players...').fill('solanke');
    await expect(page.getByText('No players found')).toBeVisible();
  });

  const openDraft = async (page, { sub, ...more } = {}) => {
    const pool = [['m1', 'Watkins', 'FWD', 'Aston Villa'], ['m2', 'Gyökeres', 'FWD', 'Arsenal'], ['m4', 'Odegaard', 'MID', 'Arsenal'], ['m5', 'Wharton', 'MID', 'Crystal Palace'], ['m6', 'Munoz', 'DEF', 'Crystal Palace'],
      ...[1, 2, 3, 4].map(n => [`g${n}`, `Keeper ${n}`, 'GK', 'Fulham'])].map(([id, name, position, club]) => ({ id, name, position, club, price: 5 }));
    const calls = await mockMyTeam(page, { league: { league_mode: 'draft', format: 'noduplicate', ...more.league }, owned: null, ...more,
      rows: { draft_submissions: sub ? [{ league_id: MOCK_LEAGUE_ID, phase: 'group', status: 'pending', player_ids: sub }] : [], ...more.rows }, answers: { get_cup_available_players: pool, ...more.answers } });
    await skipOnboarding(page);
    await page.clock.install();
    await page.goto(`/league/${MOCK_LEAGUE_ID}/draft`);
    const rows = () => calls.filter(c => c.name === 'POST draft_submissions').map(c => [c.args].flat()[0]);
    return { rows, saved: () => rows().map(r => r.player_ids) };
  };
  const listed = (page, n) => expect(page.getByText(new RegExp(`Your List — ${n}/`))).toBeVisible({ timeout: 15000 });
  const pick = async (page, name) => { await page.getByRole('button', { name: new RegExp(name) }).first().click(); await page.getByRole('button', { name: 'Add to List' }).click(); };

  test('first draft — my list opens as I left it, and what I change is saved', async ({ page }) => {
    const { saved } = await openDraft(page, { sub: ['m4', 'm1'] });
    await listed(page, 2);
    await wait(page, 40);
    expect(saved()).toEqual([]);
    await pick(page, 'Wharton');
    await page.locator('button', { hasText: '▲' }).nth(1).click();
    await wait(page, 4);
    expect(saved()).toEqual([['m1', 'm4', 'm5']]);
  });

  test('first draft — taking off the last player is saved too', async ({ page }) => {
    const { saved } = await openDraft(page, { sub: ['m4'] });
    await listed(page, 1);
    await remove(page);
    await wait(page, 4);
    expect(saved()).toEqual([[]]);
  });

  for (const [what, table] of [['the player list', 'get_cup_available_players'], ['my saved list', 'draft_submissions'], ['whether the draft has run', 'draft_allocations']]) {
    test(`first draft — when ${what} cannot be read I am told, and my list is left alone`, async ({ page }) => {
      let down = true;
      const { saved } = await openDraft(page, { sub: ['m4', 'm1'], refuse: (method, name) => down && name === table });
      await expect(page.getByText('Could not load your draft list')).toBeVisible({ timeout: 15000 });
      await wait(page, 40);
      expect(saved()).toEqual([]);
      down = false;
      await page.getByRole('button', { name: 'Try again' }).click();
      await listed(page, 2);
    });
  }

  test('first draft — the league admin only sees my list as sent when I press Submit', async ({ page }) => {
    const { rows } = await openDraft(page, { sub: ['m4'] });
    await listed(page, 1);
    await pick(page, 'Wharton');
    await wait(page, 4);
    expect(rows().map(r => !!r.submitted_at)).toEqual([false]);
    await page.getByRole('button', { name: /^Submit List/ }).click();
    await expect(page.getByText('Draft Submitted')).toBeVisible();
    expect(rows().map(r => !!r.submitted_at)).toEqual([false, true]);
  });

  test('first draft — a page left open does not reopen a list that the draft has used', async ({ page }) => {
    const { rows } = await openDraft(page, { sub: ['m4'] });
    await listed(page, 1);
    await pick(page, 'Wharton');
    await wait(page, 4);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).not.toHaveProperty('status');
  });

  test('first draft — a name is found without its accents', async ({ page }) => {
    await openDraft(page);
    await listed(page, 0);
    await page.getByPlaceholder('Search players...').fill('gyokeres');
    await expect(page.getByText('Gyökeres')).toBeVisible();
  });

  test('first draft — Auto-Fill keeps what I chose first and takes no more keepers than fit', async ({ page }) => {
    const { saved } = await openDraft(page, { sub: ['m4'] });
    await listed(page, 1);
    await page.getByRole('button', { name: /Auto-Fill/ }).click();
    await page.getByRole('button', { name: /^Submit List/ }).click();
    await expect(page.getByText('Draft Submitted')).toBeVisible();
    const list = saved().at(-1);
    expect(list[0]).toBe('m4');
    expect(new Set(list).size).toBe(list.length);
    expect(list.filter(id => id.startsWith('g')).length).toBeLessThanOrEqual(4);
    expect(list).toEqual(expect.arrayContaining(['m1', 'm2', 'm5', 'm6']));
  });

  test('first draft — a swipe over my list scrolls, only the handle drags', async ({ page }) => {
    await openDraft(page, { sub: ['m4', 'm1'] });
    await listed(page, 2);
    const row = page.locator('div', { has: page.locator('button', { hasText: '✕' }) }).last();
    expect(await row.evaluate(e => getComputedStyle(e).touchAction)).not.toBe('none');
  });

  test('first draft — after the draft has run I land in the league', async ({ page }) => {
    await openDraft(page, { draft: true });
    await expect(page).toHaveURL(new RegExp(`/league/${MOCK_LEAGUE_ID}$`), { timeout: 15000 });
  });
});

// ── 3b. A Clubhouse with leagues, people and settings (fixed answers) ─────────
test.describe('Clubhouse — leagues, people and settings', () => {
  const open = async (page, opts, at = '') => {
    const club = await mockClubhouse(page, opts);
    await skipOnboarding(page);
    await page.goto(`/clubhouse/${CLUB}${at}`);
    await expect(page.getByRole('heading', { name: 'TEST_Club', level: 1 })).toBeVisible({ timeout: 15000 });
    return club;
  };
  const main = page => page.getByTestId('main-content');
  const card = (page, name) => main(page).getByRole('button', { name: new RegExp(`${name}.*Enter`) });
  const goTo = (page, name) => main(page).getByRole('button', { name, exact: true }).click();
  const person = (page, name) => main(page).getByTestId('member').filter({ hasText: name });
  const said = (page, text) => expect(main(page).getByText(text)).toBeVisible();

  test('each league card says where I stand, and the header how I do in all of them', async ({ page }) => {
    await open(page);
    await said(page, /Clubhouse · 4 leagues/i);
    await expect(card(page, 'TEST_Sunday')).toContainText('2nd of 3 · 412 pts · 18 behind Priya');
    await expect(card(page, 'TEST_Grid')).toContainText('1st of 2 · 90 pts · 13 clear of Tom');
    await expect(card(page, 'TEST_Court')).toContainText('Only entry · 0 pts');
    await expect(card(page, 'TEST_Last year')).toContainText(/finished/i);
    await said(page, 'You lead 1 of 2 leagues · 13 pts ahead of Tom');
  });

  for (const [name, address] of [['TEST_Sunday', '/league/L1'], ['TEST_Grid', '/f1/P1'], ['TEST_Court', '/tennis']]) {
    test(`${name} opens from its card`, async ({ page }) => {
      await open(page);
      await card(page, name).click();
      await expect(page).toHaveURL(new RegExp(`${address}($|\\?)`));
      if (address === '/tennis') expect(await page.evaluate(() => Object.values(localStorage))).toContain('B1');
    });
  }

  test('alone in a Clubhouse I am asked to bring someone, with a bet or a link', async ({ page }) => {
    await open(page, { alone: true });
    await said(page, 'It is just you in here');
    await goTo(page, 'Share a link instead');
    await expect(page.getByRole('dialog')).toContainText('TEST_C1-CODE');
    await page.keyboard.press('Escape');
    await goTo(page, 'Invite with a bet');
    await expect(page).toHaveURL(/\/bets\?new=1&circle=TEST_C1/);
  });

  test('a Clubhouse without leagues offers to make one', async ({ page }) => {
    await open(page, { leagues: { football: [], f1: [], tennis: [] } });
    await expect(main(page).getByText('It is just you in here')).toHaveCount(0);
    await said(page, 'No competitions yet');
    await goTo(page, 'Create a competition →');
    await expect(page.getByRole('dialog', { name: 'New competition' })).toBeVisible();
  });

  test('while a Clubhouse is loading it does not say I am alone or that there are no leagues', async ({ page }) => {
    const { release } = await open(page, { slow: ['get_clubhouse_competitions'] });
    await page.waitForTimeout(800);
    await expect(main(page).getByText(/It is just you|No competitions yet/)).toHaveCount(0);
    release();
    await expect(card(page, 'TEST_Sunday')).toBeVisible();
  });

  test('when the leagues cannot be read I am told, and can try again', async ({ page }) => {
    let broken = true;
    await open(page, { refuse: name => broken && name === 'get_clubhouse_competitions' });
    await said(page, 'Could not load this Clubhouse');
    await expect(main(page).getByText(/It is just you|No competitions yet/)).toHaveCount(0);
    broken = false;
    await goTo(page, 'Try again');
    await expect(card(page, 'TEST_Sunday')).toBeVisible();
  });

  test('when my Clubhouses cannot be read I am not asked to create my first one', async ({ page }) => {
    let broken = true;
    await mockClubhouse(page, { refuse: name => broken && name === 'circle_members' });
    await skipOnboarding(page);
    await page.goto(`/clubhouse/${CLUB}`);
    await said(page, 'Could not load your Clubhouses');
    broken = false;
    await goTo(page, 'Try again');
    await expect(card(page, 'TEST_Sunday')).toBeVisible();
  });

  test('People shows the owner first, bets won and trophies, and lets me challenge someone', async ({ page }) => {
    await open(page);
    await goTo(page, 'People');
    await expect(main(page).getByTestId('member')).toHaveText([/demo.*OWNER.*Joined Nov 1, 2026.*0\/1/s, /Priya.*2\/3.*4\s*TROPHIES/s, /Tom.*0\/0/s]);
    await expect(person(page, 'demo').getByRole('button')).toHaveCount(0);
    await person(page, 'Priya').getByRole('button', { name: 'Challenge Priya' }).click();
    await expect(page).toHaveURL(/\/bets\?circle=TEST_C1&opponent=u2/);
  });

  test('removing someone asks first, and tells me when it was refused', async ({ page }) => {
    let broken = true;
    const { sent } = await open(page, { refuse: name => broken && name === 'kick_circle_member' }, '?tab=people');
    const remove = () => person(page, 'Tom').getByRole('button', { name: /kick|remove/i }).click();
    const sure = name => page.getByRole('dialog').getByRole('button', { name, exact: true }).click();
    await remove();
    await expect(page.getByRole('dialog')).toContainText('Tom');
    await sure('Cancel');
    expect(sent('kick_circle_member')).toEqual([]);
    await remove();
    await sure('Remove');
    await said(page, /Tom could not be removed/);
    await expect(person(page, 'Tom')).toBeVisible();
    broken = false;
    await remove();
    await sure('Remove');
    await expect(person(page, 'Tom')).toHaveCount(0);
    await expect(person(page, 'Priya')).toBeVisible();
    expect(sent('kick_circle_member').at(-1)).toEqual({ p_circle_id: CLUB, p_user_id: 'u3' });
  });

  test('a member who is not the owner cannot remove people or open the settings', async ({ page }) => {
    await open(page, { owner: false }, '?tab=settings');
    await expect(card(page, 'TEST_Sunday')).toBeVisible(); // the settings address shows the leagues
    await expect(page.getByLabel('Clubhouse settings')).toHaveCount(0);
    await goTo(page, 'People');
    await expect(main(page).getByTestId('member')).toHaveCount(3);
    await expect(main(page).getByRole('button', { name: /kick|remove/i })).toHaveCount(0);
  });

  test('an address with a tab that does not exist shows the leagues', async ({ page }) => {
    await open(page, {}, '?tab=nothing');
    await expect(card(page, 'TEST_Sunday')).toBeVisible();
  });

  test('the owner changes the name, is told it is saved, and what was refused', async ({ page }) => {
    let broken = true;
    const { sent } = await open(page, { refuse: name => broken && name === 'update_circle_settings' });
    await page.getByLabel('Clubhouse settings').click();
    const name = main(page).getByRole('textbox').first();
    await expect(name).toHaveValue('TEST_Club');
    await expect(main(page).getByRole('button', { name: 'SAVE' })).toBeDisabled();
    await name.fill('TEST_Renamed');
    await goTo(page, 'SAVE');
    await said(page, 'Refused by the test');
    broken = false;
    await goTo(page, 'SAVE');
    await said(page, 'Saved');
    await expect(main(page).getByText('Saved')).toHaveCSS('color', 'rgb(22, 101, 52)'); // green, not the red of a failure
    await expect(page.getByRole('heading', { name: 'TEST_Renamed', level: 1 })).toBeVisible();
    expect(sent('update_circle_settings').at(-1)).toMatchObject({ p_circle_id: CLUB, p_name: 'TEST_Renamed', p_archived: null });
  });

  test('settings switch on and off, and go back with a message when the change is refused', async ({ page }) => {
    let broken = false;
    const { sent } = await open(page, { refuse: name => broken && name === 'update_circle_settings' }, '?tab=settings');
    const toggle = i => main(page).getByRole('switch').nth(i);
    await expect(toggle(0)).toHaveAttribute('aria-checked', 'false');
    await expect(toggle(1)).toHaveAttribute('aria-checked', 'true');
    await toggle(0).click();
    await expect.poll(() => sent('update_circle_settings').at(-1)).toMatchObject({ p_is_public: true, p_p2p_enabled: null });
    await said(page, /Public$/);
    broken = true;
    await toggle(1).click();
    await expect.poll(() => sent('update_circle_settings').at(-1)).toMatchObject({ p_is_public: null, p_p2p_enabled: false });
    await said(page, 'Refused by the test');
    await expect(toggle(1)).toHaveAttribute('aria-checked', 'true');
  });

  test('archiving a Clubhouse asks first, bringing it back does not', async ({ page }) => {
    const { sent } = await open(page, {}, '?tab=settings');
    const toggle = main(page).getByRole('switch').nth(2);
    await toggle.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    expect(sent('update_circle_settings')).toEqual([]);
    await toggle.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Archive', exact: true }).click();
    await said(page, /^ARCHIVED/);
    await toggle.click();
    await expect(main(page).getByText(/^ARCHIVED/)).toHaveCount(0);
    await expect.poll(() => sent('update_circle_settings').map(a => a.p_archived)).toEqual([true, false]);
  });

  test('the owner links a league he already had', async ({ page }) => {
    let refused = { error: 'NOT_COMMISSIONER' };
    const { sent } = await open(page, { answers: {
      get_owner_linkable_leagues: [{ id: 'L7', name: 'TEST_Old league', format: 'Classic' }],
      link_league_to_circle: () => refused ?? { ok: true },
    } }, '?tab=settings');
    await goTo(page, '+ LINK AN EXISTING LEAGUE →');
    await said(page, 'TEST_Old league');
    await goTo(page, 'LINK');
    await said(page, 'You must be commissioner of that league.');
    refused = null;
    await goTo(page, 'LINK');
    await said(page, 'League linked');
    await expect(main(page).getByText('League linked')).toHaveCSS('color', 'rgb(22, 101, 52)');
    await expect(main(page).getByText('TEST_Old league')).toHaveCount(0);
    expect(sent('link_league_to_circle').at(-1)).toEqual({ p_circle_id: CLUB, p_league_id: 'L7' });
  });

  test('the owner names a league admin and takes it back', async ({ page }) => {
    let admins = [];
    const { sent } = await open(page, { answers: {
      get_circle_competition_admins: () => ({ leagues: [{ id: 'L1', name: 'TEST_Sunday', creator_username: 'Priya', assigned_admins: admins }], f1: [], tennis: [] }),
      set_competition_admin: a => { admins = [{ user_id: a.p_user_id, username: 'Tom' }]; return { ok: true }; },
      remove_competition_admin: () => { admins = []; return { ok: true }; },
    } }, '?tab=settings');
    await goTo(page, '+ MANAGE COMPETITION ADMINS →');
    await said(page, 'Creator: Priya');
    await expect(main(page).getByRole('button', { name: 'ADD' })).toBeDisabled();
    await main(page).getByRole('combobox').selectOption({ label: 'Tom' });
    await goTo(page, 'ADD');
    const remove = main(page).getByRole('button', { name: /^(×|Remove Tom)$/ });
    await expect(remove).toBeVisible();
    await expect(main(page).getByRole('option', { name: 'Tom' })).toHaveCount(0);
    expect(sent('set_competition_admin')).toEqual([{ p_circle_id: CLUB, p_competition_type: 'league', p_competition_id: 'L1', p_user_id: 'u3' }]);
    await remove.click();
    await expect(remove).toHaveCount(0);
    expect(sent('remove_competition_admin')).toEqual([{ p_circle_id: CLUB, p_competition_type: 'league', p_competition_id: 'L1', p_user_id: 'u3' }]);
  });

  test('settings are those of the Clubhouse on screen after I switch', async ({ page }) => {
    await open(page, { clubs: [['TEST_C2', 'TEST_Other']] }, '?tab=settings');
    await expect(main(page).getByRole('textbox').first()).toHaveValue('TEST_Club');
    await page.evaluate(() => { history.pushState({}, '', '/clubhouse/TEST_C2'); dispatchEvent(new PopStateEvent('popstate')); });
    await expect(page.getByRole('heading', { name: 'TEST_Other', level: 1 })).toBeVisible();
    await expect(main(page).getByRole('textbox').first()).toHaveValue('TEST_Other');
  });

  test('an address of a Clubhouse I am not in takes me to mine and says so, without asking the server again and again', async ({ page }) => {
    const { sent } = await mockClubhouse(page);
    await skipOnboarding(page);
    await page.goto('/clubhouse/GONE');
    await said(page, 'You are not in that Clubhouse. Ask for an invite to get in.');
    await expect(page).toHaveURL(new RegExp(`/clubhouse/${CLUB}$`));
    await expect(card(page, 'TEST_Sunday')).toBeVisible();
    await page.waitForTimeout(1500);
    expect(sent('get_clubhouse_competitions').length).toBeLessThan(4);
  });

  test('an invite link lets me in, and a wrong code says so', async ({ page }) => {
    const { sent } = await mockClubhouse(page, { answers: { join_circle_by_code: a => (a.p_code === 'GOOD' ? { circle_id: CLUB } : { error: 'INVALID_CODE' }) } });
    await skipOnboarding(page);
    await page.goto('/clubhouse?circleCode=bad');
    await said(page, /That invite code was not found/);
    await page.goto('/clubhouse?circleCode=good');
    await expect(page).toHaveURL(new RegExp(`/clubhouse/${CLUB}$`));
    await expect(card(page, 'TEST_Sunday')).toBeVisible();
    expect(sent('join_circle_by_code').map(a => a.p_code)).toEqual(['BAD', 'GOOD']);
  });

  const notice = (id, type, payload, source_type = 'p2p_bet') => ({ id, type, payload, source_type, source_id: 'S1', circle_id: CLUB, read_at: null, created_at: new Date().toISOString() });
  for (const [what, n, text, lands] of [
    ['a bet I must settle', notice('n1', 'result_needed', { question: 'Who wins?' }), 'Say who won: Who wins?', async page => { await expect(page).toHaveURL(/\/bets$/); }],
    ['a league', notice('n2', 'other', { headline: 'TEST_News' }, 'league'), 'TEST_News', async page => { await expect(page).toHaveURL(/\/league\/S1/); }],
    ['a friend who reacted', notice('n3', 'friend_reacted', { actor_id: 'u2', emoji: '🔥', message_id: 'm1' }), 'Priya reacted 🔥 to your message', async page => { await expect(page.getByPlaceholder('Message the Room…')).toBeVisible(); await expect(card(page, 'TEST_Sunday')).toHaveCount(0); }],
    ['the paper', notice('n4', 'frontpage_edition', { headline: 'TEST_Edition', edition_date: '2026-12-20' }), 'TEST_Edition', async page => { await expect(main(page).getByRole('button', { name: '← Back to Leagues' })).toBeVisible(); }],
  ]) {
    test(`a notice about ${what} says what it is and takes me there`, async ({ page }) => {
      const { calls } = await open(page, { rows: { clubhouse_notifications: [n] } });
      await page.getByRole('button', { name: 'Notifications, 1 unread' }).first().click();
      await page.getByText(text).click();
      await lands(page);
      await expect.poll(() => calls.map(c => c.name)).toContain('PATCH clubhouse_notifications');
    });
  }

  test('O Jornal goes back to where I opened it', async ({ page }) => {
    await open(page);
    await main(page).getByRole('button', { name: /Ler O Jornal/ }).click();
    await expect(card(page, 'TEST_Sunday')).toHaveCount(0);
    await goTo(page, '← Back to Leagues');
    await expect(card(page, 'TEST_Sunday')).toBeVisible();
  });
});

// The Room, answered from a fixed test Clubhouse (no live data needed).
async function openRoom(page, on = '') {
  const U = '00000000-0000-0000-0000-000000000000';
  const circle = { id: 'TEST_C1', name: 'TEST_Club', invite_code: 'TEST', is_public: false, p2p_betting_enabled: true, created_by: U, created_at: '2026-11-01T00:00:00Z', archived: false };
  const TABLE = {
    circle_members: [{ role: 'owner', user_id: U, circle_id: circle.id, circles: circle, users: { id: U, username: 'demo' } }],
    clubhouse_channels: [{ id: 'TEST_CH1', is_default: true, circle_id: circle.id, created_at: '2026-11-01T00:00:00Z' }],
    clubhouse_messages: Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, user_id: i % 2 ? U : 'u2', content: `Message ${i}`, created_at: new Date(Date.UTC(2026, 10, 20, 10, i)).toISOString(), kind: 'text', bet_ref: null })),
    users: [{ id: U, username: 'demo' }, { id: 'u2', username: 'Rui' }],
  };
  const RPC = { get_circle_feed: [], get_clubhouse_competitions: { football: [], f1: [], tennis: [] }, get_circle_meta_standings: [] };
  await page.route(/\/rest\/v1\//, async route => {
    const m = new URL(route.request().url()).pathname.match(/\/rest\/v1\/(rpc\/)?([^/?]+)/);
    const single = (route.request().headers()['accept'] || '').includes('pgrst.object');
    let body = m?.[1] ? (RPC[m[2]] ?? null) : (TABLE[m?.[2]] ?? []);
    if (single) body = Array.isArray(body) ? (body[0] ?? null) : body;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.goto(`/clubhouse/${circle.id}?tab=room${on}`);
  await waitForContent(page);
}

// ── 3c. The Bets screen (fixed answers) ───────────────────────────────────────
test.describe('Bets — what is waiting, in play and settled', () => {
  const open = async (page, opts, at = '') => {
    const bets = await mockBets(page, opts);
    await skipOnboarding(page);
    await page.goto(`/bets${at}`);
    await expect(page.getByRole('region', { name: 'New bet' })).toBeVisible({ timeout: 15000 });
    return bets;
  };
  const part = (page, name) => page.getByRole('region', { name, exact: true });
  const act = (page, where, name) => part(page, where).getByRole('button', { name, exact: true }).click();
  const say = (page, text) => part(page, 'New bet').getByRole('textbox', { name: 'What the bet is' }).fill(text);
  const toast = (page, text) => expect(page.getByRole('status').filter({ hasText: text })).toBeVisible();

  test('every bet is in the group it belongs to', async ({ page }) => {
    await open(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('3 bets are waiting on you.');
    const waiting = part(page, 'Waiting on you');
    await expect(waiting).toContainText(/Priya bet you.*Spurs lose on Saturday.*easy money/s);
    await expect(waiting).toContainText(/Priya says Priya won.*It rains at the final/s);
    await expect(waiting).toContainText(/3 in · whole clubhouse.*Who wins the derby/s);
    await expect(part(page, 'Live now')).toContainText(/Tom is late on Sunday.*vs Tom.*How many goals/s);
    const result = part(page, 'Waiting for a result');
    await expect(result).toContainText(/Ramos starts.*Disputed/s);
    await expect(result).toContainText(/Arsenal win the cup.*waiting for Priya to take it/s);
    await expect(result).toContainText(/First red card.*betting closed/s);
    await expect(part(page, 'Settled')).toContainText(/Priya scores more.*Won.*\+50.*Tom cooks.*Lost.*-50.*Who scores more.*Returned/s);
    await expect(page.getByTestId('main-content')).toContainText(/In play\s*2.*On the table\s*120.*Duels, last 30 days\s*0.*Duels won\s*1 of 2/s);
  });

  for (const [where, question, button, call, args, said] of [
    ['Waiting on you', 'Spurs lose on Saturday', 'Take it', 'accept_p2p_challenge', { p_challenge_id: 'd1' }, 'Bet taken'],
    ['Waiting on you', 'It rains at the final', 'Confirm', 'confirm_freeform_result', { p_challenge_id: 'd3' }, 'Confirmed'],
    ['Waiting on you', 'It rains at the final', 'Dispute', 'dispute_freeform_result', { p_challenge_id: 'd3' }, 'Disputed'],
    ['Waiting on you', 'Who wins the derby', 'Join', 'join_p2p_bet', { p_bet_id: 'g1' }, 'Joined'],
    ['Waiting for a result', 'Arsenal win the cup', 'Cancel', 'cancel_p2p_challenge', { p_challenge_id: 'd4' }, 'coins returned'],
    ['Live now', 'How many goals', 'Close', 'close_p2p_bet', { p_bet_id: 'g2' }, 'declare the result'],
  ]) {
    test(`"${button}" on "${question}" does just that`, async ({ page }) => {
      const only = { duels: [], groups: {} };
      const from = { d1: duel('d1', question, 'u2', ME), d3: duel('d3', question, 'u2', ME, { status: 'accepted', proposed_by: 'u2', proposed_winner_id: 'u2' }), d4: duel('d4', question, ME, 'u2') };
      const id = Object.values(args)[0];
      if (from[id]) only.duels = [from[id]];
      else only.groups = { [CLUB]: [group(id, question, id === 'g1' ? { can_take: true } : { creator_id: ME, is_participant: true })] };
      const { sent } = await open(page, only);
      await expect(part(page, where)).toContainText(question);
      await act(page, where, button);
      await toast(page, said);
      expect(sent(call)).toEqual([args]);
    });
  }

  const TWO = [{ user_id: 'u2', username: 'Priya' }, { user_id: 'u3', username: 'Tom' }];
  const RIGHT = { p2p_bet_participants: [{ bet_id: 'g5', user_id: 'u3', answer_text: '12 minutes', is_winner: true }, { bet_id: 'g5', user_id: 'u2', answer_text: 'never', is_winner: false }] };
  const over = group('g5', 'Is Tom late?', { status: 'resolved', is_participant: true, answer_mode: 'multiple_choice', declared: 'Yes', declared_at: '2026-12-20T12:00:00Z', resolved_at: '2026-12-20T12:00:00Z' });
  test('a settled bet can be sent to a chat as a picture, without coins on it', async ({ page }) => {
    await page.addInitScript(() => {
      navigator.canShare = what => !!what.files;
      navigator.share = async what => { window.shared = [what.files[0].type, what.files[0].size > 5000, Object.keys(what).join()]; };
    });
    await open(page, { duels: [duel('d6', 'Priya sings', 'u2', ME, { status: 'expired' })], groups: { [CLUB]: [over] }, answers: { p2p_bet_people: TWO }, rows: RIGHT });
    await expect(part(page, 'Settled').getByRole('button', { name: 'Share', exact: true })).toHaveCount(1); // nothing to show of a bet nobody took
    await act(page, 'Settled', 'Share');
    const sheet = page.getByRole('dialog', { name: 'Share the result' });
    const picture = sheet.getByRole('img');
    await expect(picture).toHaveAttribute('alt', 'Is Tom late? Yes. Tom called it');
    await expect(picture).toHaveAttribute('src', /^data:image\/png/); // the live site refuses other addresses
    expect(await picture.evaluate(i => i.decode().then(() => [i.naturalWidth, i.naturalHeight]))).toEqual([1080, 1080]);
    await sheet.getByRole('button', { name: 'Send to a chat' }).click();
    await expect(sheet).toHaveCount(0);
    expect(await page.evaluate(() => window.shared)).toEqual(['image/png', true, 'files']);
  });

  test('where nothing can be sent from the page, the picture can be saved', async ({ page }) => {
    await page.addInitScript(() => { navigator.canShare = undefined; window.ClipboardItem = undefined; });
    await open(page, { duels: [], groups: { [CLUB]: [over] }, answers: { p2p_bet_people: TWO }, rows: RIGHT });
    await act(page, 'Settled', 'Share');
    const saved = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save picture' }).click();
    expect((await saved).suggestedFilename()).toBe('clubhouse-result.png');
    await toast(page, 'Picture saved.');
  });

  test('when who was right cannot be read, no picture says something else', async ({ page }) => {
    await open(page, { duels: [], groups: { [CLUB]: [over] }, answers: { p2p_bet_people: TWO }, refuse: name => name === 'p2p_bet_participants' && 'no' });
    await act(page, 'Settled', 'Share');
    await expect(page.getByRole('alert').filter({ hasText: 'Could not make the picture' })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  for (const [paid, said] of [[true, 'coins settled'], [false, 'as soon as everyone agrees']]) {
    test(`the result of a group bet is on the card, and "That's right" says ${paid ? 'that it is paid' : 'that it waits for the others'}`, async ({ page }) => {
      const given = group('g5', 'First red card', { status: 'closed', is_participant: true, declared_at: new Date().toISOString(), answer_mode: 'freeform_text', declared: 'Tom' });
      const { sent } = await open(page, { duels: [], groups: { [CLUB]: [given] }, answers: { confirm_p2p_bet: { paid, waiting_for: paid ? 0 : 1 }, p2p_bet_people: TWO }, rows: RIGHT });
      await expect(part(page, 'Waiting on you')).toContainText(/The result: Tom had it right.*First red card/s);
      await act(page, 'Waiting on you', "That's right");
      await toast(page, said);
      expect(sent('confirm_p2p_bet')).toEqual([{ p_bet_id: 'g5' }]);
      // Paid: then is the moment to tell the group.
      const tell = page.getByRole('dialog', { name: 'It is settled. Tell the group?' });
      if (!paid) return expect(tell).toHaveCount(0);
      await expect(tell.getByRole('img')).toHaveAttribute('alt', 'First red card. 12 minutes. Tom called it');
      await tell.getByRole('button', { name: 'Not now' }).click();
      await expect(tell).toHaveCount(0);
    });
  }

  test('who scores more is about the next round only', async ({ page }) => {
    const rows = { leagues: [{ id: 'L1', tournament_id: '1593' }], matchday_deadlines: [{ tournament_id: '1593', matchday_id: '1593-r7', deadline_at: '2099-01-01T00:00:00Z' }] };
    const { sent } = await open(page, { duels: [], groups: {}, rows });
    await act(page, 'New bet', 'Who scores more this matchweek?');
    const form = page.getByRole('dialog');
    await form.getByRole('button', { name: /Priya/ }).click();
    await form.getByRole('button', { name: 'TEST_Sunday' }).click();
    await expect(form.getByText('Next · GW7')).toBeVisible();
    await form.getByRole('button', { name: /^Send/ }).click();
    await expect.poll(() => sent('create_p2p_challenge').map(a => [a.p_league_id, a.p_matchday_id])).toEqual([['L1', '1593-r7']]);
  });

  test('a new group bet says when it closes, and takes one answer', async ({ page }) => {
    const { sent } = await open(page, { duels: [], groups: {} });
    await act(page, 'New bet', 'Ask the whole clubhouse');
    const form = page.getByRole('dialog');
    await form.getByPlaceholder('Benfica beat Porto').fill('Who wins?');
    await form.getByRole('button', { name: /^More options/ }).click();
    await form.getByLabel(/^Closes/).fill('');
    await form.getByRole('button', { name: 'Create bet' }).click();
    await expect(form).toContainText('Say until when people can join');
    await form.getByLabel(/^Closes/).fill('2099-01-01T20:00');
    await form.getByRole('button', { name: 'Create bet' }).click();
    await expect.poll(() => sent('create_p2p_bet').map(a => [a.p_starts_at, a.p_ends_at?.slice(0, 4), a.p_allow_multiple_answers])).toEqual([[null, '2099', false]]);
  });

  for (const [code, words] of [
    ['INSUFFICIENT_BALANCE', /not enough coins/i],
    ['DAILY_STAKE_LIMIT_EXCEEDED', /daily stake limit/i],
    ['CHALLENGE_EXPIRED', /expired/i],
  ]) {
    test(`a bet that cannot be taken says why in words (${code})`, async ({ page }) => {
      await open(page, { duels: [duel('d1', 'Spurs lose', 'u2', ME)], refuse: name => name === 'accept_p2p_challenge' && code });
      await act(page, 'Waiting on you', 'Take it');
      await toast(page, words);
      await expect(page.getByText(code)).toHaveCount(0);
    });
  }

  test('a new bet goes to the person I picked, or to everyone, and the text stays when it is refused', async ({ page }) => {
    let no = 'DAILY_LIMIT_REACHED (limit=5)';
    const { sent } = await open(page, { refuse: name => name === 'create_p2p_challenge' && no });
    const form = part(page, 'New bet');
    await form.getByRole('combobox', { name: 'Who you are betting' }).selectOption({ label: 'Tom' });
    await act(page, 'New bet', 'Put it to Tom');
    await expect(form.getByRole('alert')).toHaveText('Say what the bet is');
    await say(page, 'Tom is late');
    await form.getByRole('spinbutton', { name: 'Stake in coins' }).fill('5');
    await act(page, 'New bet', 'Put it to Tom');
    await expect(form.getByRole('alert')).toContainText('between 10 and 500');
    await form.getByRole('spinbutton', { name: 'Stake in coins' }).fill('301');
    await act(page, 'New bet', 'Put it to Tom');
    await expect(form.getByRole('alert')).toHaveText('Not enough coins');
    expect(sent('create_p2p_challenge')).toEqual([]);

    await form.getByRole('spinbutton', { name: 'Stake in coins' }).fill('40');
    await act(page, 'New bet', 'Put it to Tom');
    await toast(page, /the most bets allowed today/);
    await expect(form.getByRole('textbox', { name: 'What the bet is' })).toHaveValue('Tom is late');
    no = false;
    await act(page, 'New bet', 'Put it to Tom');
    await toast(page, 'Bet sent.');
    await expect(form.getByRole('textbox', { name: 'What the bet is' })).toHaveValue('');
    await say(page, 'Anyone for tennis');
    await act(page, 'New bet', 'Open it to anyone');
    await toast(page, 'opened to the whole clubhouse');
    expect(sent('create_p2p_challenge').slice(-2).map(a => [a.p_circle_id, a.p_opponent_id, a.p_stake_coins, a.p_question])).toEqual([[CLUB, 'u3', 40, 'Tom is late'], [CLUB, null, 40, 'Anyone for tennis']]);
  });

  test('with more Clubhouses I can look at one, and a new bet goes there', async ({ page }) => {
    const { sent } = await open(page, { clubs: [['TEST_C2', 'TEST_Other']], groups: { [CLUB]: [group('g1', 'Who wins the derby', { can_take: true })], TEST_C2: [group('g9', 'Snow in May', { can_take: true, circle_id: 'TEST_C2' })] }, duels: [] });
    const waiting = part(page, 'Waiting on you');
    await expect(waiting).toContainText(/Who wins the derby|Snow in May/);
    await expect(waiting).toContainText('Snow in May');
    await page.getByRole('tab', { name: /^TEST_Other 1$/ }).click();
    await expect(waiting).toContainText('Snow in May');
    await expect(waiting).not.toContainText('Who wins the derby');
    await say(page, 'It snows');
    await act(page, 'New bet', 'Open it to anyone');
    await expect.poll(() => sent('create_p2p_challenge').map(a => a.p_circle_id)).toEqual(['TEST_C2']);
  });

  for (const broken of ['get_my_challenges', 'get_open_challenges', 'get_clubhouse_bets']) {
    test(`bets that cannot be read are not called "nothing" (${broken})`, async ({ page }) => {
      let down = true;
      await open(page, { duels: [], groups: {}, clubs: [['TEST_C2', 'TEST_Other']], refuse: (name, _, args) => down && name === broken && args?.p_circle_id !== 'TEST_C2' });
      await expect(page.getByText(/could not load (all )?your bets/i)).toBeVisible();
      await expect(page.getByText(/Nothing (is waiting on you|needs you right now)/)).toHaveCount(0);
      down = false;
      await page.getByRole('button', { name: 'Try again' }).click();
      await expect(page.getByText('Nothing needs you right now.')).toBeVisible();
      await expect(page.getByText(/could not load/i)).toHaveCount(0);
    });
  }

  test('coins that cannot be read are not shown as zero, and the server decides if I have enough', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const { sent } = await open(page, { refuse: name => name === 'get_my_wallet' });
    await expect(part(page, 'Your coins')).toContainText('—');
    await expect(part(page, 'Your coins')).not.toContainText('0 free');
    await say(page, 'Tom is late');
    await act(page, 'New bet', 'Open it to anyone');
    await expect.poll(() => sent('create_p2p_challenge').length).toBe(1);
  });

  test('when the people of a Clubhouse cannot be read I am told, and can try again', async ({ page }) => {
    let down = false;
    await open(page, { slow: [], refuse: name => down && name === 'circle_members', clubs: [['TEST_C2', 'TEST_Other']] });
    down = true;
    await part(page, 'New bet').getByRole('combobox', { name: 'Clubhouse' }).selectOption({ label: 'TEST_Other' });
    await expect(part(page, 'New bet')).toContainText('Could not load who is in this Clubhouse');
    await act(page, 'New bet', 'Who scores more this matchweek?');
    await toast(page, /could not open the form/i);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    down = false;
    await act(page, 'New bet', 'Try again');
    await expect(part(page, 'New bet').getByRole('combobox', { name: 'Who you are betting' })).toContainText('Priya');
  });

  test('while my Clubhouses load, or when they cannot be read, I am not sent to find one', async ({ page }) => {
    let down = true;
    const { release } = await mockBets(page, { duels: [], slow: ['circle_members'], refuse: name => down && name === 'circle_members' });
    await skipOnboarding(page);
    await page.goto('/bets');
    await expect(page.getByRole('heading', { name: 'Bets', level: 1 })).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(600);
    await expect(page.getByText('Find a clubhouse')).toHaveCount(0);
    release();
    await expect(page.getByText('Could not load your Clubhouses')).toBeVisible();
    await expect(page.getByText('Find a clubhouse')).toHaveCount(0);
    down = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(part(page, 'New bet')).toBeVisible();
  });

  test('without a Clubhouse I am asked to find one', async ({ page }) => {
    await mockBets(page, { duels: [], rows: { circle_members: [] } });
    await skipOnboarding(page);
    await page.goto('/bets');
    await page.getByRole('button', { name: 'Find a clubhouse' }).click();
    await expect(page).toHaveURL(/\/clubhouse/);
  });

  test('cancelling a group bet asks first', async ({ page }) => {
    const { sent } = await open(page, { duels: [], groups: { [CLUB]: [group('g2', 'How many goals', { creator_id: ME, is_participant: true })] } });
    await act(page, 'Live now', 'Cancel');
    await page.getByRole('button', { name: 'Keep it' }).click();
    expect(sent('cancel_p2p_bet')).toEqual([]);
    await act(page, 'Live now', 'Cancel');
    await page.getByRole('button', { name: 'Cancel bet' }).click();
    await toast(page, 'coins returned');
    expect(sent('cancel_p2p_bet')).toEqual([{ p_bet_id: 'g2' }]);
  });

  test('settled bets show the newest six, and the rest when I ask', async ({ page }) => {
    const old = Array.from({ length: 8 }, (_, i) => duel(`h${i}`, `Old bet ${i}`, 'u2', ME, { status: 'resolved', winner_id: ME, resolved_at: `2026-12-1${i}T12:00:00Z` }));
    await open(page, { duels: old, groups: {} });
    await expect(part(page, 'Settled').getByRole('button', { name: /^Open the conversation/ })).toHaveText([7, 6, 5, 4, 3, 2].map(i => new RegExp(`Old bet ${i}`)));
    await act(page, 'Settled', 'Show all 8');
    await expect(part(page, 'Settled').getByRole('button', { name: /^Open the conversation/ })).toHaveCount(8);
  });

  test('a duel over a round shows the score of both teams', async ({ page }) => {
    const round = { bet_type: 'gw_total', question: null, league_id: 'L1', matchday_id: '1593-r7' };
    await open(page, {
      groups: {}, duels: [duel('d1', null, 'u2', ME, { ...round, status: 'accepted' }), duel('d2', null, ME, 'u3', { ...round, matchday_id: '1593-r6', status: 'resolved', winner_id: ME, challenger_pts: 61, opponent_pts: 48 })],
      answers: { get_live_league_table: [{ user_id: ME, matchday_points: 31 }, { user_id: 'u2', matchday_points: 28 }] },
    });
    await expect(part(page, 'Live now')).toContainText(/Who scores more in GW7.*You 31.*vs.*28 Priya.*live/s);
    await expect(part(page, 'Settled')).toContainText(/Who scores more in GW6.*Won.*|You 61.*vs.*48 Tom.*final/s);
    await expect(part(page, 'Settled')).toContainText(/You 61.*48 Tom.*final/s);
    // On a phone the two buttons leave the score its own line.
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(part(page, 'Settled').getByRole('button', { name: 'Share', exact: true })).toBeVisible();
    expect((await part(page, 'Settled').getByText('You 61').boundingBox()).height).toBeLessThan(25);
  });

  test('phone — tapping a bet opens its conversation over the whole screen', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page);
    await part(page, 'Live now').getByRole('button', { name: /Tom is late on Sunday/ }).click();
    await expect(page.getByText(/50 from Tom · 50 from you · winner gets 100/)).toBeVisible();
  });

  test('phone — far down the page, a conversation still fills the screen and can be closed, and the New bet button floats', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page);
    await page.locator('#main-content').evaluate(async el => {
      await Promise.all(document.getAnimations().filter(a => a.effect.getTiming().iterations !== Infinity).map(a => a.finished));
      el.scrollTop = el.scrollHeight;
    });
    const newBet = page.getByRole('button', { name: '+ New bet' });
    await expect.poll(async () => { const b = await newBet.boundingBox(); return b.y > 600 && b.y + b.height < 812; }).toBe(true);
    await part(page, 'Settled').getByRole('button', { name: /^Open the conversation/ }).first().click();
    const talk = page.getByRole('dialog', { name: 'Bet conversation' });
    await expect.poll(() => talk.boundingBox()).toEqual({ x: 0, y: 0, width: 375, height: 812 });
    await talk.getByRole('button', { name: 'Close' }).click();
    await expect(talk).toHaveCount(0);
  });

  test('desktop — the first open bet has its conversation next to the lists, until I pick another', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page);
    const side = page.getByRole('complementary');
    await expect(side).toContainText('Spurs lose on Saturday');
    await part(page, 'Live now').getByRole('button', { name: /Tom is late on Sunday/ }).click();
    await expect(side).toContainText('Tom is late on Sunday');
    await expect(side.getByRole('button', { name: 'Declare result' })).toBeVisible();
  });
});

// A Clubhouse where a bet is one sentence and an answer is how you join.
test.describe('Bets — in one tap', () => {
  const YN = [{ id: 'y', label: 'Yes' }, { id: 'n', label: 'No' }];
  const ours = (id, question, more) => group(id, question, { answer_mode: 'multiple_choice', options: YN, stake_coins: 50, participant_count: 1, can_take: true, ...more });
  const part = (page, name) => page.getByRole('region', { name, exact: true });
  const tap = (where, name) => where.getByRole('button', { name, exact: true }).click();
  const start = async (page, { rows, ...more } = {}) => {
    const bets = await mockBets(page, { duels: [], groups: {}, rows: { p2p_bet_circles: [{ circle_id: CLUB }], ...rows }, ...more });
    await skipOnboarding(page);
    await page.goto('/bets');
    await expect(part(page, 'New bet').getByRole('button', { name: 'Put it on the table' })).toBeVisible({ timeout: 15000 });
    return bets;
  };

  test('one sentence and one button: the rest has a default', async ({ page }) => {
    let no = 'DAILY_LIMIT_REACHED (limit=5)';
    const { sent } = await start(page, { refuse: name => name === 'put_p2p_bet' && no });
    const form = part(page, 'New bet');
    await tap(form, 'Put it on the table');
    await expect(form.getByRole('alert')).toHaveText('Say what the bet is');
    await form.getByLabel('What the bet is').fill('Does Dan arrive on time?');
    await expect(form.getByRole('button', { name: /^Everyone/ })).toContainText('Everyone · yes or no · 50 coins · closes in 24 hours');
    await tap(form, 'Put it on the table');
    await expect(form.getByRole('alert')).toContainText('the most bets allowed today');
    await expect(form.getByLabel('What the bet is')).toHaveValue('Does Dan arrive on time?');
    no = false;
    await tap(form, 'Put it on the table');
    await expect(page.getByRole('status').filter({ hasText: 'On the table.' })).toBeVisible();
    await expect(form.getByLabel('What the bet is')).toHaveValue('');
    expect(sent('put_p2p_bet').at(-1)).toMatchObject({ p_circle_id: CLUB, p_question: 'Does Dan arrive on time?', p_my_answer: null, p_options: ['Yes', 'No'], p_typed: false, p_stake_coins: 50, p_target_user_ids: null });
  });

  test('what I typed stays when my friends arrive later, and the button is on the first screen of a phone', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    let wait = false, go;
    const held = new Promise(ok => { go = ok; });
    await start(page);
    await page.route(/circle_members.*joined_at/, async route => { if (wait) await held; await route.fallback(); });
    wait = true;
    await page.reload();
    const form = part(page, 'New bet');
    await form.getByLabel('What the bet is').fill('Does Dan arrive on time?');
    await expect(form.getByRole('button', { name: 'Put it on the table' })).toBeInViewport({ ratio: 1 });
    go();
    await form.getByRole('button', { name: /^Everyone/ }).click();
    await expect(form.getByRole('button', { name: 'Some friends, or one' })).toBeVisible();
    await expect(form.getByLabel('What the bet is')).toHaveValue('Does Dan arrive on time?');
  });

  test('everything can be changed: for whom, the answers, the coins and when it closes', async ({ page }) => {
    const { sent } = await start(page, { rows: { leagues: [{ tournament_id: '1593', circle_id: CLUB }], fixtures: [{ kickoff_at: '2099-01-01T20:00:00Z' }] } });
    const form = part(page, 'New bet');
    await form.getByLabel('What the bet is').fill('Who wins the quiz?');
    await form.getByRole('button', { name: /^Everyone/ }).click();
    await tap(form, 'Some friends, or one');
    await form.getByRole('button', { name: /Tom/ }).click();
    await tap(form, 'Your own');
    await form.getByLabel('Answer 1').fill('Tom');
    await form.getByLabel('Answer 2').fill('Me');
    await tap(form, '+ Another answer');
    await form.getByLabel('Answer 3').fill('Nobody');
    await tap(form, 'None, just to be right');
    await tap(form, 'At the next kick-off');
    await tap(form.getByRole('group', { name: /^Your answer/ }), 'Me');
    await expect(form.getByRole('button', { name: /^Tom ·/ })).toContainText('Tom · 3 answers · just to be right · closes at kick-off');
    await tap(form, 'Put it on the table');
    await expect.poll(() => sent('put_p2p_bet')).toEqual([{ p_circle_id: CLUB, p_question: 'Who wins the quiz?', p_my_answer: 'Me', p_options: ['Tom', 'Me', 'Nobody'], p_typed: false, p_stake_coins: 0, p_target_user_ids: ['u3'], p_ends_at: '2099-01-01T20:00:00.000Z' }]);
  });

  test('a tap on an answer is how I join, and a typed answer too', async ({ page }) => {
    const { sent } = await start(page, { groups: { [CLUB]: [ours('g1', 'Is Dan late?'), ours('g2', 'What will Dan say?', { answer_mode: 'freeform_text', options: null })] } });
    const card = text => part(page, 'Waiting on you').getByRole('group', { name: text, exact: true });
    await tap(card('Is Dan late?'), 'No');
    await expect(page.getByRole('status').filter({ hasText: 'You are in: 50 coins.' })).toBeVisible();
    await tap(card('What will Dan say?'), 'Answer');
    await page.getByRole('dialog').getByRole('textbox').fill('Traffic');
    await page.getByRole('dialog').getByRole('button', { name: /submit|send|save/i }).click();
    await expect.poll(() => sent('answer_p2p_bet')).toEqual([{ p_bet_id: 'g1', p_option_id: 'n', p_answer_text: null }, { p_bet_id: 'g2', p_option_id: null, p_answer_text: 'Traffic' }]);
    expect(sent('join_p2p_bet')).toEqual([]);
  });

  test('my own bet can be changed until a friend is in', async ({ page }) => {
    const mine = more => ({ creator_id: ME, can_take: false, is_participant: true, my_answer: 'Yes', ends_at: '2099-01-01T20:00:00Z', ...more });
    const { sent } = await start(page, { groups: { [CLUB]: [ours('g1', 'Is Dan late?', mine({ can_change: true })), ours('g2', 'Is Ana late?', mine({ can_change: false, participant_count: 2 }))] } });
    const card = text => part(page, 'Live now').getByRole('group', { name: text, exact: true });
    await expect(card('Is Ana late?')).toContainText('you said Yes · 2 in');
    await expect(card('Is Ana late?').getByRole('button', { name: 'Change bet' })).toHaveCount(0);
    await tap(card('Is Dan late?'), 'Change bet');
    const form = page.getByRole('dialog');
    await expect(form.getByRole('button', { name: 'Yes', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await form.getByLabel('What the bet is').fill('Is Dan very late?');
    await tap(form, 'Save');
    await expect(form).toHaveCount(0);
    expect(sent('change_p2p_bet')).toEqual([{ p_bet_id: 'g1', p_question: 'Is Dan very late?', p_my_answer: 'Yes', p_options: ['Yes', 'No'], p_typed: false, p_stake_coins: 50, p_target_user_ids: null, p_ends_at: '2099-01-01T20:00:00.000Z' }]);
  });

  test('a settled bet opens again with everything it had', async ({ page }) => {
    const settled = ours('g1', 'Who wins the quiz?', { status: 'resolved', can_take: false, is_participant: true, target_mode: 'selected_users', stake_coins: 100,
      options: [{ id: 'a', label: 'Tom' }, { id: 'b', label: 'Me' }], resolved_at: '2026-12-20T12:00:00Z' });
    const { sent } = await start(page, { groups: { [CLUB]: [settled] }, rows: { p2p_bet_targets: [{ bet_id: 'g1', user_id: 'u3' }] } });
    await tap(part(page, 'Settled').getByRole('group', { name: 'Who wins the quiz?', exact: true }), 'Rematch');
    const form = page.getByRole('dialog');
    await expect(form.getByRole('button', { name: /^Tom ·/ })).toContainText('Tom · 2 answers · 100 coins · closes in 24 hours');
    await tap(form, 'Put it on the table');
    await expect(form).toHaveCount(0);
    expect(sent('put_p2p_bet')).toMatchObject([{ p_circle_id: CLUB, p_question: 'Who wins the quiz?', p_options: ['Tom', 'Me'], p_stake_coins: 100, p_target_user_ids: ['u3'] }]);
  });

  test('from the People tab a bet is for that one friend, and from the Clubhouse it is for everyone', async ({ page }) => {
    const { sent } = await start(page);
    await page.goto(`/bets?circle=${CLUB}&opponent=u3`);
    const form = part(page, 'New bet');
    await expect(form.getByRole('button', { name: /^Tom · yes or no/ })).toBeVisible();
    await form.getByLabel('What the bet is').fill('Is Tom late?');
    await tap(form, 'Put it on the table');
    await page.goto(`/bets?circle=${CLUB}&new=1`);
    const sheet = page.getByRole('dialog');
    await sheet.getByLabel('What the bet is').fill('Is Dan late?');
    await tap(sheet, 'Put it on the table');
    await expect.poll(() => sent('put_p2p_bet').map(a => [a.p_question, a.p_target_user_ids])).toEqual([['Is Tom late?', ['u3']], ['Is Dan late?', null]]);
  });

  test('I can pass on a bet, and call mine off after I am asked if I am sure', async ({ page }) => {
    const { sent } = await start(page, { groups: { [CLUB]: [ours('g1', 'Is Dan late?'), ours('g2', 'Is Ana late?', { creator_id: ME, can_take: false, is_participant: true, my_answer: 'Yes' })] } });
    await tap(part(page, 'Waiting on you').getByRole('group', { name: 'Is Dan late?', exact: true }), 'Pass');
    await expect.poll(() => sent('decline_p2p_bet')).toEqual([{ p_bet_id: 'g1' }]);
    await tap(part(page, 'Live now').getByRole('group', { name: 'Is Ana late?', exact: true }), 'Cancel');
    expect(sent('cancel_p2p_bet')).toEqual([]);
    await tap(page, 'Cancel bet');
    await expect.poll(() => sent('cancel_p2p_bet')).toEqual([{ p_bet_id: 'g2' }]);
  });

  test('a duel with one friend on the points of a round is still there', async ({ page }) => {
    const { sent } = await start(page, { rows: { leagues: [{ id: 'L1', tournament_id: '1593' }], matchday_deadlines: [{ tournament_id: '1593', matchday_id: '1593-r7', deadline_at: '2099-01-01T00:00:00Z' }] } });
    await tap(part(page, 'New bet'), 'I outscore a friend this round');
    const form = page.getByRole('dialog');
    await form.getByRole('button', { name: /Priya/ }).click();
    await form.getByRole('button', { name: 'TEST_Sunday' }).click();
    await form.getByRole('button', { name: /^Send/ }).click();
    await expect.poll(() => sent('create_p2p_challenge').map(a => [a.p_opponent_id, a.p_matchday_id])).toEqual([['u2', '1593-r7']]);
  });

  test('in a Clubhouse without it, the forms are the ones of before', async ({ page }) => {
    await start(page, { clubs: [['TEST_C2', 'TEST_Other']] });
    const form = part(page, 'New bet');
    await form.getByRole('combobox', { name: 'Clubhouse' }).selectOption({ label: 'TEST_Other' });
    await expect(form.getByRole('button', { name: 'Open it to anyone' })).toBeVisible();
    await expect(form.getByRole('button', { name: 'Put it on the table' })).toHaveCount(0);
  });

  const ROUND = { league_id: 'l1', league_name: 'Friends', matchday_id: '426-r19', closes_at: '2099-01-02T12:30:00Z', bet_id: null };
  const people = [{ user_id: 'u3', username: 'Tom', points: null }, { user_id: ME, username: 'demo', points: null }];
  const onRound = (id, more) => group(id, 'Who scores most in GW19? Friends', { matchday_id: '426-r19', league_id: 'l1', stake_coins: 50, participant_count: 2, people, ...more });

  test('who scores most this round: two taps, and a refusal stays in words', async ({ page }) => {
    let no = 'ROUND_BET_EXISTS';
    const { sent } = await start(page, { answers: { get_p2p_rounds: [ROUND] }, refuse: name => name === 'put_round_p2p_bet' && no });
    const form = part(page, 'New bet');
    await tap(form, 'Who scores most in GW19?');
    await expect(form).toContainText('Everybody plays with their own team in Friends.');
    await tap(form, "I'm in");
    await expect(form.getByRole('alert')).toContainText('Somebody already put this bet on the table');
    no = false;
    await tap(form, 'None');
    await tap(form, "I'm in");
    await expect(form.getByLabel('What the bet is')).toBeVisible();
    expect(sent('put_round_p2p_bet').at(-1)).toEqual({ p_circle_id: CLUB, p_league_id: 'l1', p_stake_coins: 0 });
  });

  test('a round that has its bet already is not offered again, and the bet is one tap to join', async ({ page }) => {
    const { sent } = await start(page, { groups: { [CLUB]: [onRound('r1', { can_take: true })] }, answers: { get_p2p_rounds: [{ ...ROUND, bet_id: 'r1' }] } });
    await expect(part(page, 'New bet').getByRole('button', { name: /Who scores most/ })).toHaveCount(0);
    await tap(part(page, 'Waiting on you'), "I'm in");
    await expect(page.getByRole('status').filter({ hasText: 'You are in: 50 coins.' })).toBeVisible();
    expect(sent('join_p2p_bet')).toEqual([{ p_bet_id: 'r1' }]);
  });

  test('while the round is played everybody sees who is ahead, and nobody has to give a result', async ({ page }) => {
    await start(page, { groups: { [CLUB]: [onRound('r1', { status: 'closed', creator_id: ME, is_participant: true })] },
      answers: { get_live_league_table: [{ user_id: 'u3', matchday_points: 12 }, { user_id: ME, matchday_points: 31.5 }] } });
    await expect(part(page, 'Live now')).toContainText('you 31.5 · Tom 12');
    await expect(page.getByRole('button', { name: 'Declare result' })).toHaveCount(0);
  });
});

test.describe('My bets — the group bets I am in, from every Clubhouse', () => {
  const mine = (id, question, more) => group(id, question, { is_participant: true, circle_name: 'TEST_Club', ...more });
  const open = async (page, answer, more) => {
    await mockBets(page, { answers: { get_my_p2p_bets: answer }, ...more });
    await skipOnboarding(page);
    await page.goto('/my-bets');
    await expect(page.getByRole('heading', { name: 'My bets' })).toBeVisible({ timeout: 15000 });
  };

  test('each is listed by where it stands, and opens in its Clubhouse', async ({ page }) => {
    await open(page, [
      mine('m1', 'Who wins the derby'),
      mine('m2', 'First red card', { status: 'closed', creator_id: '00000000-0000-0000-0000-000000000000' }),
      mine('m3', 'It snows', { status: 'disputed', circle_id: 'CLUB2', circle_name: 'TEST_Other' }),
      mine('m4', 'Tom cooks', { status: 'resolved' }),
    ]);
    await expect(page.getByRole('button', { name: /Open.*Who wins the derby.*20 coins.*3 joined/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Awaiting.*First red card/ })).toBeVisible();
    await expect(page.getByText('Tom cooks')).toHaveCount(0); // the past is folded away
    await page.getByRole('button', { name: 'TEST_Other', exact: true }).last().click();
    await expect(page.getByText('Who wins the derby')).toHaveCount(0);
    await page.getByRole('button', { name: /DISPUTED.*It snows/ }).click();
    await expect(page).toHaveURL(/\/bets\?circle=CLUB2/);
  });

  test('bets that cannot be read are not called none', async ({ page }) => {
    let down = true;
    await open(page, [mine('m1', 'Who wins the derby')], { refuse: name => down && name === 'get_my_p2p_bets' });
    await expect(page.getByText('Could not load your bets')).toBeVisible();
    await expect(page.getByText('No bets yet')).toHaveCount(0);
    down = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('Who wins the derby')).toBeVisible();
  });
});

test.describe('The Room — opens with the composer on the bottom edge', () => {
  test.beforeEach(async ({ page }) => {
    await skipOnboarding(page);
  });

  for (const [name, vp, nav] of [['mobile', { width: 375, height: 812 }, 64], ['desktop', { width: 1280, height: 800 }, 0]]) {
    test(`${name} — composer at the bottom, newest message in view`, async ({ page }) => {
      test.setTimeout(45000);
      await page.setViewportSize(vp);
      await openRoom(page);
      const composer = page.getByPlaceholder('Message the Room…');
      await expect(composer).toBeVisible({ timeout: 15000 });
      await expect(page.getByText('Message 29', { exact: true })).toBeInViewport();
      await expect.poll(async () => {
        const r = await composer.boundingBox();
        return r && vp.height - nav - (r.y + r.height);
      }).toBeLessThan(60);
      const r = await composer.boundingBox();
      expect(r.y + r.height).toBeLessThanOrEqual(vp.height - nav);
    });
  }

  test('a notice opens the Room on its own message, not on the newest', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openRoom(page, '&msg=m4');
    await expect(page.getByText('Message 29', { exact: true })).toBeAttached({ timeout: 15000 });
    await page.waitForTimeout(1500); // it used to arrive and then glide away
    await expect(page.getByText('Message 4', { exact: true })).toBeInViewport();
  });
});

// ── Fixture player data injected via route mock (avoids DB dependency) ────────

// ── 5. Market (a sheet on the My team tab since S31 / MD-12) ──────────────────
// /market redirects to the league's My team tab with the market sheet open.
async function openMarketSheet(page) {
  await mockMyTeam(page);
  await page.goto(`/market?leagueId=${MOCK_LEAGUE_ID}`);
  await waitForContent(page);
  const panel = page.getByTestId('market-panel');
  await expect(panel).toBeVisible({ timeout: 15000 });
  return panel;
}

test.describe('Market sheet', () => {
  test.beforeEach(async ({ page }) => {
    await skipOnboarding(page);
  });

  test('/market?leagueId= opens My team with the market sheet', async ({ page }) => {
    const panel = await openMarketSheet(page);
    await expect(page).toHaveURL(new RegExp(`/league/${MOCK_LEAGUE_ID}\\?tab=team`));
    await expect(panel.getByText(/player market/i).first()).toBeVisible();
  });

  test('/market without a league goes to the Clubhouse list', async ({ page }) => {
    await page.goto('/market');
    await waitForContent(page);
    await expect(page).toHaveURL(/\/clubhouse/);
  });

  test('renders the player list, filters and budget', async ({ page }) => {
    const panel = await openMarketSheet(page);
    await expect(panel.locator('[data-tour="market-filters"]')).toBeVisible({ timeout: 15000 });
    await expect(panel.locator('[data-tour="market-budget"]').first()).toBeVisible();
    await expect(panel.locator('[data-tour="market-player-list"]')).toContainText(/watkins/i);
  });

  test('position filter tabs are clickable', async ({ page }) => {
    const panel = await openMarketSheet(page);
    const filters = panel.locator('[data-tour="market-filters"]');
    await filters.waitFor({ state: 'visible', timeout: 15000 });
    await filters.locator('button', { hasText: 'FWD' }).first().click();
    await expect(panel.locator('[data-tour="market-player-list"]')).toContainText(/watkins/i);
    await expect(panel.locator('[data-tour="market-player-list"]')).not.toContainText(/wharton/i);
    await filters.locator('button', { hasText: 'ALL' }).first().click();
    await expect(panel.locator('[data-tour="market-player-list"]')).toContainText(/wharton/i);
  });

  test('Done closes the sheet back to the pitch', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openMarketSheet(page);
    await page.getByTestId('market-panel-done').click();
    await expect(page.getByTestId('market-panel')).toHaveCount(0);
    await expect(page.getByTestId('mobile-pitch-field')).toBeVisible();
  });

  test('the league Market tab opens the sheet', async ({ page }) => {
    test.setTimeout(45000);
    await openMyTeam(page);
    await page.getByText(/^market$/i).filter({ visible: true }).first().click();
    await expect(page.getByTestId('market-panel')).toBeVisible({ timeout: 15000 });
  });

  test('mobile — no horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openMarketSheet(page);
    const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
    expect(bodyWidth).toBeLessThanOrEqual(377);
  });

  for (const [name, vp] of [['mobile', { width: 375, height: 812 }], ['desktop', { width: 1280, height: 800 }]]) {
    test(`${name} — the price range fits inside the panel and filters the list`, async ({ page }) => {
      test.setTimeout(45000);
      await page.setViewportSize(vp);
      const panel = await openMarketSheet(page);
      const filter = panel.getByTestId('market-price-filter');
      await expect(filter).toBeVisible({ timeout: 15000 });
      const [f, p] = [await filter.boundingBox(), await panel.boundingBox()];
      expect(f.x + f.width).toBeLessThanOrEqual(p.x + p.width);
      for (const label of ['Minimum price', 'Maximum price']) {
        const r = await panel.getByLabel(label).boundingBox();
        expect(r.x + r.width).toBeLessThanOrEqual(p.x + p.width);
      }
      await expect(panel.getByTestId('market-price-value')).toContainText('€0.0M – €15.0M');
      // Drag the top handle down to €8M: Watkins (€9.0M) drops out, Wharton (€5.0M) stays.
      await panel.getByLabel('Maximum price').fill('8');
      await expect(panel.getByTestId('market-price-value')).toContainText('€8.0M');
      await expect(panel.locator('[data-tour="market-player-list"]')).not.toContainText(/watkins/i);
      await expect(panel.locator('[data-tour="market-player-list"]')).toContainText(/wharton/i);
    });

    test(`${name} — "Only players I can sign" hides players over budget`, async ({ page }) => {
      test.setTimeout(45000);
      await page.setViewportSize(vp);
      const panel = await openMarketSheet(page);
      const list = panel.locator('[data-tour="market-player-list"]');
      await expect(list).toContainText(/watkins/i, { timeout: 15000 });
      const toggle = panel.getByTestId('market-affordable-toggle');
      await expect(toggle).toHaveAttribute('aria-checked', 'false');
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-checked', 'true');
      // €3.5M in the bank: every free agent costs more, so none is listed; the squad still is.
      await expect(list).not.toContainText(/watkins/i);
      await expect(list).not.toContainText(/odegaard/i);
      await expect(list).toContainText(/raya/i);
      await toggle.click();
      await expect(list).toContainText(/watkins/i);
    });
  }

  test('the basket with players in and out shows inside the market', async ({ page }) => {
    test.setTimeout(45000);
    await page.setViewportSize({ width: 375, height: 812 });
    await openMyTeam(page);
    await page.getByTestId('mobile-pitch-token-p15').click();
    await page.getByTestId('player-sheet-replace').click();
    await page.getByTestId('picker-browse-market').click();
    const panel = page.getByTestId('market-panel');
    await expect(panel).toBeVisible();
    await expect(panel.getByTestId('transfer-review-count')).toHaveText('1');
    await expect(panel.getByTestId('transfer-review-list')).toContainText(/OUT\s+Wissa/);
    await expect(panel.getByTestId('transfer-review-confirm')).toBeVisible();
    // The market button on My team carries the pending count.
    await panel.getByTestId('market-panel-done').click();
    await expect(page.getByTestId('squad-market-btn').getByTestId('market-btn-badge')).toHaveText('1');
    // No fixed bar at the bottom any more: the basket is a card under the header.
    await expect(page.getByTestId('transfer-review-bar')).toHaveCount(1);
  });
});

// The market itself: what each row says, what a signing costs, and finding a player.
test.describe('Market — finding, signing and selling', () => {
  test.beforeEach(async ({ page }) => {
    await skipOnboarding(page);
    await page.setViewportSize({ width: 375, height: 812 });
  });
  const FOURTEEN = Array.from({ length: 14 }, (_, i) => `p${i + 1}`); // everyone but Wissa (FWD)
  const open = async (page, opts) => {
    const calls = await mockMyTeam(page, opts);
    await page.goto(`/market?leagueId=${MOCK_LEAGUE_ID}`);
    const market = page.getByTestId('market-panel');
    await expect(market.getByText('Loading market…')).toHaveCount(0);
    return Object.assign(market, { calls });
  };
  const row = (market, player) => market.getByTestId('market-row').filter({ hasText: player });
  const button = (market, player, name) => row(market, player).getByRole('button', { name, exact: true });
  const names = market => market.getByTestId('market-row-name').allTextContents();
  const filters = market => market.locator('[data-tour="market-filters"]');
  const round = type => ({ get_transfer_window_status: { status: 'open', closes_at: null, opens_at: null, transfers_remaining: null, window_type: type } });
  const built = { initial_build_complete: true };
  // A free agent of my own making.
  const player = (id, name, more) => ({ id, name, position: 'FWD', club: 'Napoli', price: 6, is_active: true, tournament_id: 'T1', forza_id: id, ...more });
  const mine = [['p1', 'Raya', 'GK'], ['p3', 'Saliba', 'DEF'], ['p9', 'Rice', 'MID'], ['p13', 'Isak', 'FWD']]
    .map(([id, name, position]) => player(id, name, { position, club: 'Arsenal' }));

  test('signing and selling show at once what is left, and a second tap takes it back', async ({ page }) => {
    const market = await open(page, { owned: FOURTEEN, budget: 9.5 });
    await expect(market.getByText('14/15')).toBeVisible();
    await expect(market.getByTitle('FWD: 2/3')).toBeVisible();
    await button(market, 'SOLANKE', 'BUY').click();
    await expect(button(market, 'SOLANKE', 'BUYING')).toBeVisible();
    await expect(market.getByText('15/15')).toBeVisible();
    await expect(market.getByTitle('FWD: 3/3')).toBeVisible();
    await expect(market.locator('[data-tour="market-budget"]')).toContainText('€2.0M');
    await expect(button(market, 'WATKINS', 'BUY')).toBeDisabled();
    await button(market, 'HAALAND', 'SELL').click();
    await expect(button(market, 'HAALAND', 'SELLING')).toBeVisible();
    await expect(market.locator('[data-tour="market-budget"]')).toContainText('€16.5M');
    await expect(button(market, 'WATKINS', 'BUY')).toBeEnabled();
    // Room and money, but no place for another forward.
    await button(market, 'HAALAND', 'SELLING').click();
    await button(market, 'SAKA', 'SELL').click();
    await expect(button(market, 'WATKINS', 'BUY')).toBeDisabled();
    await expect(button(market, 'WHARTON', 'BUY')).toBeEnabled();
    await button(market, 'SAKA', 'SELLING').click();
    await button(market, 'SOLANKE', 'BUYING').click();
    await expect(market.getByText('14/15')).toBeVisible();
    await expect(market.locator('[data-tour="market-budget"]')).toContainText('€9.5M');
    expect(transfersSent(market.calls)).toEqual([]);
  });

  test('after confirming in the market the new player is mine there', async ({ page }) => {
    const market = await open(page, { owned: FOURTEEN, budget: 9.5 });
    await button(market, 'SOLANKE', 'BUY').click();
    await market.getByRole('button', { name: 'Confirm transfers' }).click();
    await expect(button(market, 'SOLANKE', 'SELL')).toBeVisible();
    await expect(market.getByText('15/15')).toBeVisible();
    expect(transfersSent(market.calls)).toEqual([{ sells: [], buys: ['m2'] }]);
  });

  test('money left is exact: a player at exactly what I have can be signed and confirmed', async ({ page }) => {
    // 15 - 9.8 - 5.2 is a hair below zero in a computer's decimals.
    const market = await open(page, { owned: ['p1'], budget: 15, rows: { players: [...mine, player('a', 'Tenths', { price: 9.8 }), player('b', 'Rest', { price: 5.2 })] } });
    await button(market, 'TENTHS', 'BUY').click();
    await button(market, 'REST', 'BUY').click();
    await expect(market.getByTestId('transfer-review-money')).toContainText('€0.0M left');
    await expect(market.getByTestId('transfer-review-confirm')).toBeEnabled();
  });

  test('extra signings show the points they cost', async ({ page }) => {
    const config = (config_key, config_value) => ({ league_id: MOCK_LEAGUE_ID, config_key, config_value });
    const market = await open(page, {
      owned: ['p1', 'p3', 'p9', 'p13'], budget: 60, squad: { ...built, round_transfers: { M1: 1 } }, answers: round('matchday'),
      rows: { league_config: [config('transfers_per_round', 2), config('transfer_penalty', [4, 8])] },
    });
    await expect(market.getByText('1 free', { exact: true })).toBeVisible();
    await expect(market.getByText(/extra buys cost points/i)).toBeVisible();
    for (const [who, cost] of [['WATKINS', null], ['WHARTON', '-4pt cost'], ['MUNOZ', '-12pt cost']]) {
      await button(market, who, 'BUY').click();
      await expect(market.getByText('0 free', { exact: true })).toBeVisible();
      if (cost) await expect(market.getByText(cost, { exact: true })).toBeVisible();
      else await expect(market.getByText(/pt cost/)).toHaveCount(0);
    }
  });

  for (const [when, says, opts] of [
    ['the team was never complete', /squad still building/i, { squad: { initial_build_complete: false } }],
    ['no match has been played', /before kickoff/i, { rows: { fixtures: [] } }],
    ['the league admin allows it', /enabled by commissioner/i, { rows: { league_config: [{ league_id: MOCK_LEAGUE_ID, config_key: 'free_transfers', config_value: true }] } }],
    ['it is a draft league', /draft league/i, { draft: true }],
    ['the round is free for everyone', /free for everyone this round/i, { squad: { ...built, matchday_id: 'T1-r4' }, rows: { club_cap_rules: [{ tournament_id: 'T1', round_suffix: 'r4', unlimited_transfers: true }] } }],
  ]) {
    test(`signings cost no points when ${when}`, async ({ page }) => {
      const used = { ...built, round_transfers: { M1: 9 } };
      const market = await open(page, { owned: ['p1', 'p3', 'p9', 'p13'], budget: 60, ...opts, squad: { ...used, ...opts.squad }, answers: round('matchday') });
      await expect(market.getByText('∞ free')).toBeVisible();
      await expect(market.getByText(says)).toBeVisible();
      await button(market, 'WATKINS', 'BUY').click();
      await expect(market.getByText(/pt cost/)).toHaveCount(0);
    });
  }

  test('selling my captain asks first', async ({ page }) => {
    const market = await open(page);
    await button(market, 'PALMER', 'SELL').click();
    await expect(page.getByText(/this player is your captain/i)).toBeVisible();
    await page.getByRole('button', { name: /cancel/i }).click();
    await expect(button(market, 'PALMER', 'SELL')).toBeVisible();
    await button(market, 'PALMER', 'SELL').click();
    await page.getByRole('button', { name: 'Add to basket' }).click();
    await expect(button(market, 'PALMER', 'SELLING')).toBeVisible();
  });

  test('in a draft league a taken player names the owner and cannot be signed', async ({ page }) => {
    const market = await open(page, { draft: true, owned: FOURTEEN, budget: 20, rivals: [['u2', ['m1', 'p8']]], rows: { users: [{ id: 'u2', username: 'Priya' }] } });
    await expect(row(market, 'WATKINS')).toContainText('TAKEN · Priya');
    await expect(button(market, 'WATKINS', 'BUY')).toBeDisabled();
    await expect(button(market, 'SOLANKE', 'BUY')).toBeEnabled();
    await market.getByRole('button', { name: 'Hide Taken' }).click();
    await expect(row(market, 'WATKINS')).toHaveCount(0);
    await expect(row(market, 'SAKA')).toBeVisible(); // mine too, so he stays
  });

  test('when players may be shared, an owned one can be signed and still names the owner', async ({ page }) => {
    const market = await open(page, { draft: true, owned: FOURTEEN, budget: 20, rivals: [['u2', ['m1']]], rows: { users: [{ id: 'u2', username: 'Priya' }], league_config: [{ league_id: MOCK_LEAGUE_ID, config_key: 'current_repeats_allowed', config_value: 1 }] } });
    await expect(row(market, 'WATKINS')).toContainText('OWNED · Priya');
    await expect(button(market, 'WATKINS', 'BUY')).toBeEnabled();
  });

  test('a closed market locks every player, but not for a team that was never complete', async ({ page }) => {
    const market = await open(page, { window: 'upcoming', owned: FOURTEEN, budget: 20, squad: built });
    await expect(market.getByText('Transfers locked')).toBeVisible();
    await expect(market.getByTestId('market-row').getByText('LOCKED')).toHaveCount(21);
    await expect(market.getByRole('button', { name: /^(BUY|SELL)$/ })).toHaveCount(0);
    await open(page, { window: 'upcoming', owned: FOURTEEN, budget: 20, squad: { initial_build_complete: false } });
    await expect(button(market, 'WATKINS', 'BUY')).toBeEnabled();
  });

  test('a club that is full, also with my Joker in it, takes nobody else', async ({ page }) => {
    // Three from Arsenal, one of them the Joker I picked before I signed him: he counts too.
    const market = await open(page, { owned: ['p1', 'p3', 'p8'], budget: 60, rows: { daily_jokers: [{ user_id: '00000000-0000-0000-0000-000000000000', player_id: 'p8' }] } });
    await expect(row(market, 'RICE').getByText('Club full')).toBeVisible();
    await expect(market.getByText(/Max 3 per club/)).not.toContainText(/joker/i);
  });

  test('players of knocked-out clubs cannot be signed and can be hidden', async ({ page }) => {
    const out = club_id => ({ league_id: MOCK_LEAGUE_ID, club_id, eliminated_at: '2026-11-20T00:00:00Z' });
    const market = await open(page, { owned: FOURTEEN, budget: 20, rows: { cup_active_clubs: [out('Aston Villa'), out('Everton')] } });
    await expect(row(market, 'WATKINS')).toContainText('ELIMINATED');
    await expect(button(market, 'WATKINS', 'BUY')).toBeDisabled();
    await expect(button(market, 'PICKFORD', 'SELL')).toBeEnabled();
    await market.getByRole('button', { name: 'Hide Eliminated' }).click();
    await expect(row(market, 'WATKINS')).toHaveCount(0);
    await expect(row(market, 'PICKFORD')).toBeVisible(); // mine
    await market.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(row(market, 'WATKINS')).toBeVisible();
  });

  test('a player is found by name without typing special letters', async ({ page }) => {
    const market = await open(page, { rows: { players: [...mine, player('a', 'Martin Ødegaard'), player('b', 'Müller'), player('c', 'Kadıoğlu')] } });
    const search = market.getByPlaceholder('Search player name…');
    for (const [typed, found] of [['odeg', 'MARTIN ØDEGAARD'], ['MULLER', 'MÜLLER'], ['kadioglu', 'KADIOĞLU'], ['øde', 'MARTIN ØDEGAARD']]) {
      await search.fill(typed);
      await expect.poll(() => names(market)).toEqual([found]);
    }
  });

  test('clubs, order and points narrow the list, with my own players first', async ({ page }) => {
    const market = await open(page, { owned: ['p1', 'p10'] });
    await market.getByRole('button', { name: 'Club ▾' }).click();
    await market.getByPlaceholder('Search club…').fill('che');
    await market.getByRole('button', { name: 'Chelsea' }).click();
    await market.getByPlaceholder('Search club…').fill('');
    for (const club of ['Manchester City', 'Crystal Palace']) await market.getByRole('button', { name: club }).click();
    await market.getByRole('button', { name: 'Show 3 Clubs' }).click();
    await expect.poll(() => names(market)).toEqual(['PALMER', 'HAALAND', 'GVARDIOL', 'WHARTON', 'MUNOZ']);
    await market.getByRole('radio', { name: 'Cheapest' }).click();
    await expect.poll(() => names(market)).toEqual(['PALMER', 'MUNOZ', 'WHARTON', 'GVARDIOL', 'HAALAND']);
    await market.getByRole('spinbutton').fill('9');
    await expect.poll(() => names(market)).toEqual(['HAALAND']);
    await market.getByRole('spinbutton').fill('0');
    await market.getByRole('button', { name: '3 Clubs' }).click();
    await market.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect(market.getByTestId('market-row')).toHaveCount(21);
  });

  test('the market opens again as I left it', async ({ page }) => {
    const market = await open(page);
    await filters(market).getByRole('button', { name: 'MID' }).click();
    await market.getByRole('radio', { name: 'Cheapest' }).click();
    await market.getByPlaceholder('Search player name…').fill('a');
    const before = await names(market);
    await page.getByTestId('market-panel-done').click();
    await page.getByTestId('squad-market-btn').click();
    await expect.poll(() => names(market)).toEqual(before);
    await expect(market.getByPlaceholder('Search player name…')).toHaveValue('a');
  });

  test('looking for a replacement starts with everyone in that position, whatever I searched before', async ({ page }) => {
    const market = await open(page);
    await market.getByPlaceholder('Search player name…').fill('raya');
    await page.getByTestId('market-panel-done').click();
    await page.getByTestId('mobile-pitch-token-p15').click();
    await page.getByTestId('player-sheet-replace').click();
    await page.getByTestId('picker-browse-market').click();
    await expect(row(market, 'SOLANKE')).toBeVisible();
    await expect(row(market, 'WHARTON')).toHaveCount(0);
  });

  test('when no player fits my filters, one tap shows everyone again', async ({ page }) => {
    const market = await open(page);
    await filters(market).getByRole('button', { name: 'GK' }).click();
    await market.getByPlaceholder('Search player name…').fill('watkins');
    await expect(market.getByText('No player fits your search and filters.')).toBeVisible();
    await market.getByRole('button', { name: 'Show all players' }).click();
    await expect(market.getByTestId('market-row')).toHaveCount(21);
  });

  test('a name opens the last rounds and the full numbers', async ({ page }) => {
    const market = await open(page);
    await row(market, 'PALMER').getByRole('button', { name: /PALMER/ }).click();
    await expect(row(market, 'PALMER')).toContainText('CHE vs ARS');
    await expect(row(market, 'PALMER').getByRole('cell', { name: '8', exact: true })).toBeVisible();
    await row(market, 'PALMER').getByRole('button', { name: /STATS/ }).click();
    await expect(page.getByRole('dialog').filter({ hasText: 'Palmer' }).last()).toBeVisible();
  });

  test('a player says if he is injured or sent off, and who he plays', async ({ page }) => {
    const market = await open(page, { sentOff: [['m1', 'Aston Villa', '2026-11-20T15:00:00Z']] });
    await expect(row(market, 'SAKA').getByTitle(/Hamstring/)).toBeVisible();
    await expect(row(market, 'WATKINS').getByTitle(/Red card/)).toBeVisible();
    await expect(row(market, 'WHARTON').getByTitle(/tab on My Squad/)).toHaveCount(0);
    await expect(row(market, 'PALMER')).toContainText(/1.1/);
  });

  test('when the owners of a draft league cannot be read the market warns me', async ({ page }) => {
    const market = await open(page, { draft: true, refuse: (method, table, url) => table === 'squads' && url.searchParams.get('select') === 'user_id,players' });
    await expect(market.getByText(/some players may appear available/i)).toBeVisible();
  });

  test('a league that has not drafted yet sends me to the draft', async ({ page }) => {
    await mockMyTeam(page, { draft: true, rows: { draft_allocations: [] } });
    await page.goto(`/market?leagueId=${MOCK_LEAGUE_ID}`);
    await expect(page).toHaveURL(new RegExp(`/league/${MOCK_LEAGUE_ID}/draft`));
  });

  for (const table of ['players', 'squads']) {
    test(`when ${table} cannot be read the market says so, and never shows an empty team with money`, async ({ page }) => {
      let broken = false;
      await mockMyTeam(page, { refuse: (method, name) => broken && name === table });
      await page.goto(`/league/${MOCK_LEAGUE_ID}?tab=team`);
      await expect(page.getByTestId('mobile-pitch-token-p1')).toBeVisible();
      broken = true;
      await page.getByTestId('squad-market-btn').click();
      const market = page.getByTestId('market-panel');
      await expect(market.getByText('Could not load the market')).toBeVisible();
      await expect(market.getByText(/€100/)).toHaveCount(0);
      broken = false;
      await market.getByRole('button', { name: 'Try again' }).click();
      await expect(button(market, 'RAYA', 'SELL')).toBeVisible();
    });
  }
});

// ── 6. League Screen ──────────────────────────────────────────────────────────
test.describe('LeagueScreen', () => {
  test.beforeEach(async ({ page }) => {
    await skipOnboarding(page);
    await page.goto('/league');
    await waitForContent(page);
  });

  test('shows League heading', async ({ page }) => {
    const main = page.locator('[data-testid="main-content"]');
    await expect(main.getByText(/league/i).filter({ visible: true }).first()).toBeVisible();
  });
});

// Written before the screen was split into parts (SPLIT-1), so the parts have to keep doing this.
test.describe('League — list, joining and tabs', () => {
  test.beforeEach(async ({ page }) => {
    await skipOnboarding(page);
    await page.addInitScript(() => localStorage.setItem('forzakit_tour_bets_done', 'true'));
    await page.setViewportSize({ width: 375, height: 812 });
  });
  const LEAGUE = `/league/${MOCK_LEAGUE_ID}`;
  const open = async (page, path, opts) => {
    const calls = await mockMyTeam(page, opts);
    await page.goto(path);
    await waitForContent(page);
    return calls;
  };
  const sent = (calls, name) => calls.filter(c => c.name === name).map(c => c.args);
  const seen = (page, text) => page.getByText(text).filter({ visible: true });
  const tab = (page, name) => page.getByRole('tab', { name }).filter({ visible: true });
  const DEMO = '00000000-0000-0000-0000-000000000000';
  const inHours = h => new Date(Date.now() + h * 36e5).toISOString();
  const SQUAD = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10', 'p11', 'p12', 'p13', 'p14', 'p15'];

  test('my leagues are listed with my place, and archived ones only when I ask', async ({ page }) => {
    const mine = (id, name, more) => ({ league_id: id, user_id: DEMO, rank: 2, total_points: 412, role: 'member', leagues: { id, name, format: 'classic', archived: false, ...more } });
    await open(page, '/league', { rows: { league_members: [mine(MOCK_LEAGUE_ID, 'TEST_Zebra'), mine('L2', 'TEST_Alpha', { format: 'noduplicate' }), mine('L3', 'TEST_Old', { archived: true })] } });
    const row = page.getByRole('button', { name: /^.*TEST_/ }).filter({ visible: true });
    await expect(row).toHaveCount(2);
    await expect(row.first()).toContainText('TEST_Alpha');
    await expect(row.first()).toContainText('412');
    await page.getByLabel('Show archived (1)').filter({ visible: true }).check();
    await expect(row).toHaveCount(3);
    await row.last().click();
    await expect(page).toHaveURL(new RegExp(LEAGUE));
  });

  test('an invite link fills in the code, a wrong code says so, a right one opens the league', async ({ page }) => {
    let answer = { error: 'LEAGUE_NOT_FOUND' };
    const calls = await open(page, '/join?code=test01', { answers: { join_league_by_code: () => answer } });
    const code = page.getByPlaceholder('XXXXXX').filter({ visible: true });
    await expect(code).toHaveValue(/test01/i);
    const join = page.getByRole('button', { name: 'Join →' }).filter({ visible: true });
    for (const [error, says] of [['LEAGUE_NOT_FOUND', /no league found with that code/i], ['LEAGUE_FULL', /league is full/i], ['INSUFFICIENT_BALANCE', /not enough coins/i]]) {
      answer = { error };
      await join.click();
      await expect(seen(page, says)).toBeVisible();
    }
    answer = { success: true, league_id: MOCK_LEAGUE_ID };
    await join.click();
    await expect(page).toHaveURL(new RegExp(LEAGUE));
    await expect(page.getByTestId('mobile-pitch-token-p1')).toBeVisible();
    expect(sent(calls, 'join_league_by_code').at(-1)).toEqual({ p_code: 'TEST01' });
  });

  test('a league I have not joined asks me to join before showing anything', async ({ page }) => {
    const rows = {};
    const joined = { league_id: MOCK_LEAGUE_ID, user_id: DEMO, rank: 1, total_points: 0, users: { username: 'Demo Manager' } };
    rows.league_members = [{ league_id: MOCK_LEAGUE_ID, user_id: 'u2', rank: 1, total_points: 430, users: { username: 'Priya' } }];
    await open(page, LEAGUE, { league: { join_code: 'TEST01' }, rows, answers: { join_league_by_code: () => { rows.league_members.push(joined); return { success: true, league_id: MOCK_LEAGUE_ID }; } } });
    await expect(seen(page, /not a member of this league yet/i)).toBeVisible();
    await expect(seen(page, 'TEST_Sunday League')).toBeVisible();
    await expect(page.getByTestId('mobile-pitch-token-p1')).toHaveCount(0);
    await expect(page.getByPlaceholder('XXXXXX')).toHaveValue('TEST01');
    await page.getByRole('button', { name: 'Join →' }).click();
    await expect(page.getByTestId('mobile-pitch-token-p1')).toBeVisible();
  });

  test('a league that is gone says so, and one that could not be loaded can be tried again', async ({ page }) => {
    await open(page, '/league/GONE');
    await expect(seen(page, /league isn't available/i)).toBeVisible();
    let down = true;
    await open(page, LEAGUE, { refuse: (method, table) => down && table === 'leagues' });
    await expect(seen(page, /could not load/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/league isn't available/i)).toHaveCount(0);
    down = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByTestId('mobile-pitch-token-p1')).toBeVisible();
  });

  test('the header shows my place and how far I am behind', async ({ page }) => {
    await open(page, LEAGUE);
    await expect(page.getByRole('heading', { name: 'TEST_Sunday League' }).filter({ visible: true })).toBeVisible();
    await expect(seen(page, '3 members')).toBeVisible();
    await expect(seen(page, /#2 rank · 412 points · −18 behind 1st/)).toBeVisible();
  });

  test('the tabs fit the kind of league, and an address with a tab opens it', async ({ page }) => {
    await open(page, `${LEAGUE}?tab=table`);
    await expect(tab(page, 'Table')).toHaveAttribute('aria-selected', 'true');
    await expect(tab(page, 'Trading')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'H2H fixtures' })).toHaveCount(0);
    await tab(page, 'Stats').click();
    await expect(page).toHaveURL(/tab=stats/);
    await page.reload();
    await expect(tab(page, 'Stats')).toHaveAttribute('aria-selected', 'true');

    await open(page, `${LEAGUE}?tab=table`, { draft: true, league: { h2h_enabled: true } });
    await expect(tab(page, 'Trading')).toBeVisible();
    await page.getByRole('button', { name: 'H2H fixtures' }).click();
    await expect(page).toHaveURL(/tab=h2h/);
    await expect(tab(page, 'Table')).toHaveAttribute('aria-selected', 'true');
  });

  test('only the league admin gets the admin page, and it stays open after a reload', async ({ page }) => {
    await open(page, LEAGUE, { league: { created_by: 'u2' } });
    await expect(page.getByRole('heading', { name: 'TEST_Sunday League' }).filter({ visible: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'League admin' })).toHaveCount(0);
    await open(page, LEAGUE, { league: { created_by: DEMO } });
    const admin = page.getByRole('button', { name: 'League admin' }).filter({ visible: true });
    await admin.click();
    await expect(admin).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(admin).toHaveAttribute('aria-pressed', 'true');
  });

  const STATUS = [
    ['draft open for days', { deadline: 72, sent: false }, /draft is open — submit your ranked list/i],
    ['draft closing', { deadline: 30.5, sent: false }, /draft closes in 30h/i],
    ['draft closing today', { deadline: 5.5, sent: false }, /draft closes in 5h — submit your ranked list now/i],
    ['my list is in, I am the admin', { deadline: 72, sent: true, admin: true }, /draft submissions 2\/3 managers · deadline/i],
    ['deadline passed, I am the admin', { deadline: -1, sent: true, admin: true }, /draft submissions 2\/3 managers — deadline passed/i],
    ['no deadline yet, I am the admin', { admin: true }, /set a draft deadline/i],
    ['draft done, nobody signed yet', { drafted: true, squad: null }, /no squad yet — head to the market/i],
    ['draft done, too small a team', { drafted: true, squad: SQUAD.slice(0, 9) }, /squad too small — 9\/11 players\. need 2 more/i],
    ['draft done, one place empty', { drafted: true, squad: SQUAD.slice(0, 14) }, /squad incomplete — 14\/15 players\. 1 empty slot\./i],
  ];
  for (const [when, { deadline, sent: sentList, admin, drafted, squad }, says] of STATUS) {
    test(`one status line at a time — ${when}`, async ({ page }) => {
      await open(page, `${LEAGUE}?tab=table`, {
        draft: true, owned: squad === undefined ? SQUAD : squad,
        league: { created_by: admin ? DEMO : 'u2', draft_deadline: deadline ? inHours(deadline) : null },
        rows: {
          draft_allocations: drafted ? [{ id: 'A1', league_id: MOCK_LEAGUE_ID, user_id: DEMO, allocated_players: ['p1'] }] : [],
          draft_submissions: sentList ? [{ id: 'D1', league_id: MOCK_LEAGUE_ID, user_id: DEMO, phase: 'group' }] : [],
        },
        answers: { who_sent_draft_lists: [{ kind: 'draft', phase: 'group' }, { kind: 'draft', phase: 'group' }, { kind: 'wishlist', phase: 'group' }] },
      });
      const line = page.getByRole('status').filter({ hasText: /draft|squad/i });
      await expect(line).toHaveText(says);
      await expect(line).toHaveCount(1);
    });
  }
  test('no status line in a classic league with a full team', async ({ page }) => {
    await open(page, `${LEAGUE}?tab=table`, { league: { created_by: DEMO } });
    await expect(tab(page, 'Table')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('status').filter({ hasText: /draft|squad/i })).toHaveCount(0);
  });

  const manager = (page, name) => page.getByRole('button', { name: new RegExp(`^${name}, place`) }).filter({ visible: true });
  test('tapping a manager shows their players from keeper to forward, or that they have none', async ({ page }) => {
    await open(page, `${LEAGUE}?tab=table`, { rivals: [['u2', ['m1', 'm5', 'p2', 'm6']]] });
    await manager(page, 'Priya').click();
    const sheet = page.getByRole('dialog', { name: "Priya's squad" });
    await expect(sheet).toContainText('1st · 430 pts');
    await expect(sheet).toContainText(/Pickford.*Munoz.*Wharton.*Watkins/s);
    await expect(sheet.getByRole('button', { name: 'Trade' })).toHaveCount(0); // draft leagues only
    await sheet.getByRole('button', { name: 'Close' }).click();
    await manager(page, 'Tom').click();
    await expect(page.getByRole('dialog', { name: "Tom's squad" })).toContainText(/no players yet/i);
  });

  test('a trade is offered from the table: same position only, and a refusal is explained', async ({ page }) => {
    let answer = { ok: false, error: 'INSUFFICIENT_BUDGET' };
    const calls = await open(page, `${LEAGUE}?tab=table`, { draft: true, rivals: [['u2', ['m1', 'm5']], ['u3', ['m2']]], answers: { submit_trade_proposal: () => answer } });
    await manager(page, 'Priya').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Trade' }).first().click(); // Wharton, a midfielder
    const sheet = page.getByRole('dialog', { name: 'Trade with Priya' });
    const send = sheet.getByRole('button', { name: 'Broadcast Proposal' });
    await expect(sheet.getByLabel('Their player')).toHaveValue('m5');
    await send.click();
    await expect(sheet).toContainText('Select a player from each squad');
    await expect(sheet.getByLabel('My player').locator('option', { hasText: 'Haaland' })).toBeDisabled();
    await sheet.getByLabel('My player').selectOption('p12');
    await sheet.getByLabel('Cash sweetener').fill('2');
    await send.click();
    await expect(sheet).toContainText('Not enough budget');
    answer = { ok: true };
    await send.click();
    await expect(page.getByText('Trade proposal sent!')).toBeVisible();
    await expect(sheet).toHaveCount(0);
    expect(sent(calls, 'submit_trade_proposal').at(-1)).toEqual({ p_league_id: MOCK_LEAGUE_ID, p_proposer_squad_id: 'TEST_S1', p_target_squad_id: 'S-u2', p_proposer_player_id: 'p12', p_target_player_id: 'm5', p_cash_sweetener: 2, p_points_sweetener: 0 });
  });

  test('a trade I closed does not follow me to the next manager', async ({ page }) => {
    await open(page, `${LEAGUE}?tab=table`, { draft: true, rivals: [['u2', ['m5']], ['u3', ['m2']]] });
    await manager(page, 'Priya').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Trade' }).click();
    const sheet = page.getByRole('dialog', { name: 'Trade with' });
    await sheet.getByLabel('My player').selectOption('p12');
    await sheet.getByLabel('Points penalty').fill('20');
    await sheet.getByRole('button', { name: 'Close' }).click();
    await manager(page, 'Tom').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Trade' }).click();
    await expect(sheet.getByLabel('Their player')).toHaveValue('m2');
    await expect(sheet.getByLabel('My player')).toHaveValue('');
    await expect(sheet).toContainText('0 pts');
  });

  test('a new league is made in the Clubhouse I pick, and its invite code comes right after', async ({ page }) => {
    let refused = true;
    const calls = await open(page, '/league', {
      rows: {
        circle_members: [{ user_id: DEMO, role: 'admin', circles: { id: 'C1', name: 'TEST_Club', archived: false } }, { user_id: DEMO, role: 'member', circles: { id: 'C2', name: 'TEST_Other', archived: false } }],
        tournaments: [{ forza_id: 'T1', name: 'TEST_Cup', available_for_league_creation: true, status: 'active' }],
      },
      refuse: (method, table) => refused && table === 'create_league',
      answers: { create_league: { id: MOCK_LEAGUE_ID, name: 'TEST_New', format: 'noduplicate', join_code: 'NEW123', max_members: 20, tournament_id: 'T1' } },
    });
    await page.getByRole('button', { name: /create (a )?league/i }).filter({ visible: true }).first().click();
    const next = page.getByRole('button', { name: 'Continue' });
    await expect(next).toBeDisabled();
    await page.getByRole('button', { name: /TEST_Other/ }).click();
    await next.click();
    const start = page.getByRole('button', { name: 'Start Season' });
    await expect(start).toBeDisabled();
    await page.getByPlaceholder(/league/i).fill('TEST_New');
    await page.getByText('Draft + H2H', { exact: false }).first().click();
    await start.click();
    await expect(page.getByText(/could not create league/i)).toBeVisible();
    refused = false;
    await start.click();
    await expect(page.getByText('NEW123').first()).toBeVisible();
    expect(sent(calls, 'create_league').at(-1)).toMatchObject({ p_name: 'TEST_New', p_format: 'noduplicate', p_h2h_enabled: true, p_tournament_id: 'T1', p_circle_id: 'C2' });
  });

  test('a link to another tab of the league I am in opens that tab', async ({ page }) => {
    await open(page, `${LEAGUE}?tab=table`);
    await expect(tab(page, 'Table')).toHaveAttribute('aria-selected', 'true');
    await page.evaluate(to => { window.history.pushState({}, '', to); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, `${LEAGUE}?tab=stats`);
    await expect(tab(page, 'Stats')).toHaveAttribute('aria-selected', 'true');
    await expect(tab(page, 'Table')).toHaveAttribute('aria-selected', 'false');
  });

  test('a notice opens the right place, and only a bet notice puts a dot on Bets', async ({ page }) => {
    const notice = (id, notification_type, title) => ({ id, league_id: MOCK_LEAGUE_ID, notification_type, title, is_read: false, created_at: inHours(-2) });
    const dot = tab(page, /^Bets/).getByLabel('new');
    const calls = await open(page, `${LEAGUE}?tab=table`, { draft: true, rows: { league_notifications: [notice('n1', 'trade_proposed', 'TEST_An offer')] }, answers: { get_unread_notification_count: 1 } });
    await page.getByRole('button', { name: 'Notifications, 1 unread' }).filter({ visible: true }).click();
    await expect(seen(page, '2h ago')).toBeVisible();
    await expect(dot).toHaveCount(0);
    await seen(page, 'TEST_An offer').click();
    await expect(tab(page, 'Trading')).toHaveAttribute('aria-selected', 'true');
    await expect.poll(() => sent(calls, 'mark_notification_read')).toEqual([{ p_notification_id: 'n1' }]);

    await open(page, `${LEAGUE}?tab=table`, { rows: { league_notifications: [notice('n2', 'bet_opened', 'TEST_A bet')] }, answers: { get_unread_notification_count: 1 } });
    await expect(dot).toBeVisible();
  });
});

// ── 7. Live Screen ────────────────────────────────────────────────────────────
test.describe('League admin — making a bet', () => {
  const DEMO = '00000000-0000-0000-0000-000000000000';
  const inHours = h => new Date(Date.now() + h * 36e5).toISOString();
  const TYPES = ['match_result', 'clean_sheet', 'goals_ou', 'red_card_in_match', 'anytime_goalscorer', 'top_scorer', 'free_bet'].map(slug => ({ id: `T-${slug}`, slug }));
  const match = (id, home_team, away_team, h) => ({ id, home_team, away_team, kickoff_at: inHours(h), matchday_id: 'M2', tournament_id: 'T1', status: 'scheduled' });
  const MATCHES = [match('F8', 'Arsenal', 'Chelsea', 48), match('F9', 'Liverpool', 'Everton', 72)];
  const open = async (page, rows, more) => {
    await skipOnboarding(page);
    await page.addInitScript(() => localStorage.setItem('forzakit_tour_commissioner_done', 'true'));
    const calls = await mockMyTeam(page, { league: { created_by: DEMO }, rows: { bet_templates: TYPES, fixtures: MATCHES, bet_instances: [], matchday_deadlines: [{ deadline_at: inHours(47), matchday_id: 'M2', tournament_id: 'T1' }], ...rows }, ...more });
    await page.goto(`/league/${MOCK_LEAGUE_ID}?tab=commissioner`);
    await expect(button(page, /MATCH/).first()).toBeVisible();
    return calls;
  };
  const button = (page, name) => page.getByRole('button', { name }).filter({ visible: true });
  const seen = (page, text) => page.getByText(text).filter({ visible: true }).first();
  const pick = async (page, group, type) => {
    const named = button(page, type);
    if (!await named.count()) await button(page, new RegExp(`^.{0,3}${group}`, 'i')).first().click();
    await named.click();
  };
  const title = page => page.getByPlaceholder(/^Bet title/).filter({ visible: true });
  const question = page => page.getByPlaceholder(/^Question shown/).filter({ visible: true });
  const create = page => button(page, /^CREATE BET/i);
  const made = calls => calls.filter(c => c.name === 'POST bet_instances').map(c => c.args);
  const game = (page, home) => button(page, new RegExp(`${home}.*vs`));

  test('a bet on a match goes in with its three answers, the match and the time it closes', async ({ page }) => {
    const calls = await open(page);
    await pick(page, 'MATCH', /Match Result/);
    await expect(create(page)).toBeDisabled();
    await expect(seen(page, /Select a match/)).toBeVisible();
    await game(page, 'Arsenal').click();
    await expect(title(page)).toHaveValue('Arsenal vs Chelsea');
    await expect(question(page)).toHaveValue('Predict the result of this match. (Arsenal vs Chelsea)');
    await page.locator('input[type="number"]').filter({ visible: true }).first().fill('8');
    await create(page).click();
    await expect(seen(page, /“Arsenal vs Chelsea”|"Arsenal vs Chelsea" created with 3 options/)).toBeVisible();
    expect(made(calls)).toHaveLength(1);
    expect(made(calls)[0]).toMatchObject({ league_id: MOCK_LEAGUE_ID, template_id: 'T-match_result', title: 'Arsenal vs Chelsea', reward_value: 8, reward_type: 'points', scope_type: 'match', scope_ref: 'F8' });
    expect(made(calls)[0].options.map(o => o.label)).toEqual(['Arsenal Win', 'Draw', 'Chelsea Win']);
    const closes = new Date(made(calls)[0].deadline_at) - Date.now();
    expect(Math.abs(closes / 36e5 - 47)).toBeLessThan(0.1);
  });

  test('over or under names the number from the start, also without a match', async ({ page }) => {
    const calls = await open(page);
    await pick(page, 'STATS', /^.{0,3}Goals O\/U/);
    await expect(question(page)).toHaveValue('Over or under 2.5 goals?');
    await button(page, '3.5').click();
    await expect(question(page)).toHaveValue('Over or under 3.5 goals?');
    await create(page).click();
    await expect.poll(() => made(calls).length).toBe(1);
    expect(made(calls)[0]).toMatchObject({ prompt: 'Over or under 3.5 goals?', scope_ref: null });
    expect(made(calls)[0].options.map(o => o.label)).toEqual(['Over 3.5', 'Under 3.5']);
  });

  test('letting go of the match takes it out of the question too', async ({ page }) => {
    await open(page);
    await pick(page, 'MATCH', /Red Card in the Match/);
    await game(page, 'Arsenal').click();
    await expect(question(page)).toHaveValue(/Arsenal vs Chelsea/);
    await game(page, 'Arsenal').click();
    await expect(question(page)).toHaveValue('Will there be a red card in this match?');
    await expect(title(page)).toHaveValue('Red Card in the Match');
  });

  test('what I wrote myself stays when I pick a match', async ({ page }) => {
    await open(page);
    await pick(page, 'MATCH', /Match Result/);
    await title(page).fill('TEST_Derby');
    await question(page).fill('TEST_Who takes it?');
    await game(page, 'Arsenal').click();
    await expect(title(page)).toHaveValue('TEST_Derby');
    await expect(question(page)).toHaveValue('TEST_Who takes it?');
  });

  test('scorers come from the two clubs, and those of another match do not stay behind', async ({ page }) => {
    const calls = await open(page);
    await pick(page, 'PLAYERS', /Anytime Goalscorer/);
    await game(page, 'Arsenal').click();
    await page.getByRole('button', { name: 'ALL', exact: true }).filter({ visible: true }).click();
    await expect(button(page, /Palmer/)).toBeVisible();
    await expect(button(page, /Isak/)).toHaveCount(0);
    for (const name of [/Palmer/, /Saka/]) await button(page, name).click();
    await expect(seen(page, /2 PLAYERS SELECTED/i)).toBeVisible();
    await game(page, 'Liverpool').click();
    await expect(seen(page, /0 PLAYERS SELECTED/i)).toBeVisible();
    await expect(create(page)).toBeDisabled();
    await page.getByPlaceholder('Search player or club…').filter({ visible: true }).fill('mykol');
    await button(page, /Mykolenko/).click();
    await page.getByPlaceholder('Search player or club…').filter({ visible: true }).fill('');
    await button(page, /Isak/).click();
    await create(page).click();
    await expect.poll(() => made(calls).length).toBe(1);
    expect(made(calls)[0].options.map(o => [o.key, o.label])).toEqual([['p7', 'Mykolenko'], ['p13', 'Isak']]);
  });

  test('a bet on the whole round takes its dates from the round, and closes before the first match', async ({ page }) => {
    let down = 'matchday_deadlines';
    const calls = await open(page, {}, { refuse: (method, table) => table === down });
    await pick(page, 'PLAYERS', /Top Scorer/);
    await expect(seen(page, /players could not be loaded/i)).toBeVisible();
    down = null;
    await button(page, 'Try again').first().click();
    await page.getByRole('button', { name: 'ALL', exact: true }).filter({ visible: true }).click();
    for (const name of [/Palmer/, /Isak/]) await button(page, name).click();
    await expect(button(page, /Haaland/)).toHaveCount(0); // his club does not play
    const closes = page.getByLabel('Picks close').filter({ visible: true });
    const inTime = await closes.inputValue();
    await closes.fill(await page.getByLabel('Last match').filter({ visible: true }).inputValue());
    await expect(seen(page, /Picks must close before the first match/)).toBeVisible();
    await expect(create(page)).toBeDisabled();
    await closes.fill(inTime);
    await create(page).click();
    await expect.poll(() => made(calls).length).toBe(1);
    expect(made(calls)[0]).toMatchObject({ template_id: 'T-top_scorer', scope_type: 'matchday', scope_ref: null, prompt: 'Who will score the most goals this matchday?' });
  });

  test('my own question needs two different answers', async ({ page }) => {
    const calls = await open(page);
    await pick(page, 'CUSTOM', /Free Bet/);
    const option = n => page.getByPlaceholder(`Option ${n}…`).filter({ visible: true });
    await expect(create(page)).toBeDisabled();
    await option(1).fill('TEST_Yes');
    await option(3).fill('test_yes ');
    await expect(create(page)).toBeDisabled();
    await option(3).fill('TEST_No');
    await create(page).click();
    await expect.poll(() => made(calls).length).toBe(1);
    expect(made(calls)[0].options.map(o => o.label)).toEqual(['TEST_Yes', 'TEST_No']);
  });

  test('a reward below one cannot be given', async ({ page }) => {
    const calls = await open(page);
    await pick(page, 'CUSTOM', /Free Bet/);
    for (const n of [1, 2]) await page.getByPlaceholder(`Option ${n}…`).filter({ visible: true }).fill(`TEST_${n}`);
    const reward = page.locator('input[type="number"]').filter({ visible: true }).first();
    for (const wrong of ['-5', '0', '']) {
      await reward.fill(wrong);
      await expect(create(page)).toBeDisabled();
    }
    await reward.fill('3');
    await create(page).click();
    await expect.poll(() => made(calls).length).toBe(1);
    expect(made(calls)[0].reward_value).toBe(3);
  });

  test('the same bet cannot run twice, but one on another match can', async ({ page }) => {
    const calls = await open(page, { bet_instances: [{ id: 'B1', league_id: MOCK_LEAGUE_ID, template_id: 'T-match_result', title: 'TEST_First', status: 'open', scope_ref: 'F8', options: [], deadline_at: inHours(40) }, { id: 'B2', league_id: MOCK_LEAGUE_ID, template_id: 'T-red_card_in_match', title: 'TEST_Red', status: 'open', scope_ref: 'F8', options: [], deadline_at: inHours(40) }] });
    await pick(page, 'MATCH', /Match Result/);
    await game(page, 'Arsenal').click();
    await create(page).click();
    await expect(seen(page, /already exists.*TEST_First/)).toBeVisible();
    expect(made(calls)).toEqual([]);
    await game(page, 'Liverpool').click();
    await create(page).click();
    await expect.poll(() => made(calls).length).toBe(1);
    // One that belongs to no match is not the same as the one on Arsenal's match.
    await pick(page, 'MATCH', /Red Card in the Match/);
    await create(page).click();
    await expect.poll(() => made(calls).length).toBe(2);
  });

  test('matches, players or bet types that cannot be read are said, and can be tried again', async ({ page }) => {
    let down = 'fixtures';
    const calls = await open(page, {}, { refuse: (method, table) => table === down });
    await pick(page, 'MATCH', /Match Result/);
    await expect(seen(page, /matches could not be loaded/i)).toBeVisible();
    down = null;
    await button(page, 'Try again').first().click();
    await expect(game(page, 'Arsenal')).toBeVisible();

    await button(page, /^Change/).click();
    down = 'players';
    await pick(page, 'PLAYERS', /Anytime Goalscorer/);
    await expect(seen(page, /players could not be loaded/i)).toBeVisible();
    down = null;
    await button(page, 'Try again').first().click();
    await expect(button(page, /Haaland/)).toBeVisible();

    await button(page, /^Change/).click();
    await pick(page, 'MATCH', /Match Result/);
    await game(page, 'Arsenal').click();
    down = 'bet_templates';
    await create(page).click();
    await expect(seen(page, /could not be created|Refused by the test/i)).toBeVisible();
    expect(made(calls)).toEqual([]);
  });

  test('a bet the server refuses says so, and what I filled in stays', async ({ page }) => {
    await open(page, {}, { refuse: (method, table) => method === 'POST' && table === 'bet_instances' });
    await pick(page, 'MATCH', /Match Result/);
    await game(page, 'Arsenal').click();
    await create(page).click();
    await expect(seen(page, /Refused by the test/)).toBeVisible();
    await expect(title(page)).toHaveValue('Arsenal vs Chelsea');
    await expect(create(page)).toBeEnabled();
  });
});

test.describe('Old addresses', () => {
  for (const old of ['/live', '/scores', '/admin']) {
    test(`${old} opens Home, where the live scores are now`, async ({ page }) => {
      await skipOnboarding(page);
      await page.goto(old);
      await expect(page).toHaveURL('/home');
      await waitForContent(page);
    });
  }
});

// ── 10. Layout consistency ────────────────────────────────────────────────────
test.describe('Layout consistency', () => {
  test('desktop — top bar offset applied (content not behind top bar)', async ({ page }) => {
    await skipOnboarding(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await waitForContent(page);

    // Main content wrapper sits below the 56px top bar
    const mainContent = page.locator('[data-testid="main-content"]');
    const box = await mainContent.boundingBox();
    expect(box?.y ?? 0).toBeGreaterThanOrEqual(50);
  });

  test('mobile — bottom nav does not obscure content', async ({ page }) => {
    await skipOnboarding(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/clubhouse');
    await waitForContent(page);

    // Main content must have padding-bottom so last items aren't behind the 64px nav
    const paddingBottom = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="main-content"]');
      if (!el) return 0;
      // getComputedStyle returns resolved px value even for calc()
      return parseFloat(getComputedStyle(el).paddingBottom);
    });
    expect(paddingBottom).toBeGreaterThanOrEqual(60);
  });

  test('404 redirect to home', async ({ page }) => {
    await skipOnboarding(page);
    await page.goto('/this-route-does-not-exist');
    await waitForContent(page);
    // NotFoundScreen shows a "← Back to Home" button — no auto-redirect
    await page.getByRole('button', { name: /back to home/i }).click();
    // / redirects to /home
    await expect(page).toHaveURL(/\/(home)?$/);
  });
});
