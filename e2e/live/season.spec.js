// One small season, played by two real people through the real screens: sign in, make a league,
// join it, build a team, make a transfer, talk, bet, settle. No mocks, no skips: a step that cannot
// be done is a failure. Steps depend on each other, so the first failure stops the run.
import { test, expect } from '@playwright/test';
import { CLUBHOUSE, HELLO, LEAGUE_PREFIX, coins, openBrowserFor, openSite, removeLeague, requireSettings, signIn, typeLogin } from './people.js';

test.describe.configure({ mode: 'serial' });

const STAKE = 10;
const WINNINGS = 9; // the other person's 10, less the 5% fee on the 20 staked
let ana, ben, league, stamp, leagueUrl;

test.beforeAll(async ({ browser }, info) => {
  requireSettings();
  stamp = `${info.project.name}_${Date.now().toString(36)}`;
  league = `${LEAGUE_PREFIX}${stamp}`;
  const { viewport, userAgent, isMobile, hasTouch, deviceScaleFactor, baseURL } = info.project.use;
  const options = { viewport, userAgent, isMobile, hasTouch, deviceScaleFactor, baseURL };
  ana = await openBrowserFor(browser, 'TEST_Ana', options);
  ben = await openBrowserFor(browser, 'TEST_Ben', options);
});

test.afterEach(async ({}, info) => {
  if (info.status === info.expectedStatus) return;
  for (const p of [ana, ben]) {
    if (p) await p.page.screenshot({ path: `live-pictures/${info.project.name}-${info.title.replace(/\W+/g, '-').slice(0, 50)}-${p.name}.png` });
  }
});

test.afterAll(async () => {
  try {
    if (leagueUrl) expect(await removeLeague(ana, league), 'the test league is removed').toBeGreaterThan(0);
  } finally {
    await ana?.context.close();
    await ben?.context.close();
  }
});

const openMarket = async (p) => {
  await p.page.getByRole('tab', { name: 'Market', exact: true }).click();
  const market = p.page.getByTestId('market-panel');
  await expect(market.getByRole('button', { name: /^(BUY|SELL)$/ }).first()).toBeVisible();
  return market;
};
const openBets = async (p) => {
  await p.page.goto('/bets');
  await expect(p.page.getByLabel('Who you are betting').locator('option', { hasText: 'TEST_' }).first()).toBeAttached();
};

test('someone who is not signed in gets the login page', async () => {
  await openSite(ana);
  for (const screen of ['/league', '/squad', '/wallet']) {
    await ana.page.goto(screen);
    await expect(ana.page.locator('#auth-signin-email')).toBeVisible();
    await expect(ana.page.getByTestId('main-content')).toHaveCount(0);
  }
});

test('a wrong password is refused', async () => {
  await openSite(ana);
  await typeLogin(ana, 'not-the-password');
  await expect(ana.page.getByText(/invalid|incorrect|wrong/i).first()).toBeVisible();
  await expect(ana.page.locator('#auth-signin-email')).toBeVisible();
  // The refusal is the point here, so it does not count as a problem.
  ana.problems = ana.problems.filter(p => !p.endsWith('400 from /auth/v1/token'));
});

test('two people sign in through the login page', async () => {
  await signIn(ana);
  await signIn(ben);
  await expect(ana.page.getByRole('button', { name: new RegExp(CLUBHOUSE) }).first()).toBeVisible();
  await expect(ben.page.getByRole('button', { name: new RegExp(CLUBHOUSE) }).first()).toBeVisible();
});

