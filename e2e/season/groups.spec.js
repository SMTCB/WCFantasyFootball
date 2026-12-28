// The tennis and Formula 1 groups of a Clubhouse, and the step to a new season.
import { test, expect } from '@playwright/test';
import { openAnaAndBen, requireSettings, signIn } from '../live/people.js';
import { groupsInTwoClubhouses } from './football.js';

test.describe.configure({ mode: 'serial' });

let ana, ben, made;
test.beforeAll(async ({ browser }, info) => {
  requireSettings();
  made = await groupsInTwoClubhouses();
  [ana, ben] = await openAnaAndBen(browser, info);
  await signIn(ben);
});
test.afterEach(async ({}, info) => {
  if (info.status !== info.expectedStatus) await ben?.page.screenshot({ path: info.outputPath('ben.png') });
});
test.afterAll(async () => {
  for (const p of [ana, ben]) await p?.context.close();
  await made?.takeAway();
});

// Into the group the way people go: from its Clubhouse.
async function enter(name) {
  await ben.page.goto(`/clubhouse/${made.club}`);
  await ben.page.getByText(name, { exact: true }).filter({ visible: true }).first().click();
  await expect(ben.page.getByRole('button', { name: 'Switch league' })).toContainText(name);
}

const TENNIS = { sport: 'tennis', name: 'TEST_Tennis_here', elsewhere: 'TEST_Tennis_elsewhere', lobby: '/tennis/box' };
const F1 = { sport: 'f1', name: 'TEST_F1_here', elsewhere: 'TEST_F1_elsewhere', lobby: '/f1' };

async function showsItsOwn({ name, elsewhere, lobby }) {
  await enter(name);
  await ben.page.getByRole('button', { name: 'Switch league' }).click();
  const menu = ben.page.getByRole('menu');
  await expect(menu.getByText(name)).toBeVisible();
  await expect(menu.getByText(elsewhere)).toHaveCount(0);
  await ben.page.goto(lobby);
  await expect(ben.page.getByText(name).filter({ visible: true }).first()).toBeVisible();
  await expect(ben.page.getByText(elsewhere)).toHaveCount(0);
}

async function leadsToTheNextSeason({ sport, name }) {
  const year = made[sport];
  const renewed = `${name} ${year}`;
  await enter(name);
  await ben.page.getByRole('button', { name: `Start the ${year} season` }).click();
  await expect(ben.page.getByRole('textbox', { name: /League name|Create a league/ })).toHaveValue(renewed);
  await expect(ben.page.locator('select').filter({ visible: true }).first()).toHaveValue(made.club);
  await ben.page.getByRole('button', { name: 'Create league' }).click();
  await expect(ben.page.getByRole('button', { name: 'Switch league' })).toContainText(renewed);
  await expect(ben.page.getByText(new RegExp(`${year} · 1 member`))).toBeVisible();
  // The old group stays, and now points to the new one.
  await enter(name);
  await ben.page.getByRole('button', { name: `Open ${renewed}` }).click();
  await expect(ben.page.getByRole('button', { name: 'Switch league' })).toContainText(renewed);
}

test('tennis: a Clubhouse shows its own groups only', () => showsItsOwn(TENNIS));
test('tennis: a finished season leads to the next one', () => leadsToTheNextSeason(TENNIS));
test('Formula 1: a Clubhouse shows its own groups only', () => showsItsOwn(F1));
test('Formula 1: a finished season leads to the next one', () => leadsToTheNextSeason(F1));

test('a tennis group made with the plus button opens by itself', async () => {
  await enter('TEST_Tennis_here');
  // An iPhone keeps its own size: Safari's engine does not react to taps below the first height.
  if (ben.page.viewportSize().width > 390) await ben.page.setViewportSize({ width: 390, height: 844 });
  await ben.page.getByRole('button', { name: '+', exact: true }).click();
  const form = ben.page.getByRole('dialog');
  await form.getByRole('button', { name: 'Tennis', exact: true }).click();
  await form.getByRole('textbox').first().fill('TEST_Tennis_plus');
  await form.getByRole('button', { name: /create competition/i }).click();
  await expect(ben.page.getByRole('button', { name: 'Switch league' })).toContainText('TEST_Tennis_plus');
});
