/**
 * A person changes their own team only the way the app does (migration 332).
 *
 * Every write goes through the access rules, as the owner of the team: this is what stops
 * someone who skips the app's own screens. schema.sql predates the migration.
 */
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getClient, closeClient, beginTx, rollbackTx, query, queryOne, as } from './helpers.js';

const MIGRATION = readFileSync('supabase/migrations/332_own_team_follows_the_rules.sql', 'utf8');
const ANA = 'aaaaaaaa-0000-4000-a000-000000000001'; // seed.sql
const BEN = 'aaaaaaaa-0000-4000-a000-000000000002';
const TEAM = 'cccccccc-0000-4000-c000-000000000001';
const LEAGUE = 'bbbbbbbb-0000-4000-b000-000000000001';

let xi, bench, team;

const change = (sql, params = []) => as(ANA, `UPDATE squads SET ${sql} WHERE id = '${TEAM}' RETURNING id`, params);
/** A refused write ends the transaction, so it runs inside a savepoint. */
async function refused(attempt, why) {
  await query('SAVEPOINT attempt');
  await assert.rejects(attempt(), why);
  await query('ROLLBACK TO attempt');
}
const swap = (out, inn) => xi.map(p => (p === out ? inn : p));
/** The first player of the line-up has played; the first on the bench too, the second has not. */
async function roundStarts() {
  await query("UPDATE players SET forza_team_id = 'T-played' WHERE id = ANY($1)", [[xi[1], bench[0]]]);
  await query("UPDATE players SET forza_team_id = 'T-later' WHERE id = $1", [bench[1]]);
  const { tournament, round } = await queryOne(`SELECT split_part(matchday_id, '-r', 1) AS tournament, split_part(matchday_id, '-r', 2)::int AS round FROM squads WHERE id = '${TEAM}'`);
  for (const [id, club, status] of [['own-1', 'T-played', 'finished'], ['own-2', 'T-later', 'scheduled']]) {
    await query(`INSERT INTO fixtures (id, tournament_id, round_number, home_team, away_team, home_team_forza_id, away_team_forza_id, status, kickoff_at, competition)
                 VALUES ($1, $2, $3, $4, 'other', $4, 'T-other', $5, now(), 'TEST')`, [id, tournament, round, club, status]);
  }
}

describe('a person and their own team', () => {
  before(async () => { await getClient(); });
  after(async () => { await closeClient(); });
  beforeEach(async () => {
    await beginTx();
    await query(MIGRATION);
    ({ players: xi } = await queryOne(`SELECT players FROM squads WHERE id = '${TEAM}'`));
    bench = (await query('SELECT id FROM players WHERE id <> ALL($1) ORDER BY id LIMIT 2', [xi])).map(p => p.id);
    team = [...xi, ...bench];
    assert.equal(team.length, 13);
    await query(`UPDATE squads SET players = $1, starting_xi = $2, captain_id = NULL WHERE id = '${TEAM}'`, [team, xi]);
    await query("DELETE FROM fixtures WHERE tournament_id = (SELECT split_part(matchday_id, '-r', 1) FROM squads WHERE id = $1)", [TEAM]);
  });
  afterEach(async () => { await rollbackTx(); });

  it('before the round, the line-up and the first captain can be set', async () => {
    assert.equal((await change('starting_xi = $1, captain_id = $2', [swap(xi[1], bench[0]), xi[3]])).length, 1);
  });

  it('transfer counts, locks, chips and money are never theirs to set', async () => {
    for (const sql of ["penalty_transfers = '{\"x\": 0}'", 'initial_build_complete = NOT initial_build_complete', "lineup_locks = '{\"x\": []}'",
      'is_triple_captain = NOT is_triple_captain', 'is_wildcard = NOT is_wildcard', 'budget_remaining = 999', "round_transfers = '{\"x\": 0}'", 'locked_at = now()']) {
      await refused(() => change(sql), /protected squad columns/);
    }
  });

  it('once the round has started, nobody comes in whose match has started', async () => {
    await query(`UPDATE squads SET starting_xi = $1 WHERE id = '${TEAM}'`, [xi.slice(0, 10)]); // a starter was sold
    await roundStarts();
    await refused(() => change('starting_xi = $1', [[...xi.slice(0, 10), bench[0]]]), /match has started/);
    assert.equal((await change('starting_xi = $1', [[...xi.slice(0, 10), bench[1]]])).length, 1, 'the replacement still has to play');
  });

  it('once the round has started, nobody is taken out except by a substitution', async () => {
    await roundStarts();
    await refused(() => change('starting_xi = $1', [swap(xi[1], bench[1])]), /set_lineup/);
    await refused(() => change('starting_xi = $1', [[...xi, bench[1]]]), /set_lineup/);
    await refused(() => change('starting_xi = NULL'), /set_lineup/);
    const sub = (await as(ANA, `SELECT set_lineup('${TEAM}', $1, $2) AS r`, [xi[1], bench[1]]))[0].r;
    assert.notEqual(sub.code, 'UNAUTHORIZED');
  });

  it('once the round has started, the first captain can only be the one the app proposes', async () => {
    await roundStarts();
    await refused(() => change('captain_id = $1', [xi[1]]), /set_captain/);
    await refused(() => change('players = $1', [[xi[1], xi[0], ...team.slice(2)]]), /order of the team/);
    assert.equal((await change('captain_id = $1', [team[0]])).length, 1);
  });

  it('a team cannot be thrown away or made by hand, to start again with free transfers', async () => {
    assert.deepEqual(await as(ANA, `DELETE FROM squads WHERE id = '${TEAM}' RETURNING id`), []);
    await refused(() => as(ANA, `INSERT INTO squads (league_id, user_id, matchday_id) VALUES ('${LEAGUE}', '${ANA}', '429-r99')`), /protected squad columns|row-level security/);
  });

  it('players kept for the knockout phase are only mine, and only sent through the app', async () => {
    await query('INSERT INTO knockout_keep_submissions (league_id, user_id, player_ids) VALUES ($1, $2, $3)', [LEAGUE, ANA, team.slice(0, 2)]);
    const read = 'SELECT user_id FROM knockout_keep_submissions';
    assert.equal((await as(ANA, read)).length, 1);
    assert.equal((await as(BEN, read)).length, 0);
    assert.deepEqual(await as(ANA, "UPDATE knockout_keep_submissions SET player_ids = '{}' RETURNING id"), []);
    await refused(() => as(BEN, `INSERT INTO knockout_keep_submissions (league_id, user_id, player_ids) VALUES ('${LEAGUE}', '${BEN}', '{}')`), /row-level security/);
  });
});
