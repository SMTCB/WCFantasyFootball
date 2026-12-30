// Formula 1 and tennis groups play one season each, whatever the year is.
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getClient, closeClient, beginTx, rollbackTx, callRpc, query, queryOne } from './helpers.js';

const ANA = 'aaaaaaaa-0000-4000-a000-000000000001';
const BEN = 'aaaaaaaa-0000-4000-a000-000000000002';
const current = async sport => (await queryOne('SELECT current_season($1) y', [sport])).y;
const f1Season = (year, starts, ends) => query(`INSERT INTO f1_seasons (season, starts_at, ends_at) VALUES ($1, now() + $2::interval, now() + $3::interval)
  ON CONFLICT (season) DO UPDATE SET starts_at = EXCLUDED.starts_at, ends_at = EXCLUDED.ends_at`, [year, starts, ends]);
const tennisTournament = async (year, ends, status) => {
  await query('INSERT INTO tennis_seasons (year) VALUES ($1) ON CONFLICT DO NOTHING', [year]);
  return (await queryOne(`INSERT INTO tennis_tournaments (season_year, name, tournament_type, surface, start_date, end_date, status, sort_order)
    VALUES ($1, 'TEST_Open ' || gen_random_uuid(), 'grand_slam', 'hard', CURRENT_DATE + $2::int - 7, CURRENT_DATE + $2::int, $3, 1) RETURNING id`, [year, ends, status])).id;
};
let club;

