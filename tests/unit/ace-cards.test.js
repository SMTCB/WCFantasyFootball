// The four Ace Cards of a season come with joining a tennis group.
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getClient, closeClient, beginTx, rollbackTx, callRpc, query, queryOne } from './helpers.js';

const ANA = 'aaaaaaaa-0000-4000-a000-000000000001';
const BEN = 'aaaaaaaa-0000-4000-a000-000000000002';
const YEAR = 2031;
const cards = async user => (await query('SELECT card_type, used_tournament_id FROM tennis_ace_cards WHERE user_id = $1 AND season_year = $2 ORDER BY 1', [user, YEAR]));
let club;
const makeBox = (name, year = YEAR) => callRpc('create_player_box', { p_name: name, p_season_year: year, p_circle_id: club }, { actingUserId: ANA });
const codeOf = async name => (await queryOne('SELECT invite_code FROM player_boxes WHERE name = $1', [name])).invite_code;

describe('ace cards', () => {
  before(getClient);
  after(closeClient);
  beforeEach(async () => {
    await beginTx();
    await query('INSERT INTO tennis_seasons (year) VALUES ($1) ON CONFLICT DO NOTHING', [YEAR]);
    club = (await queryOne("INSERT INTO circles (name, created_by) VALUES ('TEST_Club', $1) RETURNING id", [ANA])).id;
    for (const person of [ANA, BEN]) await query("INSERT INTO circle_members (circle_id, user_id, role) VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING", [club, person]);
  });
  afterEach(rollbackTx);

  it('whoever makes or joins a tennis group gets one of each', async () => {
    await makeBox('TEST_Box one');
    await callRpc('join_player_box_by_code', { p_invite_code: await codeOf('TEST_Box one') }, { actingUserId: BEN });
    const four = ['dark_horse_insurance', 'safety_net', 'surface_specialist', 'underdog_boost'];
    for (const person of [ANA, BEN]) assert.deepEqual((await cards(person)).map(c => c.card_type), four);
  });

  it('a group for a season that is not set up yet can still be made', async () => {
    await makeBox('TEST_Box later', 2044);
    assert.equal((await queryOne("SELECT count(*)::int n FROM player_box_members m JOIN player_boxes b ON b.id = m.player_box_id WHERE b.name = 'TEST_Box later'")).n, 1);
  });

  it('a second group in the same season gives no new cards and does not free a used one', async () => {
    await makeBox('TEST_Box one');
    const { id } = await queryOne(`INSERT INTO tennis_tournaments (season_year, name, tournament_type, surface, start_date, end_date, status, sort_order)
      VALUES ($1, 'TEST_Open', 'grand_slam', 'hard', CURRENT_DATE, CURRENT_DATE, 'completed', 1) RETURNING id`, [YEAR]);
    await query("UPDATE tennis_ace_cards SET used_tournament_id = $1 WHERE user_id = $2 AND season_year = $3 AND card_type = 'safety_net'", [id, ANA, YEAR]);
    await makeBox('TEST_Box two');
    const now = await cards(ANA);
    assert.equal(now.length, 4);
    assert.deepEqual(now.filter(c => c.used_tournament_id).map(c => c.card_type), ['safety_net']);
  });
});
