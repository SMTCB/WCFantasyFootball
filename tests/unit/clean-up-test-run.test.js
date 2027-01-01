/**
 * clean_up_my_test_run (migrations 328 and 357) — it must never reach a real league
 *
 * The live battery uses it on the production database, so what it refuses matters more than what
 * it does.
 */
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getClient, closeClient, beginTx, rollbackTx, query, queryOne } from './helpers.js';

const ANA = '99999999-0000-4000-9000-0000000000a1';
const BEN = '99999999-0000-4000-9000-0000000000b1';
const REAL_PERSON = 'aaaaaaaa-0000-4000-a000-000000000001'; // seed.sql
const CIRCLE = 'ffffffff-0000-4000-f000-000000000001'; // seed.sql
const SEED_LEAGUE = 'bbbbbbbb-0000-4000-b000-000000000001'; // seed.sql

const removeAs = async (userId, name) => {
  await query(`SELECT set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`,
    [userId, JSON.stringify({ sub: userId, role: 'authenticated' })]);
  return (await queryOne('SELECT public.clean_up_my_test_run($1) AS n', [name])).n;
};
const addLeague = async (name, { by = ANA, age = '0 hours', member } = {}) => {
  const { id } = await queryOne(
    `INSERT INTO leagues (circle_id, tournament_id, name, created_by, format, join_code, created_at)
     VALUES ('${CIRCLE}', (SELECT tournament_id FROM leagues WHERE id = '${SEED_LEAGUE}'), $1, $2, 'classic', upper(substr(md5(random()::text), 1, 6)), now() - $3::interval) RETURNING id`, [name, by, age]);
  if (member) await query('INSERT INTO league_members (league_id, user_id) VALUES ($1, $2)', [id, member]);
  return id;
};
const exists = async id => Boolean(await queryOne('SELECT 1 FROM leagues WHERE id = $1', [id]));

