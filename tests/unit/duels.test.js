/** Head-to-head: the calendar is fair, and it can be made again without losing results. */
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getClient, closeClient, beginTx, rollbackTx, callRpc, query, queryOne } from './helpers.js';

const LEAGUE = 'bbbbbbbb-0000-4000-b000-000000000001'; // seed.sql
const person = (n) => `99999999-0000-4000-9000-00000000000${n}`;

describe('duels', () => {
  let admin;

  before(async () => { await getClient(); });
  after(async () => { await closeClient(); });
  beforeEach(async () => {
    await beginTx();
    ({ created_by: admin } = await queryOne('SELECT created_by FROM leagues WHERE id = $1', [LEAGUE]));
  });
  afterEach(async () => { await rollbackTx(); });

  /** A league of this many people and rounds, with its calendar made by the league admin. */
  async function calendar(people, rounds) {
    await query('DELETE FROM league_members WHERE league_id = $1', [LEAGUE]);
    for (let n = 1; n <= people; n++) {
      await query('INSERT INTO auth.users (id, email) VALUES ($1, $2)', [person(n), `test_${n}@clubhouse.test`]);
      await query('INSERT INTO users (id, username) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING', [person(n), `TEST_${n}`]);
      await query(`INSERT INTO league_members (league_id, user_id, role) VALUES ($1, $2, 'member')`, [LEAGUE, person(n)]);
    }
    for (let r = 2; r <= rounds; r++) {
      await query(`INSERT INTO fixtures (id, tournament_id, matchday_id, round_number, home_team, away_team, kickoff_at, competition, status)
        VALUES ($1, 'TEST_429', $2, $3, 'England', 'France', now() + $4::interval, 'Test World Cup 2026', 'scheduled')`,
      [`test-duel-${r}`, `TEST_429-r${r}`, r, `${r} weeks`]);
    }
    return make();
  }
  const make = async () => {
    await callRpc('generate_h2h_schedule', { p_league_id: LEAGUE, p_start_matchday_id: 'TEST_429-r1' }, { actingUserId: admin });
    return query('SELECT * FROM h2h_schedule WHERE league_id = $1 ORDER BY matchday_id', [LEAGUE]);
  };
  const pairs = (duels) => duels.filter((d) => !d.is_bye).map((d) => [d.home_user_id, d.away_user_id].sort().join());
  const inRound = (duels, r) => duels.filter((d) => d.matchday_id === `TEST_429-r${r}`).flatMap((d) => (d.is_bye ? [d.bye_user_id] : [d.home_user_id, d.away_user_id]));

  it('everybody meets everybody once before anyone meets again', async () => {
    const duels = await calendar(4, 6);
    for (const [from, to] of [[1, 3], [4, 6]]) {
      const cycle = duels.filter((d) => { const r = Number(d.matchday_id.split('-r')[1]); return r >= from && r <= to; });
      assert.equal(cycle.length, 6);
      assert.equal(new Set(pairs(cycle)).size, 6);
    }
    for (let r = 1; r <= 6; r++) assert.equal(new Set(inRound(duels, r)).size, 4, `round ${r}: everyone plays once`);
  });

  it('with an odd number, one rests each round, and everyone rests equally often', async () => {
    const duels = await calendar(5, 5);
    assert.equal(new Set(pairs(duels)).size, 10);
    assert.equal(new Set(duels.filter((d) => d.is_bye).map((d) => d.bye_user_id)).size, 5);
    for (let r = 1; r <= 5; r++) assert.equal(new Set(inRound(duels, r)).size, 5, `round ${r}: everyone plays or rests`);
  });

  it('making the calendar again keeps the duels already decided, and adds no second one', async () => {
    const [first] = (await calendar(2, 3)).filter((d) => d.matchday_id === 'TEST_429-r1');
    await query('UPDATE h2h_schedule SET resolved_at = now(), home_h2h_pts = 5, away_h2h_pts = 0 WHERE id = $1', [first.id]);
    const again = await make();
    assert.ok(again.some((d) => d.id === first.id && d.home_h2h_pts === 5), 'the result is kept');
    assert.equal(again.length, 3, 'one duel a round');
  });
});
