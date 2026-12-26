// What people see when a season is over: the points for their season bets, and the champion's trophy.
import { test, expect } from '@playwright/test';
import { openAnaAndBen, requireSettings, signIn } from '../live/people.js';
import { endSeasons, runFeed } from './football.js';

test.describe.configure({ mode: 'serial' });

let ana, ben, paddock, clubhouse;
const shown = locator => locator.filter({ visible: true }).first();

test.beforeAll(async ({ browser }, info) => {
  requireSettings();
  ({ paddock, clubhouse } = await endSeasons({
    football: { TEST_Ana: 50, TEST_Ben: 40 },
    formula1: {
      bets: {
        TEST_Ana: { constructor_champion: 'Ferrari', most_poles: 'Lando Norris' },
        TEST_Ben: { constructor_champion: 'Mercedes', most_dnfs_driver: 'Valtteri Bottas', most_poles: 'Lando Norris' },
      },
      results: { constructor_champion: 'Mercedes', most_dnfs_driver: 'Lance Stroll,Valtteri Bottas', most_poles: 'George Russell' },
    },
    // Ana played every tournament; Ben only won one big one. Ana's fifth Masters does not count.
    tennis: [
      { type: 'grand_slam', TEST_Ben: 49 },
      ...[10, 10, 10, 10, 10].map(points => ({ type: 'masters_1000', TEST_Ana: points })),
    ],
  }));
  [ana, ben] = await openAnaAndBen(browser, info);
  await signIn(ana);
  await signIn(ben);
});
test.afterEach(async ({}, info) => {
  if (info.status !== info.expectedStatus) {
    for (const p of [ana, ben]) await p?.page.screenshot({ path: info.outputPath(`${p.name}.png`) });
  }
});
test.afterAll(async () => { for (const p of [ana, ben]) await p?.context.close(); });

test('a Formula 1 season bet pays 200 for a champion and 100 for a tied answer', async () => {
  await ben.page.goto(`/f1/${paddock}/season`);
  await expect(shown(ben.page.getByText('2 of 3 settled bets right'))).toBeVisible();
  await expect(shown(ben.page.getByText('300 PTS'))).toBeVisible();
  await expect(shown(ben.page.getByText('+200 right'))).toBeVisible();
  await expect(shown(ben.page.getByText('+100 right'))).toBeVisible();
  await ana.page.goto(`/f1/${paddock}/season`);
  await expect(shown(ana.page.getByText('0 of 3 settled bets right'))).toBeVisible();
  await expect(shown(ana.page.getByText('Answer: Lance Stroll or Valtteri Bottas'))).toBeVisible();
});

test('the Formula 1 table and report give the same points', async () => {
  await ben.page.goto(`/f1/${paddock}/standings`);
  await shown(ben.page.getByRole('tab', { name: 'Season' }).or(ben.page.getByRole('button', { name: 'Season', exact: true }))).click();
  await expect(shown(ben.page.getByText('300', { exact: true }))).toBeVisible();
  await ben.page.goto(`/f1/${paddock}/report`);
  await shown(ben.page.getByText('Season bets', { exact: true })).click();
  await expect(shown(ben.page.getByText('+200', { exact: true }))).toBeVisible();
  await expect(shown(ben.page.getByText('+100', { exact: true }))).toBeVisible();
});

test('each season champion gets one trophy, also when the job runs twice', async () => {
  await runFeed('award-season-trophies', {});
  await runFeed('award-season-trophies', {});
  for (const [p, won, lost] of [[ana, ['TEST_Finished'], ['TEST_Paddock_over', 'TEST_Box_over']], [ben, ['TEST_Paddock_over', 'TEST_Box_over'], ['TEST_Finished']]]) {
    // The cabinet shows the Clubhouse that is open, and other tests leave another one open.
    await p.page.evaluate(id => localStorage.setItem('activeCircleId', id), clubhouse);
    await p.page.goto('/trophy');
    await expect(shown(p.page.getByText('Season Champion'))).toBeVisible();
    for (const name of won) await expect(p.page.getByText(new RegExp(`^${name} ·`)).filter({ visible: true })).toHaveCount(1);
    for (const name of lost) await expect(p.page.getByText(new RegExp(`^${name} ·`)).filter({ visible: true })).toHaveCount(0);
  }
});
