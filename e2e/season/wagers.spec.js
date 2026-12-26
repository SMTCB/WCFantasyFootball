// Bets between friends, on the Bets screen: a question for the whole Clubhouse, and what happens when
// somebody does not agree with the result. Ana owns the Clubhouse, so she decides. Her clock is nine
// hours ahead of Ben's: times in the forms must still mean what they say.
// This file runs last: it spends coins and bets of the day that other tests count.
import { test, expect, devices } from '@playwright/test';
import { coins, openBrowserFor, requireSettings, signIn } from '../live/people.js';
import { aNewBettingDay, disputeTimeIsUp, signedIn, stored } from './football.js';

test.describe.configure({ mode: 'serial' });

let ana, ben;
const screen = (device, info) => {
  const { defaultBrowserType: _, ...settings } = devices[device];
  return { ...settings, baseURL: info.project.use.baseURL };
};
test.beforeAll(async ({ browser }, info) => {
  requireSettings();
  await aNewBettingDay();
  ana = await openBrowserFor(browser, 'TEST_Ana', { ...screen('Desktop Chrome', info), timezoneId: 'Asia/Tokyo' });
  ben = await openBrowserFor(browser, 'TEST_Ben', { ...screen('Pixel 7', info), timezoneId: 'Europe/London' });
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

const openBets = async p => {
  await p.page.goto('/bets');
  await expect(p.page.getByRole('heading', { name: /waiting on you/ })).toBeVisible();
  await expect(p.page.getByText(/^Bets · [1-9]/)).toBeVisible();
  // Other tests may have put them in more Clubhouses. Then the form has a list to choose from.
  const clubhouse = p.page.getByRole('combobox', { name: 'Clubhouse' });
  if (await clubhouse.count()) await clubhouse.selectOption({ label: 'TEST_Clubhouse' });
  await expect(p.page.getByLabel('Who you are betting')).toContainText('TEST_Cleo');
};
// The smallest box that holds both the question and a button that does something with it.
const card = (p, question) => p.page.getByText(question).filter({ visible: true }).first()
  .locator('xpath=ancestor::*[.//button[not(starts-with(@aria-label, "Open the conversation"))]][1]');
const act = (p, question, name) => card(p, question).getByRole('button', { name, exact: true }).click();
const sheet = p => p.page.getByRole('dialog');
const says = (p, text) => expect(p.page.getByRole('status').filter({ hasText: text })).toBeVisible();
const both = async work => { for (const p of [ana, ben]) await work(p); };

const WHO = 'TEST_Which colour wins';
let before;

test('Ana asks the whole Clubhouse a question with answers to pick from', async () => {
  await both(openBets);
  await expect.poll(() => coins(ana)).toBeGreaterThan(100);
  await expect.poll(() => coins(ben)).toBeGreaterThan(100);
  before = { ana: await coins(ana), ben: await coins(ben) };

  await ana.page.getByRole('button', { name: 'Ask the whole clubhouse' }).click();
  await sheet(ana).getByPlaceholder('Benfica beat Porto').fill(WHO);
  await sheet(ana).getByRole('button', { name: /^More options/ }).click();
  await sheet(ana).getByRole('button', { name: /Multi Choice/ }).click();
  await sheet(ana).getByPlaceholder('Option 1').fill('Red');
  await sheet(ana).getByPlaceholder('Option 2').fill('Blue');
  await sheet(ana).getByRole('button', { name: '50', exact: true }).click();
  await sheet(ana).getByRole('button', { name: 'Create bet' }).click();
  await expect(sheet(ana)).toHaveCount(0);
  await expect.poll(() => coins(ana)).toBe(before.ana - 50);

  // Unless you change it, a bet runs for a day, whatever your clock says.
  const bet = await stored('bet', 'p2p_bets', 'question', WHO);
  const hours = (new Date(bet.ends_at) - Date.now()) / 3600e3;
  expect(hours).toBeGreaterThan(23.9);
  expect(hours).toBeLessThan(24.1);
});

test('Ben joins, and each of them picks an answer', async () => {
  await openBets(ben);
  await act(ben, WHO, 'Join');
  await expect.poll(() => coins(ben)).toBe(before.ben - 50);
  for (const [p, answer] of [[ben, 'Red'], [ana, 'Blue']]) {
    await openBets(p);
    await act(p, WHO, 'Answer');
    await sheet(p).getByText(answer, { exact: true }).click();
    await sheet(p).getByRole('button', { name: 'Submit Answer' }).click();
    await says(p, 'Answer in.');
  }
  await act(ana, WHO, 'Answer'); // to change it: her pick is still there
  await expect(sheet(ana).getByRole('button', { name: 'Blue', pressed: true })).toBeVisible();
  await ana.page.keyboard.press('Escape');
});

test('Ana closes the bet and says Blue won; Ben objects; as the owner she looks again and Red is paid', async () => {
  await openBets(ana);
  await act(ana, WHO, 'Close');
  await says(ana, 'Betting closed');
  await act(ana, WHO, 'Declare result');
  await sheet(ana).getByText('Blue', { exact: true }).click();
  await sheet(ana).getByRole('button', { name: 'Declare Outcome' }).click();
  await says(ana, 'everyone has 24 hours to object');
  expect(await coins(ana)).toBe(before.ana - 50); // nothing is paid yet

  await openBets(ben);
  await act(ben, WHO, 'Dispute');
  await sheet(ben).getByRole('button', { name: 'Dispute' }).click();
  await says(ben, 'the Clubhouse owner will decide');

  await openBets(ana);
  await act(ana, WHO, 'Decide');
  await sheet(ana).getByText('Red', { exact: true }).click();
  await sheet(ana).getByRole('button', { name: 'Arbitrate & Pay Out' }).click();
  await says(ana, 'Decided — coins settled.');
  await openBets(ben);
  await expect.poll(() => coins(ben)).toBeGreaterThan(before.ben + 40); // the pot, less the small cut
  await openBets(ana);
  expect(await coins(ana)).toBe(before.ana - 50);
});

test('for a typed answer, Ben sees who said what before he names the winner', async () => {
  const GOALS = 'TEST_How many goals';
  before = { ana: await coins(ana), ben: await coins(ben) };
  await ben.page.getByRole('button', { name: 'Ask the whole clubhouse' }).click();
  await sheet(ben).getByPlaceholder('Benfica beat Porto').fill(GOALS);
  await sheet(ben).getByRole('button', { name: /^More options/ }).click();
  await sheet(ben).getByRole('button', { name: '50', exact: true }).click();
  await sheet(ben).getByRole('button', { name: 'Create bet' }).click();
  await expect(sheet(ben)).toHaveCount(0);
  await openBets(ana);
  await act(ana, GOALS, 'Join');
  await expect.poll(() => coins(ana)).toBe(before.ana - 50);
  for (const [p, answer] of [[ana, 'Three'], [ben, 'Seven']]) {
    await openBets(p);
    await act(p, GOALS, 'Answer');
    await sheet(p).getByPlaceholder('Your answer…').fill(answer);
    await sheet(p).getByRole('button', { name: 'Submit Answer' }).click();
    await says(p, 'Answer in.');
  }
  await act(ben, GOALS, 'Close');
  await says(ben, 'Betting closed');
  await act(ben, GOALS, 'Declare result');
  await expect(sheet(ben).getByRole('button', { name: /TEST_Ben.*Seven/ })).toBeVisible();
  await sheet(ben).getByRole('button', { name: /TEST_Ana.*Three/ }).click();
  await sheet(ben).getByRole('button', { name: 'Declare Outcome' }).click();
  await says(ben, 'everyone has 24 hours to object');
  const { declared_at } = await stored('bet', 'p2p_bets', 'question', GOALS);
  expect(declared_at).not.toBeNull();
});

test('Ben objects in a duel with Ana: the owner cannot decide her own bet, and in the end both get their coins back', async () => {
  const DUEL = 'TEST_It will snow';
  before = { ana: await coins(ana), ben: await coins(ben) };
  await ana.page.getByLabel('Who you are betting').selectOption({ label: 'TEST_Ben' });
  await ana.page.getByLabel('Stake in coins').fill('20');
  await ana.page.getByLabel('What the bet is').fill(DUEL);
  await ana.page.getByRole('button', { name: 'Put it to TEST_Ben' }).click();
  await says(ana, 'Bet sent.');
  await openBets(ben);
  await act(ben, DUEL, 'Take it');
  await says(ben, 'Bet taken');

  await openBets(ana);
  await act(ana, DUEL, 'Declare result');
  await sheet(ana).getByRole('button', { name: 'You won' }).click();
  await sheet(ana).getByRole('button', { name: 'Declare Result', exact: true }).click();
  await says(ana, 'waiting for them to confirm');
  await openBets(ben);
  await act(ben, DUEL, 'Dispute');
  await says(ben, 'Disputed');

  await openBets(ana);
  await expect(ana.page.getByRole('region', { name: 'Waiting for a result' }).getByText('Disputed')).toBeVisible();
  await expect(ana.page.getByRole('button', { name: 'Decide' })).toHaveCount(0);
  await disputeTimeIsUp(DUEL);
  await both(openBets);
  await expect.poll(() => coins(ana)).toBe(before.ana);
  await expect.poll(() => coins(ben)).toBe(before.ben);
});

test('Ben and Cleo disagree, and the owner decides who is paid', async () => {
  const DUEL = 'TEST_Cleo is early';
  const [cleo, { id: opponent }, { id: clubhouse }] = await Promise.all([signedIn('TEST_Cleo'), signedIn('TEST_Ben'), stored('clubhouse', 'circles', 'name', 'TEST_Clubhouse')]);
  const call = async (fn, args) => {
    const { data, error } = await cleo.client.rpc(fn, args);
    expect(error ?? data?.error ?? null).toBeNull();
  };
  await call('create_p2p_challenge', { p_circle_id: clubhouse, p_opponent_id: opponent, p_stake_coins: 20, p_bet_type: 'freeform', p_question: DUEL });
  await openBets(ben);
  await act(ben, DUEL, 'Take it');
  await says(ben, 'Bet taken');
  await call('declare_freeform_result', { p_challenge_id: (await stored('duel', 'p2p_challenges', 'question', DUEL)).id, p_winner_id: cleo.id });
  await openBets(ben);
  await expect(card(ben, DUEL).getByText('TEST_Cleo says TEST_Cleo won')).toBeVisible();
  await act(ben, DUEL, 'Dispute');
  await says(ben, 'Disputed');

  await openBets(ana);
  await act(ana, DUEL, 'Decide');
  await sheet(ana).getByRole('button', { name: 'Award TEST_Ben' }).click();
  await says(ana, 'Decided — coins settled.');
  await openBets(ben);
  await expect.poll(() => coins(ben)).toBe(before.ben + 18); // 40 in the pot, 2 are the cut, 20 were his own
});

test('nothing crashed and no database call was refused', () => {
  expect([...ana.problems, ...ben.problems]).toEqual([]);
});
