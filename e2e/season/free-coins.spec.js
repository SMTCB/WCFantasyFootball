// Coins cannot be made up. Ben, and someone without an account, talk to the server directly, past the app's
// own screens, the way a person who wants free coins would.
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { requireSettings } from '../live/people.js';
import { signedIn } from './football.js';

const visitor = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, { auth: { persistSession: false } });

test.beforeAll(() => requireSettings());

async function triesToTakeCoins(person) {
  const [{ client }, { client: ana }] = await Promise.all([person, signedIn('TEST_Ana')]);
  const wallet = async () => (await ana.from('coin_wallets').select('user_id, balance, escrow').single()).data;
  const before = await wallet();
  expect(before.balance, 'Ana has coins to take').toBeGreaterThan(0);

  const tries = await Promise.all([
    client.rpc('credit_coins', { p_user_id: before.user_id, p_amount: 100 }),
    client.rpc('debit_coins_to_escrow', { p_user_id: before.user_id, p_amount: 10 }),
    client.rpc('release_escrow', { p_user_id: before.user_id, p_amount: 1 }),
    client.from('coin_wallets').update({ balance: 9999 }).eq('user_id', before.user_id).select(),
  ]);
  expect(tries.slice(0, 3).map(t => t.error?.code)).toEqual(['42501', '42501', '42501']);
  expect(tries[3].data ?? []).toEqual([]);
  expect(await wallet()).toEqual(before);
}

test("a member cannot give out coins or take someone else's", () => triesToTakeCoins(signedIn('TEST_Ben')));
test("a visitor cannot give out coins or take someone else's", () => triesToTakeCoins({ client: visitor() }));

test('a new person starts with 500 coins, and the history says so', async () => {
  const { client } = await signedIn('TEST_Cleo'); // signed up for this run and has not played
  const [wallet, history] = await Promise.all([
    client.from('coin_wallets').select('balance, escrow').single(),
    client.from('coin_transactions').select('amount'),
  ]);
  expect(wallet.data).toEqual({ balance: 500, escrow: 0 });
  expect(history.data).toEqual([{ amount: 500 }]);
});
