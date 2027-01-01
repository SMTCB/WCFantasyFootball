/** Who scores most this round: everybody in with their own team, settled by the app. */
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getClient, closeClient, beginTx, rollbackTx, callRpc, query, queryOne } from './helpers.js';

const ANA = 'aaaaaaaa-0000-4000-a000-000000000001';
const BEN = 'aaaaaaaa-0000-4000-a000-000000000002';
const OWNER = 'aaaaaaaa-0000-4000-a000-000000000099';
const CIRCLE = 'ffffffff-0000-4000-f000-000000000001';
const LEAGUE = 'bbbbbbbb-0000-4000-b000-000000000001';
const SQUAD = { [ANA]: 'cccccccc-0000-4000-c000-000000000001', [BEN]: 'cccccccc-0000-4000-c000-000000000002' };
const ROUND = 'TEST_429-r1';

describe('who scores most this round', () => {
  let had;
  before(async () => { await getClient(); });
  after(async () => { await closeClient(); });
  beforeEach(async () => {
    await beginTx();
    await query(`INSERT INTO clubhouse_channels (circle_id, name, is_default, created_by) VALUES ($1, 'TEST_Room', true, $2)`, [CIRCLE, OWNER]);
    await query('INSERT INTO p2p_bet_circles (circle_id) VALUES ($1)', [CIRCLE]);
    await query('ALTER TABLE fantasy_points DROP CONSTRAINT IF EXISTS fantasy_points_matchday_id_format');
    had = await coins();
  });
  afterEach(async () => { await rollbackTx(); });

  const call = (user, fn, params) => callRpc(fn, params, { actingUserId: user });
  const put = (more = {}, user = ANA) => call(user, 'put_round_p2p_bet', { p_circle_id: CIRCLE, p_league_id: LEAGUE, ...more });
  const join = (user, bet) => call(user, 'join_p2p_bet', { p_bet_id: bet });
  const seen = async (user, bet) => (await call(user, 'get_clubhouse_bets', { p_circle_id: CIRCLE })).find((b) => b.id === bet);
  const nightly = (fn = 'settle_round_p2p_bets') => call(null, fn);
  async function coins() {
    return Object.fromEntries((await query('SELECT user_id, balance, escrow FROM coin_wallets')).map((w) => [w.user_id, w]));
  }
  /** What each person won or lost, with nothing set aside any more. */
  async function result() {
    const now = await coins();
    for (const user of [ANA, BEN, OWNER]) assert.equal(now[user].escrow, had[user].escrow);
    return [ANA, BEN, OWNER].map((u) => now[u].balance - had[u].balance);
  }
  const refused = async (work, why) => {
    await query('SAVEPOINT s');
    await assert.rejects(work(), why);
    await query('ROLLBACK TO s');
  };
  /** Nobody is signed in: what follows is the app itself. */
  const server = () => query(`SELECT set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true)`);
  /** The round starts, and maybe ends with these points. */
  const starts = async (bet, daysAgo = 1) => {
    await server();
    await query(`UPDATE p2p_bets SET starts_at = now() - interval '60 days', ends_at = now() - make_interval(days => $2) WHERE id = $1`, [bet, daysAgo]);
  };
  const ends = async (ana, ben) => {
    await query('INSERT INTO fantasy_points (squad_id, matchday_id, player_id, total) VALUES ($1, $3, NULL, $4), ($2, $3, NULL, $5)', [SQUAD[ANA], SQUAD[BEN], ROUND, ana, ben]);
    await query(`INSERT INTO gazette_entries (league_id, entry_type, full_data) VALUES ($1, 'activity', jsonb_build_object('matchday_id', $2::text))`, [LEAGUE, ROUND]);
  };
  const room = async () => (await query('SELECT content FROM clubhouse_messages ORDER BY created_at, id')).map((m) => m.content);

  it('one tap makes it, for the next round, and who makes it is in it', async () => {
    const [round] = await query('SELECT * FROM get_p2p_rounds($1)', [CIRCLE]).catch(() => []);
    assert.equal(round, undefined, 'somebody who is not signed in sees no rounds');
    const bet = await seen(ANA, await put());
    assert.match(bet.question, /^Who scores most in GW1\? TEST_Classic_League$/);
    assert.deepEqual([bet.stake_coins, bet.matchday_id, bet.target_mode, bet.is_participant], [50, ROUND, 'whole_clubhouse', true]);
    const { at } = await queryOne(`SELECT LEAST((SELECT deadline_at FROM matchday_deadlines WHERE matchday_id = $1), (SELECT min(kickoff_at) FROM fixtures WHERE matchday_id = $1)) AS at`, [ROUND]);
    assert.equal(new Date(bet.ends_at).getTime(), new Date(at).getTime(), 'it closes when the round starts');
  });

  it('the highest score gets the whole pot, and everybody reads the points', async () => {
    const bet = await put();
    await join(BEN, bet); await join(OWNER, bet);
    await starts(bet);
    await nightly();
    assert.equal((await seen(ANA, bet)).status, 'closed', 'it waits until the round is settled');
    await ends(41, 60.5);
    await nightly();
    assert.deepEqual(await result(), [-50, 100, -50]);
    const done = await seen(BEN, bet);
    assert.deepEqual([done.status, done.i_was_right, done.people.map((p) => Number(p.points))], ['resolved', true, [60.5, 41, 0]]);
    assert.ok((await room()).some((m) => /^🏆 .+ scored most with 60\.5 points: Who scores most/.test(m)), (await room()).join('\n'));
    await nightly();
    assert.deepEqual(await result(), [-50, 100, -50], 'it pays once');
  });

  it('level at the top share it', async () => {
    const bet = await put({ p_stake_coins: 20 });
    await join(BEN, bet); await join(OWNER, bet);
    await starts(bet); await ends(50, 50);
    await nightly();
    assert.deepEqual(await result(), [10, 10, -20]);
  });

  it('with nobody else in it, or a round that never ends, the coins come back', async () => {
    const alone = await put();
    await starts(alone); await nightly();
    assert.equal((await seen(ANA, alone)).status, 'cancelled');
    assert.deepEqual(await result(), [0, 0, 0]);

    const bet = await put();
    await join(BEN, bet);
    await starts(bet, 13); await nightly();
    assert.equal((await seen(ANA, bet)).status, 'closed');
    await query(`UPDATE p2p_bets SET updated_at = now() - interval '8 days' WHERE id = $1`, [bet]);
    await nightly('finalize_declared_bets');
    assert.equal((await seen(ANA, bet)).status, 'closed', 'the job for bets that people settle leaves it alone');
    assert.equal((await query(`SELECT 1 FROM clubhouse_notifications WHERE type = 'result_needed'`)).length, 0);
    await starts(bet, 15); await nightly();
    assert.equal((await seen(ANA, bet)).status, 'resolved');
    assert.deepEqual(await result(), [0, 0, 0]);
  });

  it('when the league is gone, the coins come back', async () => {
    const bet = await put();
    await join(BEN, bet);
    await query('DELETE FROM leagues WHERE id = $1', [LEAGUE]); // still signed in, as a league admin is
    assert.equal((await queryOne('SELECT league_id FROM p2p_bets WHERE id = $1', [bet])).league_id, null);
    await starts(bet); await nightly();
    assert.deepEqual([(await seen(ANA, bet)).status, await result()], ['resolved', [0, 0, 0]]);
  });

  it('nobody comes in once the round has started, also when a match was moved forward', async () => {
    const bet = await put();
    await query(`UPDATE matchday_deadlines SET deadline_at = now() - interval '1 minute' WHERE matchday_id = $1`, [ROUND]);
    await refused(() => join(BEN, bet), /ROUND_STARTED/);
    await refused(() => put(), /NO_ROUND_TO_BET_ON/);
    await nightly();
    assert.equal((await seen(ANA, bet)).status, 'cancelled', 'it closes with the round, not at the time of before');
  });

  it('only for who plays in the league, and an answer for somebody else does not count', async () => {
    await query('DELETE FROM league_members WHERE league_id = $1 AND user_id = $2', [LEAGUE, OWNER]);
    const bet = await put();
    assert.deepEqual([(await seen(BEN, bet)).can_take, (await seen(OWNER, bet)).can_take], [true, false]);
    await refused(() => join(OWNER, bet), /NOT_LEAGUE_MEMBER/);
    await refused(() => put({}, OWNER), /NO_ROUND_TO_BET_ON/);
    await call(BEN, 'answer_p2p_bet', { p_bet_id: bet, p_answer_text: 'Somebody else' });
    const { username } = await queryOne('SELECT username FROM users WHERE id = $1', [BEN]);
    assert.equal((await seen(BEN, bet)).my_answer, username);
  });

  it('nobody can close it early, change it or give a result, not even who made it', async () => {
    const bet = await put();
    await refused(() => call(ANA, 'change_p2p_bet', { p_bet_id: bet, p_question: 'TEST_Something else' }), /SETTLED_BY_THE_APP/);
    await join(BEN, bet);
    await refused(() => call(ANA, 'close_p2p_bet', { p_bet_id: bet }), /SETTLED_BY_THE_APP/);
    await starts(bet);
    await refused(() => call(ANA, 'cancel_p2p_bet', { p_bet_id: bet }), /ROUND_STARTED/);
    await nightly();
    await refused(() => call(ANA, 'declare_bet_outcome', { p_bet_id: bet, p_winning_user_ids: [ANA] }), /SETTLED_BY_THE_APP/);
  });

  it('one per round and league, and who made it can still cancel it', async () => {
    const bet = await put();
    await refused(() => put({}, BEN), /ROUND_BET_EXISTS/);
    await call(ANA, 'cancel_p2p_bet', { p_bet_id: bet });
    await put({ p_stake_coins: 0 }, BEN);
    assert.deepEqual(await result(), [0, 0, 0]);
  });

  it('the limits the league admin set for duels hold here too', async () => {
    await query('INSERT INTO p2p_config (league_id, min_stake, max_stake) VALUES ($1, 20, 40)', [LEAGUE]);
    await refused(() => put(), /STAKE_OUTSIDE_LEAGUE_LIMITS/);
    await put({ p_stake_coins: 40 });
    await query('UPDATE p2p_config SET challenges_enabled = false WHERE league_id = $1', [LEAGUE]);
    await refused(() => put(), /NO_ROUND_TO_BET_ON/);
  });

  it('only in Clubhouses that have it, and only the server settles', async () => {
    await refused(() => call(ANA, 'settle_round_p2p_bets', {}), /permission denied|ADMIN_ONLY/);
    await query('DELETE FROM p2p_bet_circles');
    await refused(() => put(), /NO_ROUND_TO_BET_ON/);
  });
});