describe('seasons', () => {
  before(getClient);
  after(closeClient);
  beforeEach(async () => {
    await beginTx();
    for (const t of ['f1_seasons', 'tennis_tournament_scores', 'tennis_tournaments']) await query(`DELETE FROM ${t}`);
    await query("INSERT INTO sports (slug, name, game_model, provider) VALUES ('f1', 'Formula 1', 'prediction', 'manual') ON CONFLICT DO NOTHING");
    club = (await queryOne("INSERT INTO circles (name, created_by) VALUES ('TEST_Club', $1) RETURNING id", [ANA])).id;
    await query("INSERT INTO circle_members (circle_id, user_id, role) VALUES ($1, $2, 'owner') ON CONFLICT DO NOTHING", [club, ANA]);
  });
  afterEach(rollbackTx);

  it('the season is the one being played, then the next one that is planned, else the last', async () => {
    assert.equal(await current('f1'), null);
    await f1Season(2031, '-300 days', '10 days');
    await f1Season(2032, '100 days', '400 days');
    assert.equal(await current('f1'), 2031, 'still being played');
    await f1Season(2031, '-300 days', '-1 day');
    assert.equal(await current('f1'), 2032, 'the next one is planned');
    await query('DELETE FROM f1_seasons WHERE season = 2032');
    assert.equal(await current('f1'), 2031, 'nothing planned yet');

    await tennisTournament(2031, -1, 'completed');
    assert.equal(await current('tennis'), 2031);
    await tennisTournament(2032, 30, 'upcoming');
    assert.equal(await current('tennis'), 2032);
  });

  it('a new Formula 1 group plays the current season, and its table counts only that one', async () => {
    const make = async name => (await callRpc('create_paddock', { p_name: name, p_circle_id: club }, { actingUserId: ANA }));
    const total = async id => Number((await queryOne('SELECT total_points t FROM get_paddock_leaderboard($1)', [id])).t);
    await f1Season(2031, '-300 days', '10 days');
    const old = await make('TEST_31');
    await f1Season(2031, '-300 days', '-1 day');
    await f1Season(2032, '-1 day', '300 days');
    const next = await make('TEST_32');
    await query("INSERT INTO f1_scores (user_id, season, round_number, score_type, total_points) VALUES ($1, 2031, 1, 'race', 40), ($1, 2032, 1, 'race', 7)", [ANA]);
    assert.deepEqual([await total(old), await total(next)], [40, 7]);
  });

  it('a Formula 1 group counts everyone in it, not only the person asking', async () => {
    await f1Season(2031, '-300 days', '10 days');
    const id = await callRpc('create_paddock', { p_name: 'TEST_31', p_circle_id: club }, { actingUserId: ANA });
    await query("INSERT INTO paddock_members (paddock_id, user_id, role) VALUES ($1, $2, 'member')", [id, BEN]);
    await query("SELECT set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)", [BEN, JSON.stringify({ sub: BEN })]);
    assert.equal(Number((await queryOne('SELECT member_count n FROM get_my_paddocks() WHERE paddock_id = $1', [id])).n), 2);
  });

  it('the same for tennis', async () => {
    const make = async () => (await callRpc('create_player_box', { p_name: 'TEST_Box', p_circle_id: club }, { actingUserId: ANA })).player_box_id;
    const as = async (sql, params) => {
      await query("SELECT set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)", [ANA, JSON.stringify({ sub: ANA, role: 'authenticated' })]);
      return query(sql, params);
    };
    const first = await tennisTournament(2031, 0, 'completed');
    const old = await make();
    await query("UPDATE tennis_tournaments SET end_date = CURRENT_DATE - 1 WHERE id = $1", [first]);
    const second = await tennisTournament(2032, 30, 'completed');
    const next = await make();
    await query('INSERT INTO tennis_tournament_scores (user_id, tournament_id, total_points) VALUES ($1, $2, 40), ($1, $3, 7)', [ANA, first, second]);
    for (const [box, tournament, points] of [[old, first, 40], [next, second, 7]]) {
      assert.equal((await as('SELECT total_points FROM get_player_box_leaderboard($1)', [box]))[0].total_points, points);
      assert.deepEqual((await as('SELECT tournament_id FROM get_tennis_season_summary($1)', [box])).map(r => r.tournament_id), [tournament]);
    }
    assert.deepEqual((await as('SELECT tournament_id FROM get_tennis_tournament_list()')).map(r => r.tournament_id), [second]);
  });

  it('a pick without a season is refused, not filed under 2026', async () => {
    await assert.rejects(query("INSERT INTO f1_bets_race (user_id, round_number, p1, p2, p3) VALUES ($1, 1, 'A', 'B', 'C')", [ANA]), /null value in column "season"/);
  });

  it('a member of the Clubhouse can join its groups without a code, once, and nobody else can', async () => {
    await f1Season(2031, '-300 days', '10 days');
    await tennisTournament(2031, 30, 'upcoming');
    const f1 = await callRpc('create_paddock', { p_name: 'TEST_31', p_circle_id: club }, { actingUserId: ANA });
    const tennis = (await callRpc('create_player_box', { p_name: 'TEST_31', p_circle_id: club }, { actingUserId: ANA })).player_box_id;
    const elsewhere = (await queryOne("INSERT INTO circles (name, created_by) VALUES ('TEST_Other', $1) RETURNING id", [BEN])).id;
    await query("INSERT INTO circle_members (circle_id, user_id, role) VALUES ($1, $2, 'owner') ON CONFLICT DO NOTHING", [elsewhere, BEN]);
    const members = async () => [
      (await query('SELECT user_id FROM paddock_members WHERE paddock_id = $1', [f1])).length,
      (await query('SELECT user_id FROM player_box_members WHERE player_box_id = $1', [tennis])).length,
    ];
    const join = (sport, id, circle = club) => callRpc('join_clubhouse_group', { p_circle_id: circle, p_sport: sport, p_group_id: id }, { actingUserId: BEN });
    // A refusal ends the transaction, so each one gets a point to go back to.
    const refused = async (sport, id, circle, why) => {
      await query('SAVEPOINT refusal');
      await assert.rejects(join(sport, id, circle), why);
      await query('ROLLBACK TO refusal');
    };

    await refused('tennis', tennis, club, /NOT_MEMBER/);
    await refused('f1', f1, club, /NOT_MEMBER/);
    await refused('f1', f1, elsewhere, /GROUP_NOT_FOUND/); // through a Clubhouse of my own
    await query("INSERT INTO circle_members (circle_id, user_id, role) VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING", [club, BEN]);
    await refused('f1', tennis, club, /GROUP_NOT_FOUND/);
    for (let i = 0; i < 2; i++) { await join('tennis', tennis); await join('f1', f1); }
    assert.deepEqual(await members(), [2, 2]);
    assert.equal((await queryOne('SELECT role FROM paddock_members WHERE paddock_id = $1 AND user_id = $2', [f1, BEN])).role, 'member');

    await query('DELETE FROM paddock_members WHERE user_id = $1', [BEN]);
    await query('DELETE FROM player_box_members WHERE user_id = $1', [BEN]);
    await query('UPDATE player_boxes SET archived = true WHERE id = $1', [tennis]);
    await refused('tennis', tennis, club, /GROUP_OVER/);
    await f1Season(2031, '-300 days', '-1 day');
    await f1Season(2032, '-1 day', '300 days');
    await refused('f1', f1, club, /GROUP_OVER/);
    assert.deepEqual(await members(), [1, 1]);
  });
});
