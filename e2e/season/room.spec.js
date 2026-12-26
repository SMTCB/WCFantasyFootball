// The Room: what two people do with each other's messages.
import { test, expect } from '@playwright/test';
import { openAnaAndBen, requireSettings, signIn } from '../live/people.js';
import { fillRoom, signedIn, stored } from './football.js';

test.describe.configure({ mode: 'serial' });

const HERS = 'TEST_Ana says hello';
let ana, ben, room;

test.beforeAll(async ({ browser }, info) => {
  requireSettings();
  [ana, ben] = await openAnaAndBen(browser, info);
  await Promise.all([signIn(ana), signIn(ben)]);
  // By name: the other tests put them in more than one Clubhouse.
  room = `/clubhouse/${(await stored('clubhouse', 'circles', 'name', 'TEST_Clubhouse')).id}`;
});
test.afterEach(async ({}, info) => {
  if (info.status === info.expectedStatus) return;
  for (const p of [ana, ben]) if (p) await p.page.screenshot({ path: info.outputPath(`${p.name}.png`) });
});
test.afterAll(async () => {
  await ana?.context.close();
  await ben?.context.close();
});

const openRoom = async p => {
  await p.page.goto(room);
  await p.page.getByRole('button', { name: /^The Room/ }).click();
  await expect(composer(p)).toBeVisible();
};
const composer = p => p.page.getByLabel('Message the Room').filter({ visible: true });
const send = async (p, text) => {
  await composer(p).fill(text);
  await p.page.getByRole('button', { name: 'SEND' }).filter({ visible: true }).click(); // once the Room is ready
};
// In a paragraph: the bubble over someone's picture repeats their last message.
const message = (p, text = HERS) => p.page.locator('p').filter({ hasText: text, visible: true });

test('a reaction is kept, and the other person sees it', async () => {
  await openRoom(ana);
  await send(ana, HERS);
  await expect(message(ana)).toBeVisible();

  await openRoom(ben);
  await expect(message(ben)).toBeVisible();
  await ben.page.getByRole('button', { name: 'Add a reaction' }).filter({ visible: true }).last().click();
  await ben.page.getByRole('button', { name: 'React 🔥' }).filter({ visible: true }).click();
  await expect(ben.page.getByRole('button', { name: '🔥 1, yours' }).filter({ visible: true })).toBeVisible();

  await openRoom(ana);
  await expect(ana.page.getByRole('button', { name: '🔥 1', exact: true }).filter({ visible: true })).toBeVisible();
});

test('only the writer can delete a message', async () => {
  await message(ben).click();
  await expect(ben.page.getByRole('button', { name: 'Delete message' })).toHaveCount(0);
  const { id } = await stored('message', 'clubhouse_messages', 'content', HERS);
  const { client } = await signedIn('TEST_Ben');
  await client.from('clubhouse_messages').delete().eq('id', id);
  expect((await stored('message', 'clubhouse_messages', 'id', id)).content).toBe(HERS);

  await message(ana).click();
  await ana.page.getByRole('button', { name: 'Delete message' }).click();
  await expect(message(ana)).toHaveCount(0);
  await openRoom(ben);
  await expect(message(ben)).toHaveCount(0);
});

test('what I send shows on my own screen, even when the live connection is down', async () => {
  await ana.page.routeWebSocket(/realtime/, () => {}); // opens, and nothing ever comes through
  await openRoom(ana);
  await send(ana, 'TEST_no signal');
  await expect(message(ana, 'TEST_no signal')).toHaveCount(1);
});

test('a message typed while the Room is still loading is not lost', async () => {
  let load;
  const loading = new Promise(done => { load = done; });
  await ben.page.route('**/rest/v1/clubhouse_channels*', async route => { await loading; await route.continue(); });
  await openRoom(ben);
  await composer(ben).fill('TEST_too early');
  await composer(ben).press('Enter');
  await expect(composer(ben)).toHaveValue('TEST_too early');
  load();
  await expect(ben.page.getByRole('button', { name: 'SEND' }).filter({ visible: true })).toBeEnabled();
  await composer(ben).press('Enter');
  await expect(message(ben, 'TEST_too early')).toBeVisible();
  await expect(composer(ben)).toHaveValue('');
});

test('in a busy Room the newest messages are there, in order', async () => {
  await fillRoom('TEST_Clubhouse', 'TEST_Ana', 120);
  await openRoom(ben);
  await expect(message(ben, 'TEST_message 120')).toBeVisible();
  const shown = await ben.page.locator('p').filter({ hasText: /^TEST_message / }).allTextContents();
  expect(shown.slice(-3)).toEqual(['TEST_message 118', 'TEST_message 119', 'TEST_message 120']);
});

test('nothing crashed and no database call was refused in the Room', () => {
  expect([...ana.problems, ...ben.problems]).toEqual([]);
});