test('Ana makes a league', async () => {
  await ana.page.goto('/clubhouse');
  await ana.page.getByRole('button', { name: '+', exact: true }).click();
  await ana.page.getByPlaceholder('e.g. Sunday League Redux').fill(league);
  // The list of tournaments takes a moment on a real connection.
  await expect(ana.page.locator('select option', { hasText: 'Loading...' })).toHaveCount(0);
  await ana.page.getByRole('button', { name: /create competition/i }).click();
  await ana.page.waitForURL(/\/league\/[0-9a-f-]{36}/);
  leagueUrl = new URL(ana.page.url()).pathname;
  await expect(ana.page.getByRole('button', { name: 'League admin' })).toBeVisible();
  await expect(ana.page.getByText(league).filter({ visible: true }).first()).toBeVisible();
});

test('Ben finds the league in the Clubhouse and joins it', async () => {
  await ben.page.goto('/clubhouse');
  await ben.page.getByRole('button', { name: /^Leagues/ }).click();
  await ben.page.getByRole('button', { name: new RegExp(league) }).filter({ visible: true }).last().click();
  await expect(ben.page.getByPlaceholder('XXXXXX')).toHaveValue(/^[A-Z0-9]{4,}$/);
  await ben.page.getByRole('button', { name: /^JOIN/i }).click();
  await expect(ben.page.getByRole('tab', { name: 'My team' })).toBeVisible();
});

test('Ben signs his first fifteen players, free, and they are still there after a reload', async () => {
  test.setTimeout(150_000); // the app signs players one by one, about two seconds each
  await ben.page.goto(leagueUrl);
  const market = await openMarket(ben);
  await market.getByRole('button', { name: /^\W*Fill$/ }).click();
  // Fill adds players a few at a time.
  await expect(market.getByText(/Pending transfers · 15/)).toBeVisible();
  await expect(market.getByText(/pt cost/)).toHaveCount(0);
  await market.getByRole('button', { name: 'Confirm transfers' }).click();
  await expect(ben.page.getByText('Transfers confirmed: 15 changes.')).toBeVisible({ timeout: 100_000 });
  await ben.page.reload();
  await expect(ben.page.getByText(/NO SQUAD BUILT YET/i)).toHaveCount(0);
  await expect((await openMarket(ben)).getByRole('button', { name: 'SELL', exact: true })).toHaveCount(15);
});

test('Ben swaps one player for another', async () => {
  const market = ben.page.getByTestId('market-panel');
  const mine = () => market.getByRole('button', { name: 'SELL', exact: true });
  const nameOf = button => button.locator('xpath=ancestor::*[@data-testid="market-row"]').getByTestId('market-row-name').innerText();

  // While matches are being played the market is shut. Then the rule itself is what gets checked.
  if (await market.getByText('Window closed').first().isVisible()) {
    await mine().last().click();
    await expect(ben.page.getByText(/Transfers are locked|Market locked/).first()).toBeVisible();
    await expect(mine()).toHaveCount(15);
    return;
  }

  const sold = await nameOf(mine().last());
  await mine().last().click();
  // Selling the captain asks first; anyone else goes straight into the basket.
  const captainWarning = ben.page.getByRole('button', { name: 'Add to basket', exact: true });
  await expect(captainWarning.or(market.getByRole('button', { name: 'Confirm transfers' })).first()).toBeVisible();
  if (await captainWarning.isVisible()) await captainWarning.click();
  await expect(mine()).toHaveCount(14);

  // The list opens on the dearest players, who may all be out of reach.
  await market.getByRole('switch', { name: /Only players I can sign/ }).click();
  const buy = market.locator('button:enabled', { hasText: /^BUY$/ }).first();
  const bought = await nameOf(buy);
  await buy.click();
  await market.getByRole('button', { name: 'Confirm transfers' }).click();
  await expect(ben.page.getByText('Transfers confirmed: 1 change.')).toBeVisible();

  await ben.page.reload();
  await openMarket(ben);
  await expect(mine()).toHaveCount(15);
  const team = await Promise.all((await mine().all()).map(nameOf));
  expect(team).toContain(bought);
  expect(team).not.toContain(sold);
});

