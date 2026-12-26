/**
 * F1 picks close at the deadline, and league bet answers stay private until then (migration 330)
 *
 * Every write and read goes through the access rules, as a signed-in person: this is what stops
 * someone who skips the app's own screens. schema.sql predates both migrations.
 */
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getClient, closeClient, beginTx, rollbackTx, query, queryOne, as } from './helpers.js';

const MIGRATIONS = ['329_private_lists_and_picks', '330_picks_close_at_the_deadline'].map(f => readFileSync(`supabase/migrations/${f}.sql`, 'utf8'));
const LEAGUE = 'bbbbbbbb-0000-4000-b000-000000000001'; // seed.sql
const BET = 'dddddddd-0000-4000-d000-000000000001';
const [ANA, BEN, OUTSIDER] = ['a1', 'b1', 'c1'].map(end => `99999999-0000-4000-9000-0000000000${end}`);
const SEASON = 2099;

/** A refused write ends the transaction, so it runs inside a savepoint. */
async function refused(who, sql, params) {
  await query('SAVEPOINT attempt');
  try { await as(who, sql, params); return false; }
  catch (e) { await query('ROLLBACK TO attempt'); if (e.code !== '42501') throw e; return true; }
}

const race = (round, start, more = {}) => query(
  `INSERT INTO f1_races (season, round_number, gp_name, circuit, race_date, race_at, is_manual_unlock, is_scored)
   VALUES (${SEASON}, $1, 'TEST', 'TEST', now()::date, now() + $2::interval, $3, $4)`, [round, start, more.reopened ?? false, more.scored ?? false]);
const SAVE_PICK = `INSERT INTO f1_bets_race (user_id, season, round_number, p1, p2, p3) VALUES ($1, ${SEASON}, $2, $3, 'NOR', 'LEC')
  ON CONFLICT (user_id, season, round_number) DO UPDATE SET p1 = excluded.p1`;
const SAVE_SEASON = `INSERT INTO f1_bets_year (user_id, season, driver_champion) VALUES ($1, ${SEASON}, $2)
  ON CONFLICT (user_id, season) DO UPDATE SET driver_champion = excluded.driver_champion`;
const winner = async round => (await queryOne(`SELECT p1 FROM f1_bets_race WHERE user_id = $1 AND season = ${SEASON} AND round_number = $2`, [BEN, round]))?.p1;

