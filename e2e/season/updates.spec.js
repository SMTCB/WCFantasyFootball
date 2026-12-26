// What changes for Ben while he looks at a screen. Nothing here is reloaded, and each check waits
// less than the minute after which some screens refresh anyway.
import { test, expect } from '@playwright/test';
import { openAnaAndBen, requireSettings, signIn } from '../live/people.js';
import { makeBetLeague, signedIn, stored } from './football.js';

test.describe.configure({ mode: 'serial' });

let ben, clubhouse, league, listening;

test.beforeAll(async ({ browser }, info) => {
  requireSettings();
  clubhouse = (await stored('clubhouse', 'circles', 'name', 'TEST_Clubhouse')).id;
  league = await makeBetLeague('TEST_Updates', 'TEST_Ana', 'TEST_Ben', 'TEST_Will this settle');
  let ana;
  [ana, ben] = await openAnaAndBen(browser, info);
  await ana.context.close();
  // The database confirms each list of tables a screen listens to.
  ben.page.on('websocket', ws => ws.on('framereceived', f => { if (String(f.payload).includes('Subscribed to PostgreSQL')) listening = Date.now(); }));
  await signIn(ben);
});
test.afterEach(async ({}, info) => {
  if (info.status !== info.expectedStatus && ben) await ben.page.screenshot({ path: info.outputPath('TEST_Ben.png') });
});
test.afterAll(async () => {
  await ben?.context.close();
});

// Opens a screen and waits until it has been listening for a second.
async function look(path) {
  listening = null;
  await ben.page.goto(path);
  await expect.poll(() => Boolean(listening) && Date.now() - listening > 1000, { timeout: 15_000 }).toBe(true);
}
const shown = locator => locator.filter({ visible: true }).first();
const call = async (name, fn, args) => {
  const { data, error } = await (await signedIn(name)).client.rpc(fn, args);
  expect(error).toBeNull();
  expect(data?.error ?? null).toBeNull();
  return data;
};
// Cleo, because Ana's bets of the day are used up by the other tests.
const offerBen = async question => call('TEST_Cleo', 'create_p2p_bet', {
  p_circle_id: clubhouse, p_question: question, p_answer_mode: 'freeform_text', p_allow_multiple_answers: false,
  p_target_mode: 'selected_users', p_target_user_ids: [(await signedIn('TEST_Ben')).id], p_options: null, p_stake_coins: 10, p_starts_at: null, p_ends_at: null,
});

test('a new notice raises the number on the bell', async () => {
  await look(`/clubhouse/${clubhouse}`);
  const bell = shown(ben.page.getByRole('button', { name: /^Notifications/ }));
  const before = await bell.getAttribute('aria-label');
  await offerBen('TEST_The bell rings');
  await expect(bell).not.toHaveAttribute('aria-label', before);
  await bell.click();
  await expect(shown(ben.page.getByText(/offers you a bet: TEST_The bell rings/))).toBeVisible();
});

test('a new bet appears in the list, and my coins follow', async () => {
  await look('/bets');
  const { client, id } = await signedIn('TEST_Ben');
  const coins = async () => (await client.from('coin_wallets').select('balance').eq('user_id', id).single()).data.balance;
  const chip = shown(ben.page.getByLabel('Your coins'));
  await expect(chip).toContainText(String(await coins()));
  await offerBen('TEST_Another one');
  await expect(shown(ben.page.getByText('TEST_Another one'))).toBeVisible();

  const { id: bet } = await stored('bet', 'p2p_bets', 'question', 'TEST_Another one');
  const before = await coins();
  await call('TEST_Ben', 'join_p2p_bet', { p_bet_id: bet }); // on his other phone
  expect(await coins()).toBe(before - 10);
  await expect(chip).toContainText(String(before - 10));
});

test('the table changes when a league bet settles, places too', async () => {
  const { client, id } = await signedIn('TEST_Ben');
  const { data: team } = await client.from('squads').select('id').match({ user_id: id, league_id: league.id }).single();
  await call('TEST_Ben', 'submit_bet', { p_instance_id: league.bet, p_answer: 'yes', p_squad_id: team.id });
  await look(`/league/${league.id}?tab=table`);
  const mine = shown(ben.page.getByRole('button', { name: /TEST_Ben You/ }));
  await expect(mine).toHaveAccessibleName(/ 0$/);
  const ana = shown(ben.page.getByRole('button', { name: /TEST_Ana/ })); // the row starts with the place
  await expect(ana).not.toHaveAccessibleName(/^2 /);
  await call('TEST_Ana', 'resolve_bet', { p_instance_id: league.bet, p_answers: ['yes'] });
  await expect(mine).toHaveAccessibleName(/ 5$/);
  await expect(mine).toHaveAccessibleName(/^1 /);
  await expect(ana).toHaveAccessibleName(/^2 /);
});

test('nothing crashed and no database call was refused', () => {
  expect(ben.problems).toEqual([]);
});