test('both people are in the league table', async () => {
  await ana.page.goto(leagueUrl);
  await ana.page.getByRole('tab', { name: 'Table' }).click();
  await expect(ana.page.getByText('TEST_Ana').filter({ visible: true }).first()).toBeVisible();
  await expect(ana.page.getByText('TEST_Ben').filter({ visible: true }).first()).toBeVisible();
});

test('a message in the Room reaches the other person without a reload', async () => {
  const text = `${HELLO}${stamp}`;
  for (const p of [ana, ben]) {
    await p.page.goto('/clubhouse');
    await p.page.getByRole('button', { name: /^The Room/ }).click();
    await expect(p.page.getByLabel('Message the Room').filter({ visible: true })).toBeVisible();
  }
  await ana.page.getByLabel('Message the Room').filter({ visible: true }).fill(text);
  await ana.page.getByRole('button', { name: 'SEND' }).filter({ visible: true }).click(); // once the Room is ready
  await expect(ben.page.getByText(text).filter({ visible: true })).toBeVisible();
  await ana.page.getByText(text).filter({ visible: true }).click();
  await ana.page.getByRole('button', { name: 'Delete message' }).click();
  await expect(ana.page.getByText(text)).toHaveCount(0);
  await ben.page.reload();
  await ben.page.getByRole('button', { name: /^The Room/ }).click();
  await expect(ben.page.getByLabel('Message the Room').filter({ visible: true })).toBeVisible();
  await expect(ben.page.getByText(text)).toHaveCount(0);
});

test('a bet is offered, taken and settled, and the coins move', async () => {
  const bet = `Test bet ${stamp}`;
  await openBets(ana);
  await openBets(ben);
  await expect.poll(() => coins(ana)).toBeGreaterThanOrEqual(STAKE);
  await expect.poll(() => coins(ben)).toBeGreaterThanOrEqual(STAKE);
  const before = { ana: await coins(ana), ben: await coins(ben) };

  await ana.page.getByLabel('Who you are betting').selectOption({ label: 'TEST_Ben' });
  await ana.page.getByLabel('Stake in coins').fill(String(STAKE));
  await ana.page.getByLabel('What the bet is').fill(bet);
  await ana.page.getByRole('button', { name: 'Put it to TEST_Ben' }).click();
  await expect(ana.page.getByText('Bet sent.')).toBeVisible();
  await expect.poll(() => coins(ana)).toBe(before.ana - STAKE);

  const card = p => p.page.getByText(bet).filter({ visible: true }).first()
    .locator('xpath=ancestor::*[.//button[not(starts-with(@aria-label, "Open the conversation"))]][1]');
  await ben.page.reload();
  await card(ben).getByRole('button', { name: 'Take it' }).click();
  await expect.poll(() => coins(ben)).toBe(before.ben - STAKE);

  // Whoever has fewer coins wins, so the two never run out however often this is played.
  const anaWins = before.ana <= before.ben;
  await ana.page.reload();
  await card(ana).getByRole('button', { name: 'Declare result' }).click();
  await ana.page.getByRole('button', { name: anaWins ? 'You won' : 'TEST_Ben won', exact: true }).click();
  await ana.page.getByRole('button', { name: 'Declare Result', exact: true }).last().click();
  await expect(ana.page.getByRole('button', { name: 'You won', exact: true })).toHaveCount(0);

  await ben.page.reload();
  await card(ben).getByRole('button', { name: 'Confirm' }).click();
  await expect(ben.page.getByText(/coins settled/)).toBeVisible();
  await ana.page.reload();
  await ben.page.reload();
  await expect.poll(() => coins(ana)).toBe(before.ana + (anaWins ? WINNINGS : -STAKE));
  await expect.poll(() => coins(ben)).toBe(before.ben + (anaWins ? -STAKE : WINNINGS));
});

test('nothing crashed and no database call was refused along the way', async () => {
  expect([...ana.problems, ...ben.problems]).toEqual([]);
});
