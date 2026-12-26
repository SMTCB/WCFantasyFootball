// A Formula 1 race from the picks to the table. Ana is the app admin: she enters the result, scores
// it, and corrects it afterwards. Every total was worked out by hand.
import { test, expect } from '@playwright/test';
import { openAnaAndBen, requireSettings, signIn } from '../live/people.js';
import { raceWeekend, signedIn } from './football.js';

test.describe.configure({ mode: 'serial' });

let ana, ben, race;
const shown = locator => locator.filter({ visible: true }).first();

test.beforeAll(async ({ browser }, info) => {
  requireSettings();
  race = await raceWeekend('TEST_Paddock_race');
  [ana, ben] = await openAnaAndBen(browser, info);
  await Promise.all([signIn(ana), signIn(ben)]);
});
test.afterEach(async ({}, info) => {
  if (info.status === info.expectedStatus) return;
  for (const p of [ana, ben]) if (p) await p.page.screenshot({ path: info.outputPath(`${p.name}.png`) });
});
test.afterAll(async () => {
  await race?.takeAway();
  for (const p of [ana, ben]) await p?.context.close();
});

const table = async (p, ...rows) => {
  await p.page.goto(`/f1/${race.paddock}/standings`);
  await p.page.getByRole('tab', { name: 'Race' }).click();
  for (const points of rows) await expect(shown(p.page.getByText(String(points), { exact: true }))).toBeVisible();
};
const field = label => ana.page.getByLabel(label, { exact: true });
const scoreIt = async button => {
  await ana.page.getByRole('button', { name: 'Save result' }).click();
  await expect(ana.page.getByText('Race result saved.')).toBeVisible();
  await ana.page.getByRole('button', { name: button }).click();
  await expect(ana.page.getByText(/^Scored: 2 bets/)).toBeVisible({ timeout: 20_000 });
};

test('Ana and Ben each save their picks', async () => {
  const picks = [
    [ben, { 'Race winner': 'Max Verstappen', 'Second place': 'Lando Norris', 'Third place': 'Charles Leclerc', 'Does not finish': 'Lance Stroll', 'Top team': 'McLaren', Special: '2' }],
    [ana, { 'Race winner': 'Lando Norris', 'Second place': 'Max Verstappen', 'Third place': 'Charles Leclerc' }],
  ];
  await Promise.all(picks.map(async ([{ page }, chosen]) => {
    await page.goto(`/f1/${race.paddock}`);
    await page.locator('#f1-race-row-10').click();
    const panel = page.locator('#f1-race-panel');
    for (const [step, name] of Object.entries(chosen)) {
      await panel.getByRole('tab', { name: new RegExp(`^${step}`) }).click();
      await panel.getByRole('radio', { name: new RegExp(`^${name}`) }).click();
    }
    await panel.locator('button[type="submit"]').click();
    await expect(panel.getByText(/PICKS SAVED/i)).toBeVisible();
  }));
});

test('Ana enters the result, with everyone who did not finish, and scores it', async () => {
  await race.isOver();
  await ana.page.goto(`/f1/${race.paddock}/admin`);
  await field('Select race').selectOption(race.id);
  await field('P1 Winner').selectOption('Max Verstappen');
  await field('P2 Second').selectOption('Lando Norris');
  await field('P3 Third').selectOption('George Russell');
  for (const name of ['Lance Stroll', 'Valtteri Bottas', 'Alex Albon']) await field('Did not finish').selectOption(name);
  await ana.page.getByRole('button', { name: 'Remove Alex Albon' }).click();
  await field('Team — most points').selectOption('McLaren');
  await field('Special: Number of DNFs').selectOption('2');
  await scoreIt('Score race →');
  expect(await race.result()).toMatchObject({ result_dnf_drivers: ['Lance Stroll', 'Valtteri Bottas'], result_team_most_points: 'McLaren' });
  // Ben: winner 10, second 8, did not finish 5, team 5, special 5. Ana: two on the podium but swapped, 3 each.
  await table(ben, 33, 6);
});

test('a correction is scored again, and nothing entered before is lost', async () => {
  await expect(field('Team — most points')).toHaveValue('McLaren');
  await expect(field('Special: Number of DNFs')).toHaveValue('2');
  await expect(ana.page.getByRole('button', { name: 'Remove Lance Stroll' })).toBeVisible();
  await field('P3 Third').selectOption('Charles Leclerc');
  await scoreIt('Score again');
  expect(await race.result()).toMatchObject({ result_dnf_drivers: ['Lance Stroll', 'Valtteri Bottas'], result_team_most_points: 'McLaren' });
  // Ben: 6 more for third, and 3 more because every pick is right. Ana: 6 more.
  await table(ben, 42, 12);
});

test('Ben has one trophy for the race, also after the correction', async () => {
  expect(await race.winners()).toEqual([(await signedIn('TEST_Ben')).id]);
});

test('nothing crashed and no database call was refused', () => {
  expect([...ana.problems, ...ben.problems]).toEqual([]);
});
