// The tennis season total: every Grand Slam, the best four Masters and the ATP Finals.
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getClient, closeClient, beginTx, rollbackTx, query, queryOne } from './helpers.js';
import { droppedMasters } from '../../src/lib/tennis/tennis-data.js';

const A = 'aaaaaaaa-0000-4000-a000-000000000001';
const B = 'aaaaaaaa-0000-4000-a000-000000000002';
const YEAR = 2099;
let box;

// scores: [type, points] in the order they were played
async function play(user, scores) {
  const rows = [];
  for (const [type, points] of scores) {
    const { id } = await queryOne(`
      INSERT INTO tennis_tournaments (season_year, name, tournament_type, surface, start_date, end_date, status, sort_order)
      VALUES ($1, 'TEST_' || gen_random_uuid(), $2, 'hard', CURRENT_DATE - 7, CURRENT_DATE, 'completed', 1) RETURNING id`, [YEAR, type]);
    await query('INSERT INTO tennis_tournament_scores (user_id, tournament_id, total_points) VALUES ($1, $2, $3)', [user, id, points]);
    rows.push({ id, type, points });
  }
  return rows;
}

async function table() {
  await query("SELECT set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)", [JSON.stringify({ sub: A, role: 'authenticated' }), A]);
  return query('SELECT * FROM get_player_box_leaderboard($1, $2)', [box, YEAR]);
}

describe('the tennis season total', () => {
  before(async () => { await getClient(); });
  after(async () => { await closeClient(); });
  beforeEach(async () => {
    await beginTx();
    await query('INSERT INTO tennis_seasons (year) VALUES ($1)', [YEAR]);
    box = (await queryOne("INSERT INTO player_boxes (name, created_by, season_year, invite_code, circle_id) SELECT 'TEST_Box', $1, $2, 'TSTBOX', circle_id FROM leagues LIMIT 1 RETURNING id", [A, YEAR])).id;
    await query('INSERT INTO player_box_members (player_box_id, user_id) VALUES ($1, $2), ($1, $3) ON CONFLICT DO NOTHING', [box, A, B]);
  });
  afterEach(async () => { await rollbackTx(); });

  it('leaves out only the Masters beyond the best four, like the screens say', async () => {
    const scores = await play(A, [
      ['grand_slam', 5], ['masters_1000', 40], ['masters_1000', 10], ['masters_1000', 30],
      ['masters_1000', 20], ['masters_1000', 50], ['masters_1000', 15], ['atp_finals', 3],
    ]);
    const mine = (await table()).find(p => p.user_id === A);
    assert.equal(mine.total_points, 5 + 40 + 30 + 20 + 50 + 3);
    assert.equal(mine.worst_dropped, 10 + 15);
    const struck = droppedMasters(scores);
    const shown = scores.filter(s => !struck.has(s.id)).reduce((sum, s) => sum + s.points, 0);
    assert.equal(mine.total_points, shown, 'the total is the sum of the scores that are not struck through');
  });

  it('keeps the only score of somebody who joined late', async () => {
    await play(A, [['grand_slam', 9], ['masters_1000', 8], ['masters_1000', 7], ['masters_1000', 6], ['masters_1000', 5]]);
    await play(B, [['grand_slam', 49]]);
    const rows = await table();
    assert.deepEqual(rows.map(p => [p.user_id, p.total_points, p.rank]), [[B, 49, 1], [A, 35, 2]]);
  });
});
