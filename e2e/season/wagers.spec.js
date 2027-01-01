// Bets between friends, on the Bets screen: a question for the whole Clubhouse, and what happens when
// somebody does not agree with the result. Ana owns the Clubhouse, so she decides. Her clock is nine
// hours ahead of Ben's: times in the forms must still mean what they say.
// This file runs last: it spends coins and bets of the day that other tests count.
import { test, expect, devices } from '@playwright/test';
import { coins, openBrowserFor, requireSettings, signIn } from '../live/people.js';
import { aNewBettingDay, coinsOf, disputeTimeIsUp, oneTap, signedIn, stored } from './football.js';

test.describe.configure({ mode: 'serial' });

let ana, ben;
const screen = (device, info) => {
  const { defaultBrowserType: _, ...settings } = devices[device];
  return { ...settings, baseURL: info.project.use.baseURL };
};
test.beforeAll(async ({ browser }, info) => {
  requireSettings();
  await aNewBettingDay();
  await oneTap(false); // the forms of before, until they are gone
  ana = await openBrowserFor(browser, 'TEST_Ana', { ...screen('Desktop Chrome', info), timezoneId: 'Asia/Tokyo' });
  ben = await openBrowserFor(browser, 'TEST_Ben', { ...screen('Pixel 7', info), timezoneId: 'Europe/London' });
  await Promise.all([signIn(ana), signIn(ben)]);
});
test.afterEach(async ({}, info) => {
  if (info.status === info.expectedStatus) return;
  for (const p of [ana, ben]) if (p) await p.page.screenshot({ path: info.outputPath(`${p.name}.png`) });
});
test.afterAll(async () => {
  await oneTap(true);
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
  await expect(ana.page.getByLabel('Your coins').getByText('−50', { exact: true })).toBeVisible();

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

test('Ana closes the bet and says Blue won; Ben objects; she owns the Clubhouse but is in the bet, so both get their coins back', async () => {
  await openBets(ana);
  await act(ana, WHO, 'Close');
  await says(ana, 'Betting closed');
  await act(ana, WHO, 'Declare result');
  await sheet(ana).getByText('Blue', { exact: true }).click();
  await sheet(ana).getByRole('button', { name: 'Declare Outcome' }).click();
  await says(ana, 'it pays when everyone agrees');
  expect(await coins(ana)).toBe(before.ana - 50); // nothing is paid yet

  await openBets(ben);
  await act(ben, WHO, 'Dispute');
  await sheet(ben).getByRole('button', { name: 'Dispute' }).click();
  await says(ben, 'If the Clubhouse owner is not in this bet, they decide');

  await openBets(ana);
  await expect(ana.page.getByRole('region', { name: 'Waiting for a result' }).getByText('coins back if nobody decides')).toBeVisible();
  await expect(ana.page.getByRole('button', { name: 'Decide' })).toHaveCount(0);
  await disputeTimeIsUp(WHO);
  await both(openBets);
  await expect.poll(() => coins(ana)).toBe(before.ana);
  await expect.poll(() => coins(ben)).toBe(before.ben);
});

test('for a typed answer, Ben sees who said what before he names the winner; Cleo objects, and Ana, who is not in it, decides', async () => {
  const GOALS = 'TEST_How many goals';
  before = { ben: await coins(ben) };
  await ben.page.getByRole('button', { name: 'Ask the whole clubhouse' }).click();
  await sheet(ben).getByPlaceholder('Benfica beat Porto').fill(GOALS);
  await sheet(ben).getByRole('button', { name: /^More options/ }).click();
  await sheet(ben).getByRole('button', { name: '50', exact: true }).click();
  await sheet(ben).getByRole('button', { name: 'Create bet' }).click();
  await expect(sheet(ben)).toHaveCount(0);
  await expect.poll(() => coins(ben)).toBe(before.ben - 50);

  const { id: p_bet_id } = await stored('bet', 'p2p_bets', 'question', GOALS);
  const cleo = await signedIn('TEST_Cleo');
  const call = async (fn, args) => expect((await cleo.client.rpc(fn, { p_bet_id, ...args })).error).toBeNull();
  await call('join_p2p_bet');
  await call('submit_bet_answer', { p_answer_text: 'Three' });
  await openBets(ben);
  await act(ben, GOALS, 'Answer');
  await sheet(ben).getByPlaceholder('Your answer…').fill('Seven');
  await sheet(ben).getByRole('button', { name: 'Submit Answer' }).click();
  await says(ben, 'Answer in.');

  await act(ben, GOALS, 'Close');
  await says(ben, 'Betting closed');
  await act(ben, GOALS, 'Declare result');
  await expect(sheet(ben).getByRole('button', { name: /TEST_Cleo.*Three/ })).toBeVisible();
  await sheet(ben).getByRole('button', { name: /TEST_Ben.*Seven/ }).click();
  await sheet(ben).getByRole('button', { name: 'Declare Outcome' }).click();
  await says(ben, 'it pays when everyone agrees');
  await call('dispute_bet_outcome');

  await openBets(ana);
  await act(ana, GOALS, 'Decide');
  await sheet(ana).getByRole('button', { name: /TEST_Ben.*Seven/ }).click();
  await sheet(ana).getByRole('button', { name: 'Arbitrate & Pay Out' }).click();
  await says(ana, 'Decided — coins settled.');
  await openBets(ben);
  await expect.poll(() => coins(ben)).toBe(before.ben + 50); // 100 in the pot, 50 were his own
});

test('everyone agrees with the result, so it pays at once; what the others answered shows when it is closed', async () => {
  const RED = 'TEST_Who is first';
  before = { ana: await coins(ana), ben: await coins(ben) };
  const ids = await Promise.all([signedIn('TEST_Cleo'), stored('clubhouse', 'circles', 'name', 'TEST_Clubhouse')]);
  const call = async (fn, args) => {
    const { data, error } = await ids[0].client.rpc(fn, args);
    expect(error).toBeNull();
    return data;
  };
  const p_bet_id = await call('create_p2p_bet', { p_circle_id: ids[1].id, p_question: RED, p_answer_mode: 'freeform_text', p_allow_multiple_answers: false, p_target_mode: 'whole_clubhouse', p_target_user_ids: null, p_options: null, p_stake_coins: 20, p_starts_at: null, p_ends_at: null });
  await call('submit_bet_answer', { p_bet_id, p_answer_text: 'TEST_Cleo' });
  for (const [p, answer] of [[ben, 'TEST_Ben'], [ana, null]]) { // Ana joins and forgets to answer
    await openBets(p);
    await act(p, RED, 'Join');
    await says(p, 'Joined');
    if (!answer) continue;
    await act(p, RED, 'Answer');
    await sheet(p).getByPlaceholder('Your answer…').fill(answer);
    await sheet(p).getByRole('button', { name: 'Submit Answer' }).click();
    await says(p, 'Answer in.');
  }
  await call('close_p2p_bet', { p_bet_id });
  await openBets(ana);
  await expect.poll(() => coins(ana)).toBe(before.ana);
  await call('declare_bet_outcome', { p_bet_id, p_winning_option_ids: null, p_winning_user_ids: [(await signedIn('TEST_Ben')).id] });
  await openBets(ben);
  await expect(card(ben, RED).getByText('The result: TEST_Ben had it right')).toBeVisible();
  await act(ben, RED, "That's right");
  await says(ben, 'Everyone agrees');
  const tell = ben.page.getByRole('dialog', { name: 'It is settled. Tell the group?' });
  await expect(tell.getByRole('img')).toHaveAttribute('alt', new RegExp(`^${RED}\\. .+\\. TEST_Ben called it$`));
  await tell.getByRole('button', { name: 'Not now' }).click();
  await expect.poll(() => coins(ben)).toBe(before.ben + 20);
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
  await expect.poll(() => coins(ben)).toBe(before.ben + 20); // 40 in the pot, 20 were his own
});

test('a settled bet can be played again with one tap, and the page keeps the score', async () => {
  const DUEL = 'TEST_Cleo is early';
  await expect(ben.page.getByText(/^Duels won\d+ of \d+$/)).toBeVisible();
  await act(ben, DUEL, 'Rematch');
  await expect(sheet(ben).getByRole('button', { name: /TEST_Cleo/, pressed: true })).toBeVisible();
  await expect(sheet(ben).getByRole('textbox', { name: /What are you betting on/ })).toHaveValue(DUEL);
  await ben.page.keyboard.press('Escape');

  await act(ben, WHO, 'Rematch');
  await expect(sheet(ben).getByPlaceholder('Benfica beat Porto')).toHaveValue(WHO);
  await expect(sheet(ben).getByPlaceholder('Option 1')).toBeVisible();
  await ben.page.keyboard.press('Escape');
});

test('the message somebody adds to a duel is on the card', async () => {
  const [cleo, { id: opponent }, { id: clubhouse }] = await Promise.all([signedIn('TEST_Cleo'), signedIn('TEST_Ben'), stored('clubhouse', 'circles', 'name', 'TEST_Clubhouse')]);
  const { error } = await cleo.client.rpc('create_p2p_challenge', { p_circle_id: clubhouse, p_opponent_id: opponent, p_stake_coins: 10, p_bet_type: 'freeform', p_question: 'TEST_Dare', p_message: 'You will not take this' });
  expect(error).toBeNull();
  await openBets(ben);
  await expect(card(ben, 'TEST_Dare').getByText('You will not take this')).toBeVisible();
  await act(ben, 'TEST_Dare', 'Pass');
  await says(ben, 'Passed.');
});

test('from the People tab, the bet form opens with that person picked', async () => {
  const { id: clubhouse } = await stored('clubhouse', 'circles', 'name', 'TEST_Clubhouse');
  await ana.page.goto(`/clubhouse/${clubhouse}?tab=people`);
  await ana.page.getByRole('button', { name: 'Challenge TEST_Cleo' }).click();
  await expect(ana.page).toHaveURL(/\/bets$/);
  await expect(ana.page.getByLabel('Who you are betting').locator('option:checked')).toHaveText('TEST_Cleo');
});

let link;
test('someone alone in a Clubhouse makes a bet and shares its link, and it opens for a visitor', async ({ browser }) => {
  const LONELY = 'TEST_Who comes first';
  const { client } = await signedIn('TEST_Ben');
  const { data } = await client.rpc('create_circle', { p_name: 'TEST_Just Ben' });
  await oneTap(false, data.circle_id);
  await ben.page.goto(`/clubhouse/${data.circle_id}`);
  await ben.page.getByRole('button', { name: 'Invite with a bet' }).click();
  await sheet(ben).getByPlaceholder('Benfica beat Porto').fill(LONELY);
  await sheet(ben).getByLabel('Stake in coins').fill('50');
  await sheet(ben).getByRole('button', { name: 'Create bet' }).click();
  await expect(sheet(ben)).toHaveCount(0);

  await ben.page.evaluate(() => { navigator.share = async what => { window.shared = what.url; }; });
  await act(ben, LONELY, 'Share link');
  link = await ben.page.evaluate(() => window.shared);
  const visitor = await browser.newPage();
  await visitor.goto(link);
  await expect(visitor.getByText(LONELY)).toBeVisible();
  await visitor.close();
});

const answers = async (page, text) => {
  await expect(page).toHaveURL(/\/bets$/);
  await expect(page.getByRole('dialog').getByText('TEST_Who comes first')).toBeVisible();
  await page.getByRole('dialog').getByRole('textbox').fill(text);
  await page.getByRole('dialog').getByRole('button', { name: 'Submit Answer' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Answer in.' })).toBeVisible();
};
test('somebody new opens the link, makes an account and is in the bet, with nothing in between', async ({ browser }, info) => {
  const dana = await openBrowserFor(browser, 'TEST_Dana', screen('Pixel 7', info));
  const { page } = dana;
  await page.goto(link);
  await page.getByRole('button', { name: 'Create an account and take the bet' }).click();
  await page.fill('#auth-signup-username', 'TEST_Dana');
  await page.fill('#auth-signup-email', 'test_dana@clubhouse.test');
  await page.fill('#auth-signup-password', process.env.TEST_PEOPLE_PASSWORD);
  await page.fill('#auth-signup-confirm', process.env.TEST_PEOPLE_PASSWORD);
  await page.locator('#auth-panel-signup button[type=submit]').click();
  await answers(page, 'TEST_Me');
  await expect(page.getByText('Skip intro')).toHaveCount(0);
  expect(await coinsOf('TEST_Dana')).toMatchObject({ balance: 450 });
  await page.goto('/clubhouse');
  await expect(page.getByRole('heading', { name: 'TEST_Just Ben' }).first()).toBeVisible();
  expect(dana.problems).toEqual([]);
  await dana.context.close();
});

test('a friend with an account takes the bet with one tap, and opening the link again does no harm', async () => {
  const had = (await coinsOf('TEST_Ana')).balance;
  for (const text of ['TEST_Ana', 'TEST_Still Ana']) {
    await ana.page.goto(link);
    await ana.page.getByRole('button', { name: 'Take the bet' }).click();
    await answers(ana.page, text);
  }
  expect((await coinsOf('TEST_Ana')).balance).toBe(had - 50);
  ana.problems = ana.problems.filter(p => !p.endsWith('/rpc/join_p2p_bet')); // the second time she is in already
});

test('links to the older bets page still lead somewhere', async () => {
  await ana.page.goto('/challenges?tab=bets');
  await expect(ana.page).toHaveURL(/\/bets$/);
  await expect(ana.page.getByRole('heading', { name: /waiting on you/ })).toBeVisible();
  await ana.page.goto('/challenges?tab=wallet');
  await expect(ana.page).toHaveURL(/\/wallet$/);
});

test('nothing crashed and no database call was refused', () => {
  expect([...ana.problems, ...ben.problems]).toEqual([]);
});
