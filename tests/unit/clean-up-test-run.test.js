/**
 * clean_up_my_test_run (migration 328) — it must never reach a real league
 *
 * The live battery uses it on the production database, so what it refuses matters more than what
 * it does. schema.sql predates the migration, so each test applies it in its own transaction.
 */
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getClient, closeClient, beginTx, rollbackTx, query, queryOne } from './helpers.js';

const MIGRATION = readFileSync('supabase/migrations/328_clean_up_my_test_run.sql', 'utf8');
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
    await query(MIGRATION);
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

  it('sweeps up after a crashed run, but not one that is still playing', async () => {
    const crashed = await addLeague('TEST_auto_old', { age: '3 hours' });
    const playing = await addLeague('TEST_auto_now');
    assert.equal(await removeAs(ANA, null), 1);
    assert.deepEqual([await exists(crashed), await exists(playing)], [false, true]);
  });
});
