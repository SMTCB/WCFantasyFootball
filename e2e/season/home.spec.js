// Home on Ben's phone: the next deadline, and only things he can still do.
import { test, expect } from '@playwright/test';
import { openAnaAndBen, requireSettings, signIn } from '../live/people.js';
import { betTimeIsUp, deadlineIn, feedRows, makeBetLeague, putRoundOnTheCalendar, signedIn, stored, tournamentIsOver } from './football.js';

test.describe.configure({ mode: 'serial' });

let ben;
// Safari's engine keeps a made-up file and shows it again in the next test.
const NOT_KEPT = { 'cache-control': 'no-store' };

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
  await page.route(/WalletScreen-.*\.js/, r => r.fulfill({ contentType: 'text/javascript', headers: NOT_KEPT, body: 'export default () => { throw new Error("TEST_broken") }; export const t = 0;' }));
  await page.goto('/wallet?code=TEST_secret');
  await expect(page.getByText(/^Wallet crashed/)).toBeVisible();
  await page.getByRole('link', { name: /Home/ }).filter({ visible: true }).first().click();
  await expect(page.getByText(/Picks close in/)).toBeVisible();
  // We hear of it, without what stands behind the address: that can be an invite code or a password link.
  await expect.poll(async () => (await feedRows('client_errors', 'TEST_broken', 'message')).map(r => new URL(r.url).pathname + new URL(r.url).search)).toEqual(['/wallet']);
  // The crash made here was noticed, and is the only one that may be.
  const mine = ben.problems.filter(p => p.includes('Wallet Error: TEST_broken'));
  expect(mine).toHaveLength(1);
  ben.problems = ben.problems.filter(p => !mine.includes(p));
});

test('a page that fails to load is asked for again, and after a new release the app renews itself', async () => {
  const { page } = ben;
  // After a release the old file is gone, and the site answers with its front page instead.
  const gone = r => r.fulfill({ contentType: 'text/html', headers: NOT_KEPT, body: '<!doctype html>' });
  const opens = async (path, file, title, isGone) => {
    await page.route(file, r => (isGone() ? gone(r) : r.continue()));
    await page.goto(path, { waitUntil: 'commit' }); // the app may load itself again before it is complete
    await expect(page.getByRole('heading', { name: title }).first()).toBeVisible();
    await page.unroute(file);
  };
  let asked = 0;
  await opens('/my-bets', /MyBetsScreen-.*\.js/, /^My bets$/, () => ++asked === 1);
  expect(asked).toBeGreaterThan(1);

  // The new release is only there once the app has loaded itself again.
  await page.evaluate(() => sessionStorage.clear());
  let loads = 0;
  const count = r => { if (r.isNavigationRequest()) loads++; };
  page.on('request', count);
  await opens('/settings', /SettingsScreen-.*\.js/, /^Settings$/, () => loads < 2);
  expect(loads).toBe(2);
  page.off('request', count);

  // A page that stays away says so. It does not keep reloading.
  await page.evaluate(() => sessionStorage.clear());
  asked = 0;
  await page.route(/\/BetsScreen-.*\.js/, r => { asked++; return gone(r); });
  await page.goto('/bets', { waitUntil: 'commit' });
  await expect(page.getByText(/^Bets crashed/)).toBeVisible();
  expect(asked).toBeGreaterThan(1);
  expect(asked).toBeLessThan(5); // twice, and twice more after the one reload
  await page.unroute(/\/BetsScreen-.*\.js/);
  const mine = ben.problems.filter(p => p.includes('Crash on screen: Bets '));
  expect(mine).toHaveLength(1);
  ben.problems = ben.problems.filter(p => !mine.includes(p));
});

test('nothing else crashed and no database call was refused', () => {
  expect(ben.problems).toEqual([]);
});
