// A new Formula 1 season: a new group plays it, and the group of last year keeps its own table.
import { test, expect } from '@playwright/test';
import { openAnaAndBen, requireSettings, signIn } from '../live/people.js';
import { nextFormula1Season, racePicksFor } from './football.js';

test.describe.configure({ mode: 'serial' });

let ana, ben, seasons;
const shown = locator => locator.filter({ visible: true }).first();

test.beforeAll(async ({ browser }, info) => {
  requireSettings();
  seasons = await nextFormula1Season();
  [ana, ben] = await openAnaAndBen(browser, info);
  await signIn(ben);
});
test.afterEach(async ({}, info) => {
  if (info.status !== info.expectedStatus) await ben?.page.screenshot({ path: info.outputPath('ben.png') });
});
test.afterAll(async () => {
  await seasons?.takeAway();
  for (const p of [ana, ben]) await p?.context.close();
});

test('a new group plays the new season, and picks go there', async () => {
  const before = await racePicksFor('TEST_Ben');
  await ben.page.goto(`/f1/${seasons.now}`);
  await expect(shown(ben.page.getByText(/F1 2027 · 2 members/))).toBeVisible();
  await ben.page.locator('#f1-race-row-9').click();
  const race = ben.page.locator('#f1-race-panel');
  await expect(race).toContainText('TEST Next Year Grand Prix');
  for (const [step, driver] of [[/^Race winner/, /George Russell/], [/^Second place/, /Lando Norris/], [/^Third place/, /Rafael Câmara/]]) {
    await race.getByRole('tab', { name: step }).click();
    await race.getByRole('radio', { name: driver }).click();
  }
  await race.locator('button[type="submit"]').click();
  await expect(race.getByText(/PICKS SAVED/i)).toBeVisible();
  expect(await racePicksFor('TEST_Ben', 2027)).toEqual(['George Russell']);
  expect(await racePicksFor('TEST_Ben')).toEqual(before);
});

test('2027 has its calendar, and each season its own drivers', async () => {
  await ben.page.goto(`/f1/${seasons.now}`);
  await expect(ben.page.locator('[id^="f1-race-row-"]')).toHaveCount(24);
  await expect(ben.page.locator('#f1-race-row-1')).toHaveAccessibleName(/Bahrain GP/);
  await expect(ben.page.locator('#f1-race-row-24')).toHaveAccessibleName(/Abu Dhabi GP/);
  for (const [group, there, gone] of [[seasons.last, 'Esteban Ocon', 'Rafael Câmara'], [seasons.now, 'Rafael Câmara', 'Esteban Ocon']]) {
    await ben.page.goto(`/f1/${group}/season`);
    const champion = ben.page.locator('select').first();
    await expect(champion.locator('option', { hasText: there })).toHaveCount(1);
    await expect(champion.locator('option', { hasText: gone })).toHaveCount(0);
  }
});

test('each group shows the table of its own season', async () => {
  for (const [group, points, race] of [[seasons.last, 25, /TEST Grand Prix/], [seasons.now, 7, /TEST Next Year Grand Prix/]]) {
    await ben.page.goto(`/f1/${group}/standings`);
    await expect(shown(ben.page.getByText(String(points), { exact: true }))).toBeVisible();
    await ben.page.goto(`/f1/${group}`);
    await expect(ben.page.locator('#f1-race-row-9')).toHaveAccessibleName(race);
  }
});