describe('picks close at the deadline', () => {
  before(getClient);
  after(closeClient);
  beforeEach(async () => {
    await beginTx();
    for (const sql of MIGRATIONS) await query(sql);
    for (const [id, name] of [[ANA, 'TEST_Ana'], [BEN, 'TEST_Ben'], [OUTSIDER, 'TEST_Out']]) {
      await query('INSERT INTO auth.users (id, email) VALUES ($1, $2)', [id, `${name.toLowerCase()}@clubhouse.test`]);
      await query('INSERT INTO users (id, username) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET username = excluded.username', [id, name]);
    }
  });
  afterEach(rollbackTx);

  it('a race pick can be saved and changed until 5 minutes before the race', async () => {
    await race(1, '6 minutes');
    await as(BEN, SAVE_PICK, [BEN, 1, 'VER']);
    await as(BEN, SAVE_PICK, [BEN, 1, 'HAM']);
    assert.equal(await winner(1), 'HAM');
  });

  it('after that, a saved race pick cannot be changed and a new one is refused', async () => {
    await race(1, '4 minutes');
    await race(2, '4 minutes');
    await query(SAVE_PICK, [BEN, 1, 'VER']);
    assert.equal(await refused(BEN, SAVE_PICK, [BEN, 1, 'HAM']), true);
    // A plain update is not an error: the row is simply out of reach.
    await as(BEN, `UPDATE f1_bets_race SET p1 = 'HAM' WHERE season = ${SEASON}`);
    assert.equal(await winner(1), 'VER');
    assert.equal(await refused(BEN, SAVE_PICK, [BEN, 2, 'HAM']), true);
  });

  it('a pick for an open race cannot be moved to a race that has started', async () => {
    await race(1, '6 minutes');
    await race(2, '-1 hour');
    await as(BEN, SAVE_PICK, [BEN, 1, 'VER']);
    assert.equal(await refused(BEN, `UPDATE f1_bets_race SET round_number = 2 WHERE season = ${SEASON}`), true);
  });

  it('an admin can reopen a race for picks, but not once it is scored', async () => {
    await race(1, '-1 hour', { reopened: true });
    await race(2, '-1 hour', { reopened: true, scored: true });
    await as(BEN, SAVE_PICK, [BEN, 1, 'VER']);
    await as(BEN, SAVE_PICK, [BEN, 1, 'HAM']);
    assert.equal(await winner(1), 'HAM');
    assert.equal(await refused(BEN, SAVE_PICK, [BEN, 2, 'HAM']), true);
  });

  it('nobody can save or change a pick for someone else', async () => {
    await race(1, '6 minutes');
    assert.equal(await refused(ANA, SAVE_PICK, [BEN, 1, 'HAM']), true);
    await query(SAVE_PICK, [BEN, 1, 'VER']);
    await as(ANA, `UPDATE f1_bets_race SET p1 = 'HAM' WHERE season = ${SEASON}`);
    assert.equal(await winner(1), 'VER');
  });

  it('season bets can be changed until the admin locks them', async () => {
    const champion = async () => (await queryOne(`SELECT driver_champion c FROM f1_bets_year WHERE season = ${SEASON}`)).c;
    await as(BEN, SAVE_SEASON, [BEN, 'VER']);
    await query(`INSERT INTO f1_year_results (season, is_bets_locked) VALUES (${SEASON}, false)`);
    await as(BEN, SAVE_SEASON, [BEN, 'HAM']);
    assert.equal(await champion(), 'HAM');

    await query(`UPDATE f1_year_results SET is_bets_locked = true WHERE season = ${SEASON}`);
    assert.equal(await refused(BEN, SAVE_SEASON, [BEN, 'NOR']), true);
    await as(BEN, `UPDATE f1_bets_year SET driver_champion = 'NOR' WHERE season = ${SEASON}`);
    assert.equal(await champion(), 'HAM');
    assert.equal(await refused(ANA, SAVE_SEASON, [ANA, 'NOR']), true);
  });

  describe('league bets', () => {
    const answers = async who => (await as(who, 'SELECT user_id, answer FROM bet_submissions WHERE bet_instance_id = $1 ORDER BY user_id', [BET])).map(r => r.answer);
    const counts = who => as(who, 'SELECT * FROM bet_pick_counts($1)', [LEAGUE]);
    beforeEach(async () => {
      // Ana is the league admin: also for her the answers stay closed.
      for (const [id, role] of [[ANA, 'commissioner'], [BEN, 'member']]) {
        await query('INSERT INTO league_members (league_id, user_id, role) VALUES ($1, $2, $3)', [LEAGUE, id, role]);
        const { id: squad } = await queryOne("INSERT INTO squads (league_id, user_id, matchday_id) VALUES ($1, $2, '426-r1') RETURNING id", [LEAGUE, id]);
        await query('INSERT INTO bet_submissions (bet_instance_id, user_id, squad_id, answer) VALUES ($1, $2, $3, $4)', [BET, id, squad, id === ANA ? 'England' : 'Brazil']);
      }
      await query(`UPDATE bet_instances SET status = 'open', deadline_at = now() + interval '1 hour' WHERE id = $1`, [BET]);
    });

    it('answers to an open bet are only mine, also for the admin, who sees how many there are', async () => {
      assert.deepEqual(await answers(ANA), ['England']);
      assert.deepEqual(await answers(BEN), ['Brazil']);
      assert.deepEqual(await counts(ANA), [{ bet_instance_id: BET, picks: 2 }]);
      assert.deepEqual(await answers(OUTSIDER), []);
      assert.deepEqual(await counts(OUTSIDER), []);
      assert.deepEqual(await answers(null), []);
    });

    for (const [when, change] of [['the deadline has passed', `deadline_at = now() - interval '1 minute'`], ['the bet is settled', `status = 'resolved'`]]) {
      it(`the league can read all answers once ${when}`, async () => {
        await query(`UPDATE bet_instances SET ${change} WHERE id = $1`, [BET]);
        assert.deepEqual(await answers(BEN), ['England', 'Brazil']);
        assert.deepEqual(await answers(OUTSIDER), []);
      });
    }
  });
});
