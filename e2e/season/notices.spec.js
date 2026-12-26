// The bell: what tells Ben that something is waiting for him, and where a tap on it takes him.
import { test, expect } from '@playwright/test';
import { openAnaAndBen, requireSettings, signIn } from '../live/people.js';
import { makeBetLeague, printPaper, signedIn, stored } from './football.js';

test.describe.configure({ mode: 'serial' });

let ben, clubhouse;

test.beforeAll(async ({ browser }, info) => {
  requireSettings();
  clubhouse = (await stored('clubhouse', 'circles', 'name', 'TEST_Clubhouse')).id;
  let ana;
  [ana, ben] = await openAnaAndBen(browser, info);
  await ana.context.close();
  await signIn(ben);
});
test.afterEach(async ({}, info) => {
  if (info.status !== info.expectedStatus && ben) await ben.page.screenshot({ path: info.outputPath('TEST_Ben.png') });
});
test.afterAll(async () => {
  await ben?.context.close();
});

const openBell = p => p.getByRole('button', { name: /^Notifications/ }).filter({ visible: true }).click();
const notice = (p, text) => p.getByRole('button').filter({ hasText: text, visible: true }).last();

test('a bet offered to me shows in the bell, and a tap opens it', async () => {
  const { client } = await signedIn('TEST_Ana');
  const { id: ben_id } = await signedIn('TEST_Ben');
  const offer = async (question, whole) => {
    const { error } = await client.rpc('create_p2p_bet', {
      p_circle_id: clubhouse, p_question: question, p_answer_mode: 'freeform_text', p_allow_multiple_answers: false,
      p_target_mode: whole ? 'whole_clubhouse' : 'selected_users', p_target_user_ids: whole ? null : [ben_id], p_options: null, p_stake_coins: 10, p_starts_at: null, p_ends_at: null,
    });
    expect(error).toBeNull();
  };
  await offer('TEST_It rains on Sunday', false);
  await offer('TEST_It snows on Sunday', true); // for everybody: the Room tells that

  const { page } = ben;
  await page.goto(`/clubhouse/${clubhouse}`);
  await openBell(page);
  await expect(notice(page, 'TEST_Ana offers you a bet: TEST_It rains on Sunday')).toBeVisible();
  await expect(page.getByText(/offers you a bet: TEST_It snows/)).toHaveCount(0);
  await notice(page, 'TEST_It rains on Sunday').click();
  await expect(page).toHaveURL(/\/bets/);
  await expect(page.getByText('TEST_It rains on Sunday').filter({ visible: true }).first()).toBeVisible();
});

test('a notice about the paper opens the paper', async () => {
  await printPaper(clubhouse, 'TEST_Reds win again', '2026-01-05'); // not today's: the notice leads to the paper it is about
  const { page } = ben;
  await page.goto(`/clubhouse/${clubhouse}`);
  await openBell(page);
  await notice(page, 'TEST_Reds win again').click();
  await expect(page.getByRole('button', { name: /Back/ }).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'TEST_Reds win again' })).toBeVisible();
});

test('a notice about a league bet opens the bets of that league', async () => {
  const league = await makeBetLeague('TEST_NoticeLeague', 'TEST_Ana', 'TEST_Ben', 'TEST_Will it end in a draw?');
  const { page } = ben;
  await page.goto(`/league/${league.id}?tab=table`);
  await openBell(page);
  await notice(page, 'TEST_Will it end in a draw?').click();
  await expect(page).toHaveURL(/tab=bets/);
  await expect(page.getByRole('button', { name: 'Yes' }).filter({ visible: true }).first()).toBeVisible();
});

test('nothing crashed and no database call was refused', () => {
  expect(ben.problems).toEqual([]);
});
