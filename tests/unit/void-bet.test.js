// Cancelling a league bet gives back what it paid out, and it stays cancelled.
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getClient, closeClient, beginTx, rollbackTx, callRpc, query, queryOne } from './helpers.js';

const ADMIN  = 'aaaaaaaa-0000-4000-a000-000000000099';
const USER_A = 'aaaaaaaa-0000-4000-a000-000000000001';
const USER_B = 'aaaaaaaa-0000-4000-a000-000000000002';
const SQUAD_A = 'cccccccc-0000-4000-c000-000000000001';
const SQUAD_B = 'cccccccc-0000-4000-c000-000000000002';
const LEAGUE = 'bbbbbbbb-0000-4000-b000-000000000001';
const BET    = 'dddddddd-0000-4000-d000-000000000001';

const asAdmin = { actingUserId: ADMIN };
const settle = answers => callRpc('resolve_bet', { p_instance_id: BET, p_answers: answers }, asAdmin);
const cancel = () => callRpc('void_bet', { p_instance_id: BET }, asAdmin);
const points = async user => Number((await queryOne('SELECT total_points FROM league_members WHERE league_id = $1 AND user_id = $2', [LEAGUE, user])).total_points);
const budget = async squad => Number((await queryOne('SELECT budget_remaining FROM squads WHERE id = $1', [squad])).budget_remaining);
const status = async () => (await queryOne('SELECT status FROM bet_instances WHERE id = $1', [BET])).status;

describe('cancelling a league bet', () => {
  before(async () => { await getClient(); });
  after(async () => { await closeClient(); });
  beforeEach(async () => {
    await beginTx();
    await query('INSERT INTO bet_submissions (bet_instance_id, user_id, squad_id, answer) VALUES ($1, $2, $3, $4), ($1, $5, $6, $7)',
      [BET, USER_A, SQUAD_A, 'England', USER_B, SQUAD_B, 'Draw']);
    await query('SELECT aggregate_league_member_points($1, u) FROM unnest($2::uuid[]) u', [LEAGUE, [USER_A, USER_B]]);
  });
  afterEach(async () => { await rollbackTx(); });

  it('takes the points of a settled bet back at once', async () => {
    const before = [await points(USER_A), await points(USER_B)];
    assert.equal((await settle(['England'])).ok, true);
    assert.ok(await points(USER_A) > before[0], 'the winner got points');
    assert.equal((await cancel()).ok, true);
    assert.deepEqual([await points(USER_A), await points(USER_B)], before);
  });

  it('takes the money of a settled bet back once, not twice', async () => {
    await query("UPDATE bet_instances SET reward_type = 'budget' WHERE id = $1", [BET]);
    const before = await budget(SQUAD_A);
    await settle(['England']);
    assert.ok(await budget(SQUAD_A) > before, 'the winner got money');
    await cancel();
    await cancel();
    assert.equal(await budget(SQUAD_A), before);
  });

  it('a cancelled bet cannot be settled any more, by the admin or by the job', async () => {
    const before = await points(USER_A);
    await cancel();
    assert.equal((await settle(['England'])).error, 'BET_CANCELLED');
    await query("UPDATE bet_instances SET deadline_at = now() - interval '1 day' WHERE id = $1", [BET]);
    const byJob = await callRpc('resolve_bet', { p_instance_id: BET, p_answers: ['England'] });
    assert.equal(byJob.error, 'BET_CANCELLED');
    assert.equal(await status(), 'cancelled');
    assert.equal(await points(USER_A), before);
  });

  it('a total is only written when it changes', async () => {
    const version = async () => (await queryOne('SELECT ctid::text AS v FROM league_members WHERE league_id = $1 AND user_id = $2', [LEAGUE, USER_A])).v;
    const work = () => query('SELECT aggregate_league_member_points($1, $2)', [LEAGUE, USER_A]);
    await work();
    const before = await version();
    await work();
    assert.equal(await version(), before);
  });

  it('only the league admin can cancel', async () => {
    const answer = await callRpc('void_bet', { p_instance_id: BET }, { actingUserId: USER_A });
    assert.equal(answer.error, 'UNAUTHORIZED');
    assert.notEqual(await status(), 'cancelled');
  });
});