describe('clean_up_my_test_run', () => {
  before(getClient);
  after(closeClient);
  beforeEach(async () => {
    await beginTx();
    for (const [id, name] of [[ANA, 'TEST_Ana'], [BEN, 'TEST_Ben']]) {
      await query('INSERT INTO auth.users (id, email) VALUES ($1, $2)', [id, `${name.toLowerCase()}@clubhouse.test`]);
      await query('INSERT INTO users (id, username) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET username = excluded.username', [id, name]);
    }
  });
  afterEach(rollbackTx);

  it('removes her own test league, even with transfer history', async () => {
    const id = await addLeague('TEST_auto_x', { member: BEN });
    await query(`INSERT INTO squad_events (event_type, league_id) VALUES ('buy', $1)`, [id]);
    assert.equal(await removeAs(ANA, 'TEST_auto_x'), 1);
    assert.equal(await exists(id), false);
  });

  it('refuses anyone who is not a test account', async () => {
    await addLeague('TEST_auto_x', { by: REAL_PERSON });
    await assert.rejects(removeAs(REAL_PERSON, 'TEST_auto_x'), /Only the automated test accounts/);
  });

  it('leaves leagues with any other name, someone else as maker, or a real member', async () => {
    const kept = [
      await addLeague('Sunday League', { age: '9 days' }),
      await addLeague('TEST_League', { age: '9 days' }),
      await addLeague('TEST_auto_bens', { by: BEN, age: '9 days' }),
      await addLeague('TEST_auto_real', { age: '9 days', member: REAL_PERSON }),
    ];
    for (const name of ['Sunday League', 'TEST_League', 'TEST_auto_bens', 'TEST_auto_real', null]) {
      assert.equal(await removeAs(ANA, name), 0);
    }
    for (const id of kept) assert.equal(await exists(id), true);
  });

  it('removes only finished test bets between test accounts, and keeps the coin history', async () => {
    const addBet = async (question, { by = ANA, against = BEN, status = 'resolved' } = {}) => (await queryOne(
      `INSERT INTO p2p_challenges (circle_id, challenger_id, opponent_id, bet_type, question, stake_coins, status, expires_at)
       VALUES ('${CIRCLE}', $1, $2, 'freeform', $3, 10, $4, now() + interval '1 day') RETURNING id`, [by, against, question, status])).id;
    const finished = await addBet('Test bet 1');
    const kept = [
      await addBet('Test bet 2', { status: 'accepted' }),
      await addBet('Who wins on Sunday?'),
      await addBet('Test bet 3', { by: BEN, against: ANA }),
      await addBet('Test bet 4', { against: REAL_PERSON }),
    ];
    const coin = await queryOne(
      `INSERT INTO coin_transactions (user_id, amount, type, challenge_id) VALUES ($1, 9, 'win', $2) RETURNING id`, [ANA, finished]);
    await removeAs(ANA, null);
    const left = (await query('SELECT id FROM p2p_challenges WHERE id = ANY ($1)', [[finished, ...kept]])).map(r => r.id);
    assert.deepEqual(left.sort(), kept.sort());
    assert.ok(await queryOne('SELECT 1 FROM coin_transactions WHERE id = $1', [coin.id]));
  });

  it('removes her own group bets in a test, gives the coins of an open one back, and leaves all others', async () => {
    const addBet = async (question, { by = ANA, others = [BEN], status = 'resolved', round = null } = {}) => {
      const { id } = await queryOne(
        `INSERT INTO p2p_bets (circle_id, creator_id, question, answer_mode, target_mode, stake_coins, status, ends_at, matchday_id)
         VALUES ('${CIRCLE}', $1, $2, 'freeform_text', 'whole_clubhouse', 10, $3, now() + interval '1 day', $4) RETURNING id`, [by, question, status, round]);
      await query('ALTER TABLE p2p_bet_participants DISABLE TRIGGER round_p2p_participant');
      for (const who of [by, ...others]) await query(`INSERT INTO p2p_bet_participants (bet_id, user_id, stake_coins) VALUES ($1, $2, 10)`, [id, who]);
      await query('ALTER TABLE p2p_bet_participants ENABLE TRIGGER round_p2p_participant');
      return id;
    };
    const coinsOf = id => queryOne('SELECT balance, escrow FROM coin_wallets WHERE user_id = $1', [id]);
    for (const id of [ANA, BEN]) {
      await query('INSERT INTO coin_wallets (user_id, balance) VALUES ($1, 100) ON CONFLICT (user_id) DO NOTHING', [id]);
      await query('SELECT debit_coins_to_escrow($1, 10)', [id]);
    }
    const had = { [ANA]: await coinsOf(ANA), [BEN]: await coinsOf(BEN) };
    const gone = [
      await addBet('Test bet 1'),
      await addBet('Test bet 2', { status: 'open' }),
      await addBet('Who scores most in GW7? TEST_auto_x', { status: 'cancelled', round: 't-r7' }),
    ];
    const kept = [
      await addBet('Who wins on Sunday?'),
      await addBet('Test bet 3', { by: BEN, others: [ANA] }),
      await addBet('Test bet 4', { others: [REAL_PERSON] }),
      await addBet('Test bet 5', { others: [REAL_PERSON], status: 'open' }),
      await addBet('Test bet 6', { status: 'closed' }),
      await addBet('Who scores most in GW7? Sunday League', { round: 't-r7' }),
      await addBet('Who scores most in GW7? TEST_auto_x'), // somebody typed it: not about a round
    ];
    await removeAs(ANA, null);
    const left = (await query('SELECT id FROM p2p_bets WHERE id = ANY ($1)', [[...gone, ...kept]])).map(r => r.id);
    assert.deepEqual(left.sort(), [...kept].sort());
    for (const id of [ANA, BEN]) assert.deepEqual(await coinsOf(id), { balance: had[id].balance + 10, escrow: had[id].escrow - 10 });
    assert.equal((await queryOne('SELECT status FROM p2p_bets WHERE id = $1', [kept[3]])).status, 'open');
  });

  it('sweeps up after a crashed run, but not one that is still playing', async () => {
    const crashed = await addLeague('TEST_auto_old', { age: '3 hours' });
    const playing = await addLeague('TEST_auto_now');
    assert.equal(await removeAs(ANA, null), 1);
    assert.deepEqual([await exists(crashed), await exists(playing)], [false, true]);
  });
});
