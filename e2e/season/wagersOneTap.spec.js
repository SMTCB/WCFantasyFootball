// A bet in one tap, in a Clubhouse that has it: one sentence puts it on the table, an answer is how a friend joins.
// Ana and Ben play it from start to payout, in the Room, with Cleo who objects, and with somebody new who comes in through the link.
import { test, expect, devices } from '@playwright/test';
import { coins, openBrowserFor, requireSettings, signIn } from '../live/people.js';
import { aNewBettingDay, coinsOf, signedIn, stored } from './football.js';

test.describe.configure({ mode: 'serial' });

const CLUB = 'TEST_One tap';
const LATE = 'TEST_Is Cleo late?';
let ana, ben, club, before;
const screen = (device, info) => {
  const { defaultBrowserType: _, ...settings } = devices[device];
  return { ...settings, baseURL: info.project.use.baseURL };
};
test.beforeAll(async ({ browser }, info) => {
  requireSettings();
  await aNewBettingDay();
  const [owner, ...members] = await Promise.all(['TEST_Ana', 'TEST_Ben', 'TEST_Cleo'].map(signedIn));
  const { data } = await owner.client.rpc('create_circle', { p_name: CLUB });
  for (const m of members) await m.client.rpc('join_circle_by_code', { p_code: data.invite_code });
  club = data.circle_id;
  ana = await openBrowserFor(browser, 'TEST_Ana', screen('Desktop Chrome', info));
  ben = await openBrowserFor(browser, 'TEST_Ben', screen('Pixel 7', info));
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
  const form = p.page.getByRole('region', { name: 'New bet' });
  const clubhouse = form.getByRole('combobox', { name: 'Clubhouse' });
  if (await form.waitFor().then(() => clubhouse.count())) await clubhouse.selectOption({ label: CLUB });
  await expect(form.getByRole('button', { name: 'Put it on the table' })).toBeVisible();
};
const card = (p, question) => p.page.getByRole('group', { name: question, exact: true });
const act = (p, question, name) => card(p, question).getByRole('button', { name, exact: true }).click();
const sheet = p => p.page.getByRole('dialog');
const says = (p, text) => expect(p.page.getByRole('status').filter({ hasText: text }).first()).toBeVisible();
const write = (where, question) => where.getByLabel('What the bet is').fill(question);

test('Ana writes one sentence and puts it on the table, without a coin of her own until she answers', async () => {
  await openBets(ana);
  await expect.poll(() => coins(ana)).toBeGreaterThan(50);
  before = { ana: await coins(ana), ben: (await coinsOf('TEST_Ben')).balance };
  const form = ana.page.getByRole('region', { name: 'New bet' });
  await write(form, 'TEST_Is Cloe late?');
  await form.getByRole('button', { name: 'Put it on the table' }).click();
  await says(ana, 'On the table.');
  expect(await coins(ana)).toBe(before.ana);

  // A typing mistake: nobody is in yet, so she can still change it, and answers with it.
  await act(ana, 'TEST_Is Cloe late?', 'Change bet');
  await write(sheet(ana), LATE);
  await sheet(ana).getByRole('button', { name: 'Yes', exact: true }).click();
  await sheet(ana).getByRole('button', { name: 'Save' }).click();
  await says(ana, 'Changed.');
  await expect(card(ana, LATE)).toContainText('you said Yes');
  await expect.poll(() => coins(ana)).toBe(before.ana - 50);
  const hours = (new Date((await stored('bet', 'p2p_bets', 'question', LATE)).ends_at) - Date.now()) / 3600e3;
  expect(hours).toBeGreaterThan(23.9);
  expect(hours).toBeLessThan(24.1);
});

test('Ben taps an answer and is in; he can still change it, and Ana can no longer change the bet', async () => {
  await openBets(ben);
  await act(ben, LATE, 'Yes');
  await says(ben, 'You are in: 50 coins.');
  await expect.poll(() => coins(ben)).toBe(before.ben - 50);
  await act(ben, LATE, 'Change answer');
  await sheet(ben).getByText('No', { exact: true }).click();
  await sheet(ben).getByRole('button', { name: 'Submit Answer' }).click();
  await expect(card(ben, LATE)).toContainText('you said No');
  expect(await coins(ben)).toBe(before.ben - 50);

  await openBets(ana);
  await expect(card(ana, LATE)).toContainText('2 in');
  await expect(card(ana, LATE).getByRole('button', { name: 'Change bet' })).toHaveCount(0);
});

test('when it is over Ana says how it ended, Ben agrees, and she is paid and was right', async () => {
  await openBets(ana);
  await act(ana, LATE, 'Close');
  await says(ana, 'Betting closed');
  await act(ana, LATE, 'Declare result');
  await sheet(ana).getByText('Yes', { exact: true }).click();
  await sheet(ana).getByRole('button', { name: 'Declare Outcome' }).click();
  await openBets(ben);
  await act(ben, LATE, "That's right");
  await says(ben, 'Everyone agrees');
  const tell = ben.page.getByRole('dialog', { name: 'It is settled. Tell the group?' });
  await expect(tell.getByRole('img')).toHaveAttribute('alt', `${LATE} Yes. TEST_Ana called it`);
  await tell.getByRole('button', { name: 'Not now' }).click();
  await openBets(ana);
  await expect.poll(() => coins(ana)).toBe(before.ana + 50);
  await expect(card(ana, LATE)).toContainText('You were right');
});

test('with typed answers Ben sees who said what before he names the winner; Cleo objects, and Ana, who is not in it, decides', async () => {
  const GOALS = 'TEST_How many crisps?';
  const had = (await coinsOf('TEST_Ben')).balance;
  await openBets(ben);
  const form = ben.page.getByRole('region', { name: 'New bet' });
  await write(form, GOALS);
  await form.getByRole('button', { name: /^Everyone/ }).click();
  await form.getByRole('button', { name: 'Everyone types', exact: true }).click();
  await form.getByLabel('Your answer').fill('Seven');
  await form.getByRole('button', { name: 'Put it on the table' }).click();
  await expect(card(ben, GOALS)).toContainText('you said Seven');

  const cleo = await signedIn('TEST_Cleo');
  const call = async (fn, args) => expect((await cleo.client.rpc(fn, args)).error).toBeNull();
  const { id: p_bet_id } = await stored('bet', 'p2p_bets', 'question', GOALS);
  await call('answer_p2p_bet', { p_bet_id, p_answer_text: 'Three' });
  await openBets(ben);
  await act(ben, GOALS, 'Close');
  await act(ben, GOALS, 'Declare result');
  await expect(sheet(ben).getByRole('button', { name: /TEST_Cleo.*Three/ })).toBeVisible();
  await sheet(ben).getByRole('button', { name: /TEST_Ben.*Seven/ }).click();
  await sheet(ben).getByRole('button', { name: 'Declare Outcome' }).click();
  await says(ben, 'it pays when everyone agrees');
  await call('dispute_bet_outcome', { p_bet_id });

  await openBets(ana);
  await act(ana, GOALS, 'Decide');
  await sheet(ana).getByRole('button', { name: /TEST_Ben.*Seven/ }).click();
  await sheet(ana).getByRole('button', { name: 'Arbitrate & Pay Out' }).click();
  await says(ana, 'Decided');
  expect((await coinsOf('TEST_Ben')).balance).toBe(had + 50);
});

test('in the Room, a bet just to be right takes no coins from anybody', async () => {
  const CRISPS = 'TEST_Does Cleo bring crisps?';
  const had = { ana: (await coinsOf('TEST_Ana')).balance, ben: (await coinsOf('TEST_Ben')).balance };
  for (const p of [ben, ana]) {
    await p.page.goto(`/clubhouse/${club}`);
    await p.page.getByRole('button', { name: /^The Room/ }).click();
  }
  await ben.page.getByRole('button', { name: 'Make a bet' }).filter({ visible: true }).click();
  await write(sheet(ben), CRISPS);
  await sheet(ben).getByRole('button', { name: /^Everyone/ }).click();
  await sheet(ben).getByRole('button', { name: 'None, just to be right' }).click();
  await sheet(ben).getByRole('button', { name: 'No', exact: true }).click();
  await sheet(ben).getByRole('button', { name: 'Put it on the table' }).click();
  await expect(sheet(ben)).toHaveCount(0);

  await ana.page.getByRole('button', { name: 'Answer', exact: true }).filter({ visible: true }).first().click();
  await expect(sheet(ana)).toContainText(CRISPS);
  await sheet(ana).getByText('Yes', { exact: true }).click();
  await sheet(ana).getByRole('button', { name: 'Submit Answer' }).click();
  await expect(sheet(ana)).toHaveCount(0);
  await expect(ana.page.getByText('TEST_Ana took it').filter({ visible: true }).first()).toBeVisible();
  expect({ ana: (await coinsOf('TEST_Ana')).balance, ben: (await coinsOf('TEST_Ben')).balance }).toEqual(had);
});

test('somebody new opens the link, taps an answer, makes an account and is in the bet with that answer', async ({ browser }, info) => {
  const RAIN = 'TEST_Does it rain on Sunday?';
  const { client } = await signedIn('TEST_Ben');
  const { data: bet, error } = await client.rpc('put_p2p_bet', { p_circle_id: club, p_question: RAIN });
  expect(error).toBeNull();
  const eve = await openBrowserFor(browser, 'TEST_Eve', screen('Pixel 7', info));
  const { page } = eve;
  await page.goto(`/bet/${bet}`);
  await page.getByRole('button', { name: 'No', exact: true }).click();
  await page.getByRole('button', { name: 'Create an account and take the bet' }).click();
  await page.fill('#auth-signup-username', 'TEST_Eve');
  await page.fill('#auth-signup-email', 'test_eve@clubhouse.test');
  await page.fill('#auth-signup-password', process.env.TEST_PEOPLE_PASSWORD);
  await page.fill('#auth-signup-confirm', process.env.TEST_PEOPLE_PASSWORD);
  await page.locator('#auth-panel-signup button[type=submit]').click();
  await expect(page).toHaveURL(/\/bets$/);
  await expect(card(eve, RAIN)).toContainText('you said No');
  expect(await coinsOf('TEST_Eve')).toMatchObject({ balance: 450 });
  expect(eve.problems).toEqual([]);
  await eve.context.close();
});

test('someone alone in a new Clubhouse starts with a bet and shares its link, with the answers on it', async ({ browser }) => {
  const FIRST = 'TEST_Is anybody coming?';
  const { client } = await signedIn('TEST_Ben');
  const { data } = await client.rpc('create_circle', { p_name: 'TEST_One tap alone' });
  await ben.page.goto(`/clubhouse/${data.circle_id}`);
  await ben.page.getByRole('button', { name: 'Invite with a bet' }).click();
  await write(sheet(ben), FIRST);
  await sheet(ben).getByRole('button', { name: 'Put it on the table' }).click();
  await expect(sheet(ben)).toHaveCount(0);
  await ben.page.evaluate(() => { navigator.share = async what => { window.shared = what; }; });
  await act(ben, FIRST, 'Share link');
  const shared = await ben.page.evaluate(() => window.shared);
  expect(shared.text).toMatch(/^TEST_Is anybody coming\?\nYes or No · 50 coins · closes /);
  const visitor = await browser.newPage();
  await visitor.goto(shared.url);
  await expect(visitor.getByText(FIRST)).toBeVisible();
  await expect(visitor.getByRole('button', { name: 'Yes', exact: true })).toBeVisible();
  await visitor.close();
});

test('nothing crashed and no database call was refused', () => {
  expect([...ana.problems, ...ben.problems]).toEqual([]);
});
