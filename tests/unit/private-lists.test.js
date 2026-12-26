/**
 * Draft lists, wishlists and F1 picks stay private until the draft or the race (migration 329)
 *
 * Reads the tables the way the app does: as a signed-in person, under the access rules.
 * schema.sql predates the migration, so each test applies it in its own transaction.
 */
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getClient, closeClient, beginTx, rollbackTx, query, queryOne } from './helpers.js';

const MIGRATION = readFileSync('supabase/migrations/329_private_lists_and_picks.sql', 'utf8');
const LEAGUE = 'bbbbbbbb-0000-4000-b000-000000000001'; // seed.sql
const [ANA, BEN, OUTSIDER] = ['a1', 'b1', 'c1'].map(end => `99999999-0000-4000-9000-0000000000${end}`);
const SEASON = 2099;

/** Runs a query as someone, or as a visitor when nobody is given, then becomes the owner again. */
async function as(person, sql, params) {
  await query(`SELECT set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`,
    [person ?? '', JSON.stringify(person ? { sub: person, role: 'authenticated' } : { role: 'anon' })]);
  await query(`SET LOCAL ROLE ${person ? 'authenticated' : 'anon'}`);
  try { return await query(sql, params); } finally { await query('RESET ROLE'); }
}
const owners = async (person, table) => (await as(person, `SELECT user_id FROM ${table} ORDER BY user_id`)).map(r => r.user_id);

describe('private until the draft or the race', () => {
  before(getClient);
  after(closeClient);
  beforeEach(async () => {
    await beginTx();
    await query(MIGRATION);
    for (const [id, name] of [[ANA, 'TEST_Ana'], [BEN, 'TEST_Ben'], [OUTSIDER, 'TEST_Out']]) {
      await query('INSERT INTO auth.users (id, email) VALUES ($1, $2)', [id, `${name.toLowerCase()}@clubhouse.test`]);
      await query('INSERT INTO users (id, username) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET username = excluded.username', [id, name]);
    }
    for (const id of [ANA, BEN]) await query('INSERT INTO league_members (league_id, user_id) VALUES ($1, $2)', [LEAGUE, id]);
    // Nothing but these two people's rows, so each test can compare the full list.
    for (const table of ['draft_submissions', 'wishlist_draft_submissions', 'f1_bets_race', 'f1_bets_year']) await query(`DELETE FROM ${table}`);
  });
  afterEach(rollbackTx);

  for (const [what, table, add] of [
    ['draft list', 'draft_submissions', `INSERT INTO draft_submissions (league_id, user_id, player_ids, status) VALUES ('${LEAGUE}', $1, '{p1}', 'pending')`],
    ['wishlist', 'wishlist_draft_submissions', `INSERT INTO wishlist_draft_submissions (league_id, user_id, round_number, target_ids, status) VALUES ('${LEAGUE}', $1, 1, '{p1}', 'pending')`],
  ]) {
    it(`a ${what} is only mine until the draft runs, then the league can read it`, async () => {
      for (const id of [ANA, BEN]) await query(add, [id]);
      assert.deepEqual(await owners(ANA, table), [ANA]);
      assert.deepEqual(await owners(OUTSIDER, table), []);
      assert.deepEqual(await owners(null, table), []);

      await query(`UPDATE ${table} SET status = 'processed'`);
      assert.deepEqual(await owners(ANA, table), [ANA, BEN]);
      assert.deepEqual(await owners(OUTSIDER, table), []);
      assert.deepEqual(await owners(null, table), []);
    });
  }

  it('members can see who sent a list, but not what is on it; outsiders see nothing', async () => {
    await query(`INSERT INTO draft_submissions (league_id, user_id, player_ids, status, submitted_at) VALUES ('${LEAGUE}', '${BEN}', '{p1}', 'pending', now())`);
    await query(`INSERT INTO wishlist_draft_submissions (league_id, user_id, round_number, target_ids) VALUES ('${LEAGUE}', '${BEN}', 3, '{p1}')`);
    const sent = await as(ANA, 'SELECT * FROM who_sent_draft_lists($1) ORDER BY kind', [LEAGUE]);
    assert.deepEqual(sent.map(r => [r.kind, r.user_id, r.round_number, Boolean(r.submitted_at)]), [['draft', BEN, null, true], ['wishlist', BEN, 3, true]]);
    assert.deepEqual(Object.keys(sent[0]).sort(), ['kind', 'phase', 'round_number', 'submitted_at', 'user_id']);
    assert.deepEqual(await as(OUTSIDER, 'SELECT * FROM who_sent_draft_lists($1)', [LEAGUE]), []);
  });

  it('I can still save and change my own draft list', async () => {
    const save = list => as(ANA, `INSERT INTO draft_submissions (league_id, user_id, phase, player_ids, status) VALUES ('${LEAGUE}', '${ANA}', 'group', $1, 'pending')
      ON CONFLICT (league_id, user_id, phase) DO UPDATE SET player_ids = excluded.player_ids RETURNING player_ids`, [list]);
    await save(['p1']);
    assert.deepEqual((await save(['p2', 'p1']))[0].player_ids, ['p2', 'p1']);
  });

  it('race picks open to others 5 minutes before the race, and close again if an admin reopens them', async () => {
    const race = (round, start) => query(`INSERT INTO f1_races (season, round_number, gp_name, circuit, race_date, race_at) VALUES (${SEASON}, ${round}, 'TEST', 'TEST', now()::date, now() + $1::interval)`, [start]);
    await race(1, '6 minutes');
    await race(2, '4 minutes');
    for (const round of [1, 2]) for (const id of [ANA, BEN]) await query(`INSERT INTO f1_bets_race (user_id, season, round_number, p1, p2, p3, dnf_driver, team_most_points) VALUES ($1, ${SEASON}, ${round}, 'VER', 'NOR', 'LEC', 'ALO', 'McLaren')`, [id]);
    const seen = async who => (await as(who, 'SELECT round_number, user_id FROM f1_bets_race ORDER BY 1, 2')).map(r => `${r.round_number} ${r.user_id === ANA ? 'Ana' : 'Ben'}`);
    assert.deepEqual(await seen(ANA), ['1 Ana', '2 Ana', '2 Ben']);
    assert.deepEqual(await seen(null), []);

    await query(`UPDATE f1_races SET is_manual_unlock = true WHERE season = ${SEASON}`);
    assert.deepEqual(await seen(ANA), ['1 Ana', '2 Ana']);
    await query(`UPDATE f1_races SET is_scored = true WHERE season = ${SEASON} AND round_number = 2`);
    assert.deepEqual(await seen(ANA), ['1 Ana', '2 Ana', '2 Ben']);
  });

  it('season bets open to others once the admin locks them', async () => {
    for (const id of [ANA, BEN]) await query(`INSERT INTO f1_bets_year (user_id, season, driver_champion) VALUES ($1, ${SEASON}, 'VER')`, [id]);
    await query(`INSERT INTO f1_year_results (season, is_bets_locked) VALUES (${SEASON}, false)`);
    assert.deepEqual(await owners(ANA, 'f1_bets_year'), [ANA]);
    await query(`UPDATE f1_year_results SET is_bets_locked = true WHERE season = ${SEASON}`);
    assert.deepEqual(await owners(ANA, 'f1_bets_year'), [ANA, BEN]);
    assert.equal((await queryOne('SELECT count(*)::int AS n FROM f1_bets_year')).n, 2);
  });
});
