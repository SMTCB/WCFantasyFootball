// One small season, played by two real people through the real screens: sign in, make a league,
// join it, build a team, make a transfer, talk, bet, settle. No mocks, no skips: a step that cannot
// be done is a failure. Steps depend on each other, so the first failure stops the run.
import { test, expect } from '@playwright/test';
import { CLUBHOUSE, HELLO, LEAGUE_PREFIX, coins, openBrowserFor, openSite, removeLeague, requireSettings, signIn, typeLogin } from './people.js';

test.describe.configure({ mode: 'serial' });

const STAKE = 10;
const WINNINGS = 10; // what the other person staked: nothing is removed from the pot
let ana, ben, league, stamp, leagueUrl;
let matchesOn = false; // while matches are played, a player who has started is locked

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
  await expect(market.getByTestId('market-row').first()).toBeVisible();
  return market;
};
// Mine, also while the market is shut and has no SELL buttons.
const owned = market => market.getByTestId('market-row').filter({ hasText: 'OWNED' });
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
  await ben.page.goto(leagueUrl);
  const market = await openMarket(ben);
  await market.getByRole('button', { name: /^\W*Fill$/ }).click();
  // At once, without waiting for the list to be complete: it must never be there in part.
  await market.getByRole('button', { name: 'Confirm transfers' }).click();
  await expect(market.getByText(/pt cost/)).toHaveCount(0);
  await expect(ben.page.getByText('Transfers confirmed: 15 changes.')).toBeVisible({ timeout: 10_000 }); // 24 seconds when it was one request per player
  await ben.page.reload();
  await expect(ben.page.getByText(/NO SQUAD BUILT YET/i)).toHaveCount(0);
  await expect(owned(await openMarket(ben))).toHaveCount(15);
});

test('Ben swaps one player for another', async () => {
  const market = ben.page.getByTestId('market-panel');
  const mine = () => market.getByRole('button', { name: 'SELL', exact: true });
  const nameOf = button => button.locator('xpath=ancestor::*[@data-testid="market-row"]').getByTestId('market-row-name').innerText();

  // While matches are being played the market is shut. Then the rule itself is what gets checked.
  if (await market.getByText('Window closed').first().isVisible()) {
    matchesOn = true;
    await expect(owned(market)).toHaveCount(15);
    await expect(market.getByRole('button', { name: /^(BUY|SELL)$/ })).toHaveCount(0);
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

// My team, on whichever of the two screens this is.
const team = p => p.page.getByTestId('my-team-view');
const onPitch = p => team(p).locator('[data-testid^="mobile-pitch-token-"], [data-testid^="token-"]').filter({ visible: true });
const idsOf = async players => (await players.evaluateAll(all => all.map(one => one.dataset.testid))).sort();
const captainOf = p => onPitch(p).filter({ has: p.page.getByText('C', { exact: true }) });
const openTeam = async p => {
  await p.page.goto(leagueUrl);
  await p.page.getByRole('tab', { name: 'My team', exact: true }).click();
  await expect(onPitch(p)).toHaveCount(11);
};

test('Ben gives the armband to another player, and it is still his after a reload', async () => {
  await openTeam(ben);
  await expect(captainOf(ben)).toHaveCount(1);
  const [before] = await idsOf(captainOf(ben));
  let chosen = before;
  for (const id of (await idsOf(onPitch(ben))).filter(one => one !== before)) {
    await ben.page.getByTestId(id).click();
    await ben.page.getByRole('button', { name: 'Make captain' }).click();
    const refused = ben.page.getByText(/^Cannot make .* captain/).first();
    await expect(captainOf(ben).and(ben.page.getByTestId(id)).or(refused).first()).toBeVisible();
    if (!await refused.isVisible()) { chosen = id; break; }
    expect(matchesOn, 'only a player who has started is refused').toBe(true);
    await openTeam(ben); // his card is still open
  }
  if (!matchesOn) expect(chosen).not.toBe(before);
  await openTeam(ben);
  await expect(captainOf(ben)).toHaveCount(1);
  expect(await idsOf(captainOf(ben))).toEqual([chosen]);
});

test('Ben brings his other goalkeeper on, and the eleven is still that after a reload', async () => {
  // A goalkeeper for a goalkeeper: that fits every formation. On the bench he is the one marked GK.
  const eleven = await idsOf(onPitch(ben));
  await team(ben).getByRole('button', { name: /(^|\s|\d)GK/ }).filter({ visible: true }).last().click();
  await ben.page.getByRole('button', { name: 'Sub in', exact: true }).click();
  await team(ben).locator('[data-position="GK"]').filter({ visible: true }).first().click();
  const costs = ben.page.getByRole('button', { name: /^Confirm \(-/ });
  const refused = ben.page.getByText(/^Cannot sub in|already subbed out/).first();
  if (matchesOn) {
    // The one going off may have scored already, and the one coming on may have played.
    await expect.poll(async () => await costs.isVisible() || await refused.isVisible() || String(await idsOf(onPitch(ben))) !== String(eleven)).toBe(true);
    if (await costs.isVisible()) await costs.click();
    if (await refused.isVisible()) return;
  }
  await expect.poll(async () => (await idsOf(onPitch(ben))).filter(id => !eleven.includes(id)).length).toBe(1);
  const after = await idsOf(onPitch(ben));
  await openTeam(ben);
  expect(await idsOf(onPitch(ben))).toEqual(after);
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
