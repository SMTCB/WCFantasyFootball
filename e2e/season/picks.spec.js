// Picks close when they should, and stay private until then. Ben picks for a race and answers a league
// bet on his phone. Ana, the admin of both, cannot see his picks early; Ben cannot change them late,
// not even with the form already open.
import { test, expect } from '@playwright/test';
import { openAnaAndBen, requireSettings, signIn } from '../live/people.js';
import { answersFor, betCloses, makeBetLeague, makeMatchBet, makePaddock, matchBetResult, pointsIn, raceIsAboutToStart, racePicksFor, runFeed, stored } from './football.js';

test.describe.configure({ mode: 'serial' });

const BET = 'TEST_Will it rain';
let ana, ben, paddock, league;

test.beforeAll(async ({ browser }, info) => {
  requireSettings();
  [paddock, league] = await Promise.all([
    makePaddock('TEST_Paddock', 'TEST_Ana', 'TEST_Ben'),
    makeBetLeague('TEST_Bets', 'TEST_Ana', 'TEST_Ben', BET),
  ]);
  [ana, ben] = await openAnaAndBen(browser, info);
  await Promise.all([signIn(ana), signIn(ben)]);
});
test.afterEach(async ({}, info) => {
  if (info.status === info.expectedStatus) return;
  for (const p of [ana, ben]) if (p) await p.page.screenshot({ path: info.outputPath(`${p.name}.png`) });
});
test.afterAll(async () => {
  await ana?.context.close();
  await ben?.context.close();
});

const racePanel = () => ben.page.locator('#f1-race-panel');
const pick = async (step, driver) => {
  await racePanel().getByRole('tab', { name: step }).click();
  await racePanel().getByRole('radio', { name: driver }).click();
};

test('Ben saves his race picks, and Ana cannot read them yet', async () => {
  await ben.page.goto(`/f1/${paddock}`);
  await ben.page.locator('#f1-race-row-9').click();
  await pick(/^Race winner/, /Max Verstappen/);
  await pick(/^Second place/, /Lando Norris/);
  await pick(/^Third place/, /Charles Leclerc/);
  await racePanel().locator('button[type="submit"]').click();
  await expect(racePanel().getByText(/PICKS SAVED/i)).toBeVisible();
  expect(await racePicksFor('TEST_Ben')).toEqual(['Max Verstappen']);
  expect(await racePicksFor('TEST_Ana')).toEqual([]);
});

test('once picks close, Ben cannot change them, even with the form still open', async () => {
  await raceIsAboutToStart();
  await pick(/^Race winner/, /George Russell/);
  await racePanel().locator('button[type="submit"]').click();
  await expect(racePanel().getByText('Picks are locked. They closed 5 minutes before the race.')).toBeVisible();
  expect(await racePicksFor('TEST_Ben')).toEqual(['Max Verstappen']);
  expect(await racePicksFor('TEST_Ana')).toEqual(['Max Verstappen']);
});

test('while a league bet is open, the admin sees how many answered, but not what', async () => {
  await ben.page.goto(`/league/${league.id}?tab=bets`);
  await ben.page.getByRole('button', { name: 'No', exact: true }).click();
  await expect(ben.page.getByText('Your pick', { exact: true })).toBeVisible();

  await ana.page.goto(`/league/${league.id}?tab=commissioner`);
  await ana.page.getByRole('button', { name: new RegExp(`${BET}.*PENDING`) }).click();
  await expect(ana.page.getByText('1 of 2 have picked. You see who picked what when the bet closes.')).toBeVisible();
  await expect(ana.page.getByText(/WHO PICKED WHAT/)).toHaveCount(0);
  expect(await answersFor('TEST_Ben', league.bet)).toEqual(['no']);
  expect(await answersFor('TEST_Ana', league.bet)).toEqual([]);
});

test('when the bet has closed, the admin sees who picked what', async () => {
  await betCloses(league.bet);
  await ana.page.reload();
  await ana.page.getByRole('button', { name: new RegExp(`${BET}.*PENDING`) }).click();
  await expect(ana.page.getByText('WHO PICKED WHAT · 1/2')).toBeVisible();
  expect(await answersFor('TEST_Ana', league.bet)).toEqual(['no']);
});

test('a bet on a match settles by itself once the match has ended', async () => {
  const bet = await makeMatchBet(league.id, 'TEST_Ana', { TEST_Ana: 'home', TEST_Ben: 'draw' });
  const before = { ana: await pointsIn(league.id, 'TEST_Ana'), ben: await pointsIn(league.id, 'TEST_Ben') };
  const status = async () => (await stored('bet', 'bet_instances', 'id', bet)).status;

  await matchBetResult({ status: 'live', home_score: 1, away_score: 0 });
  await runFeed('resolve-bets');
  expect(await status()).toBe('closed'); // the Reds lead, but it is not over

  await matchBetResult({ status: 'finished', home_score: 1, away_score: 1 });
  await runFeed('resolve-bets');
  await runFeed('resolve-bets'); // a second run gives nothing twice
  expect(await status()).toBe('resolved');
  expect(await pointsIn(league.id, 'TEST_Ana')).toBe(before.ana);
  expect(await pointsIn(league.id, 'TEST_Ben')).toBe(before.ben + 5);
});

test('nothing crashed, and only the late race pick was refused', () => {
  expect(ana.problems).toEqual([]);
  expect(ben.problems.filter(p => !/f1_bets_race/.test(p))).toEqual([]);
  expect(ben.problems.filter(p => /f1_bets_race/.test(p))).toHaveLength(1);
});
