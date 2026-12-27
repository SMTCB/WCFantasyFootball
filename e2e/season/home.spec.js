// Home on Ben's phone: the next deadline, and only things he can still do.
import { test, expect } from '@playwright/test';
import { openAnaAndBen, requireSettings, signIn } from '../live/people.js';
import { betTimeIsUp, deadlineIn, makeBetLeague, putRoundOnTheCalendar, signedIn, stored, tournamentIsOver } from './football.js';

test.describe.configure({ mode: 'serial' });

let ben;

test.beforeAll(async ({ browser }, info) => {
  requireSettings();
  let ana;
  [ana, ben] = await openAnaAndBen(browser, info);
  await ana.context.close();
  await signIn(ben);
});
test.afterEach(async ({}, info) => {
  if (info.status !== info.expectedStatus && ben) await ben.page.screenshot({ path: info.outputPath('TEST_Ben.png') });
});
test.afterAll(() => ben?.context.close());

test('the next deadline is counted down to the minute, and gone once it has passed', async () => {
  await putRoundOnTheCalendar();
  await makeBetLeague('TEST_NextRound', 'TEST_Ana', 'TEST_Ben', 'TEST_Any goals?');
  const deadline = await deadlineIn(5.51);
  const { page } = ben;
  await page.goto('/home');
  await expect(page.getByText(/Picks close in 5h 30m/)).toBeVisible();
  const day = await page.evaluate(at => new Date(at).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), deadline);
  await expect(page.getByText(day).first()).toBeVisible();

  await deadlineIn(-0.01);
  await page.reload();
  await expect(page.getByText('Where you stand')).toBeVisible();
  await expect(page.getByText(/Picks close in/)).toHaveCount(0);
  await deadlineIn(5);
});

test('your move lists what I can still do, and nothing else', async () => {
  const { client } = await signedIn('TEST_Ana');
  const circle = (await stored('clubhouse', 'circles', 'name', 'TEST_Clubhouse')).id;
  const offer = async (question, name) => {
    const { error } = await client.rpc('create_p2p_bet', {
      p_circle_id: circle, p_question: question, p_answer_mode: 'freeform_text', p_allow_multiple_answers: false, p_target_mode: 'selected_users',
      p_target_user_ids: [(await signedIn(name)).id], p_options: null, p_stake_coins: 10, p_starts_at: null, p_ends_at: null,
    });
    expect(error).toBeNull();
  };
  await offer('TEST_bet for Ben', 'TEST_Ben');
  await offer('TEST_bet for Cleo', 'TEST_Cleo');
  await offer('TEST_bet too late', 'TEST_Ben');
  await betTimeIsUp('TEST_bet too late');
  const over = await makeBetLeague('TEST_LastSummer', 'TEST_Ana', 'TEST_Ben', 'TEST_Any goals?');
  await tournamentIsOver(over.id);

  const { page } = ben;
  const list = page.getByRole('heading', { name: /^Your move/ }).locator('..');
  await page.goto('/home');
  await expect(list.getByText('TEST_bet for Ben')).toBeVisible();
  await expect(list.getByText('Set your lineup in TEST_NextRound')).toBeVisible();
  await expect(list.getByText('TEST_bet for Cleo')).toHaveCount(0);
  await expect(list.getByText('TEST_bet too late')).toHaveCount(0);
  await expect(list.getByText('Set your lineup in TEST_LastSummer')).toHaveCount(0);

  const { client: bens } = await signedIn('TEST_Ben');
  await bens.rpc('decline_p2p_bet', { p_bet_id: (await stored('bet', 'p2p_bets', 'question', 'TEST_bet for Ben')).id });
  await page.reload();
  await expect(list.getByText('Set your lineup in TEST_NextRound')).toBeVisible();
  await expect(list.getByText('TEST_bet for Ben')).toHaveCount(0); // he passed
});

test('when one screen breaks, the rest of the app still works', async () => {
  const { page } = ben;
  await page.route(/WalletScreen-.*\.js/, r => r.fulfill({ contentType: 'text/javascript', body: 'export default () => { throw new Error("TEST_broken") }; export const t = 0;' }));
  await page.goto('/wallet');
  await expect(page.getByText(/^Wallet crashed/)).toBeVisible();
  await page.getByRole('link', { name: /Home/ }).filter({ visible: true }).first().click();
  await expect(page.getByText(/Picks close in/)).toBeVisible();
  // The crash made here was noticed, and is the only one that may be.
  const mine = ben.problems.filter(p => p.includes('Wallet Error: TEST_broken'));
  expect(mine).toHaveLength(1);
  ben.problems = ben.problems.filter(p => !mine.includes(p));
});

test('nothing else crashed and no database call was refused', () => {
  expect(ben.problems).toEqual([]);
});
