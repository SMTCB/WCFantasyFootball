// Formula 1 season bets get their points by themselves when a result is saved.
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getClient, closeClient, beginTx, rollbackTx, query, queryOne } from './helpers.js';
import { SEASON_BETS, seasonBetPoints } from '../../src/lib/f1/season-bets.js';

const A = 'aaaaaaaa-0000-4000-a000-000000000001';
const B = 'aaaaaaaa-0000-4000-a000-000000000002';
const YEAR = 2099;

const bet = (user, picks) => {
  const keys = Object.keys(picks);
  return query(`INSERT INTO f1_bets_year (user_id, season, ${keys.join(', ')}) VALUES ($1, $2, ${keys.map((_, i) => `$${i + 3}`).join(', ')})`,
    [user, YEAR, ...Object.values(picks)]);
};
const save = (results, locked = true) => {
  const keys = Object.keys(results);
  return query(`UPDATE f1_year_results SET is_bets_locked = $2${keys.map((k, i) => `, ${k} = $${i + 3}`).join('')} WHERE season = $1`, [YEAR, locked, ...Object.values(results)]);
};
const points = async user => (await query("SELECT total_points, breakdown FROM f1_scores WHERE user_id = $1 AND season = $2 AND score_type = 'year'", [user, YEAR]));

describe('Formula 1 season bets', () => {
  before(async () => { await getClient(); });
  after(async () => { await closeClient(); });
  beforeEach(async () => {
    await beginTx();
    await query("INSERT INTO f1_seasons (season, starts_at, ends_at) VALUES ($1, now(), now() + interval '1 year') ON CONFLICT DO NOTHING", [YEAR]);
    await query('INSERT INTO f1_year_results (season) VALUES ($1)', [YEAR]);
  });
  afterEach(async () => { await rollbackTx(); });

  it('pays every question what the screen says', async () => {
    const all = Object.fromEntries(SEASON_BETS.map(b => [b.key, `TEST_${b.key}`]));
    await bet(A, all);
    for (const question of SEASON_BETS) {
      await save({ ...Object.fromEntries(SEASON_BETS.map(b => [b.key, null])), [question.key]: all[question.key] });
      assert.equal((await points(A))[0].total_points, question.points, question.label);
    }
    await save(all);
    assert.equal((await points(A))[0].total_points, 1200);
  });

  it('either name is right when the result is a tie', async () => {
    await bet(A, { most_dnfs_driver: 'Lance Stroll' });
    await bet(B, { most_dnfs_driver: 'Valtteri Bottas', most_poles: 'Max Verstappen' });
    const results = { most_dnfs_driver: 'Lance Stroll,Valtteri Bottas', most_poles: 'George Russell', first_driver_replaced: '' };
    await save(results);
    assert.equal((await points(A))[0].total_points, 100);
    assert.equal((await points(B))[0].total_points, 100);
    const dnfs = SEASON_BETS.find(b => b.key === 'most_dnfs_driver');
    assert.equal(seasonBetPoints(dnfs, 'Valtteri Bottas', results), 100, 'the screen agrees');
    assert.equal(seasonBetPoints(dnfs, 'Max Verstappen', results), 0);
    assert.equal(seasonBetPoints(SEASON_BETS.find(b => b.key === 'first_driver_replaced'), undefined, results), null, 'no result yet');
  });

  it('a corrected result corrects the points, in one row per person', async () => {
    await bet(A, { driver_champion: 'Lando Norris' });
    await save({ driver_champion: 'Lando Norris' });
    await save({ driver_champion: 'Max Verstappen' });
    const rows = await points(A);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].total_points, 0);
  });

  it('gives nothing while people can still change their answers', async () => {
    await bet(A, { driver_champion: 'Lando Norris' });
    await save({ driver_champion: 'Lando Norris' }, false);
    assert.equal((await points(A)).length, 0);
  });

  it('leaves points an admin set by hand alone', async () => {
    await bet(A, { driver_champion: 'Lando Norris' });
    await query("INSERT INTO f1_scores (user_id, season, score_type, total_points, is_override) VALUES ($1, $2, 'year', 7, true)", [A, YEAR]);
    await save({ driver_champion: 'Lando Norris' });
    const rows = await points(A);
    assert.deepEqual(rows.map(r => r.total_points), [7]);
  });
});
