// A tennis tournament from the draw to the table. Ana is the app admin: she puts in the players,
// opens and locks the squads, enters who went out when, and scores it. Totals were worked out by hand.
import { test, expect } from '@playwright/test';
import { openAnaAndBen, requireSettings, signIn } from '../live/people.js';
import { signedIn, tennisTournament } from './football.js';

test.describe.configure({ mode: 'serial' });

const OPEN = 'TEST Tennis Open';
const PLAYERS = [['One', 1, 'ab'], ['Two', 2, 'abc'], ['Three', 3, 'abc'], ['Four', 4, 'abc']].flatMap(([tier, number, letters]) =>
  [...letters].map((letter, i) => ({ player_name: `${letter.toUpperCase()} ${tier}`, seed: number < 4 ? number * 8 + i : null, tier: number, nationality: 'POR' })));

let ana, ben, open;
const shown = locator => locator.filter({ visible: true }).first();

test.beforeAll(async ({ browser }, info) => {
  requireSettings();
  open = await tennisTournament('TEST_Box_open', OPEN);
  [ana, ben] = await openAnaAndBen(browser, info);
  await Promise.all([signIn(ana), signIn(ben)]);
});
test.afterEach(async ({}, info) => {
  if (info.status === info.expectedStatus) return;
  for (const p of [ana, ben]) if (p) await p.page.screenshot({ path: info.outputPath(`${p.name}.png`) });
});
test.afterAll(async () => {
  await open?.takeAway();
  for (const p of [ana, ben]) await p?.context.close();
});

const button = name => ana.page.getByRole('button', { name, exact: true });
const adminPage = async () => {
  await ana.page.goto('/tennis/admin');
  await ana.page.getByLabel('Select tournament').selectOption(open.id);
};
const wentOut = async (round, won, ...names) => {
  await ana.page.getByLabel('Round reached').selectOption(round);
  await ana.page.getByLabel('Rounds won').fill(String(won));
  const load = button('Load active players');
  if (await load.isVisible()) await load.click();
  for (const name of names) await ana.page.getByRole('checkbox', { name: new RegExp(`^${name}`) }).check();
  await button(`Save ${names.length} player(s) as ${round}`).click();
  // Whoever is entered leaves the list, so nobody is entered twice by accident.
  for (const name of names) await expect(ana.page.getByRole('checkbox', { name: new RegExp(`^${name}`) })).toHaveCount(0);
};
const squadPage = p => p.page.goto(`/tennis/tournament/${open.id}`);

test('Ana puts in the players and opens the squads', async () => {
  await adminPage();
  await ana.page.getByLabel('Players').fill(JSON.stringify(PLAYERS));
  await button('Seed Players').click();
  await expect(ana.page.getByText('✓ admin_seed_tournament_players succeeded')).toBeVisible();
  // It is not in the results feed, so Ana does by hand what the timed job does otherwise.
  await button('Check the feed now').click();
  await expect(ana.page.getByText('✓ This tournament has no number in the results feed')).toBeVisible();
  const locks = new Date(Date.now() + 5 * 24 * 3600_000);
  locks.setSeconds(0, 0);
  await ana.page.getByLabel('Squads lock').fill(new Date(locks - locks.getTimezoneOffset() * 60_000).toISOString().slice(0, 16));
  await ana.page.getByLabel('Number in the results feed').fill('990078');
  await button('Open Roster').click();
  await expect(button('Start Tournament (lock rosters)')).toBeVisible();
  const saved = await open.stored();
  expect([new Date(saved.roster_lock_at).getTime(), saved.external_id]).toEqual([locks.getTime(), 990078]);
});

test('Ana and Ben each pick seven players and an Ace Card', async () => {
  const squads = [
    [ben, ['A One', 'A Two', 'B Two', 'A Three', 'B Three', 'A Four', 'B Four'], /Underdog/],
    [ana, ['B One', 'A Two', 'C Two', 'A Three', 'C Three', 'A Four', 'C Four'], /Safety Net/],
  ];
  await Promise.all(squads.map(async ([p, names, card]) => {
    await squadPage(p);
    for (const name of names) await p.page.getByRole('checkbox', { name: new RegExp(name) }).click();
    await p.page.getByRole('radio', { name: card }).click();
    await p.page.getByRole('button', { name: 'Lock squad' }).click();
    await expect(p.page.getByText('Squad saved. You can change it until it locks.')).toBeVisible();
  }));
});

test('once play starts nobody can change a squad', async () => {
  await adminPage();
  await button('Start Tournament (lock rosters)').click();
  await expect(button('Open QF Window')).toBeVisible();
  await squadPage(ben);
  await expect(ben.page.getByText('In play', { exact: true })).toBeVisible();
  await expect(ben.page.getByRole('checkbox')).toHaveCount(0);
});

test('Ana enters who went out, and only players still in can be captain', async () => {
  await wentOut('r64', 1, 'B One', 'B Two', 'C Three', 'C Four');
  await wentOut('r16', 3, 'C Two', 'B Three', 'B Four');
  await button('Open QF Window').click();
  await expect(button('Open QF Window')).toHaveCount(0);
  for (const [p, name, stillIn] of [[ben, 'A Three', 4], [ana, 'A Two', 3]]) {
    await squadPage(p);
    const captains = p.page.getByRole('radiogroup', { name: 'Captain' }).getByRole('radio');
    await expect(captains).toHaveCount(stillIn);
    await captains.filter({ hasText: name }).click();
    await expect(captains.filter({ hasText: name })).toBeChecked();
  }
});

test('the tournament is scored, and the points of both are right', async () => {
  await adminPage();
  await wentOut('qf', 4, 'A One');
  await wentOut('sf', 5, 'A Two');
  await wentOut('runner_up', 6, 'A Four');
  await wentOut('champion', 7, 'A Three');
  await button('Mark Complete').click();
  await button('Trigger Scoring').click();
  await expect(ana.page.getByText(`✓ Scoring triggered for ${OPEN}`)).toBeVisible({ timeout: 20_000 });
  // Ben: 8 + 15 + 3 + 28 + 12 + 36 + 18 = 120, captain 28, Underdog 15 (a Tier 3 player won it).
  // Ana: 2 + 15 + 9 + 28 + 4 + 36 + 6 = 100, captain 15, Safety Net 8 (her Tier 1 player went out early).
  for (const [p, total, ...parts] of [[ben, 163, '120', '+15', '+28'], [ana, 123, '100', '+8', '+15']]) {
    await squadPage(p);
    await expect(p.page.getByRole('region', { name: `Final, ${total} points` })).toBeVisible();
    for (const part of parts) await expect(shown(p.page.getByText(part, { exact: true }))).toBeVisible();
  }
});

test('the table of their group has both totals, and Ben has the trophy', async () => {
  await ben.page.goto('/tennis/leaderboard');
  for (const total of ['163', '123']) await expect(shown(ben.page.getByText(total, { exact: true }))).toBeVisible();
  expect(await open.winners()).toEqual([(await signedIn('TEST_Ben')).id]);
});

test('nothing crashed and no database call was refused', () => {
  expect([...ana.problems, ...ben.problems]).toEqual([]);
});
