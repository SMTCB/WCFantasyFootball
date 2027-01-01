/**
 * The guard for the leagues, while the bets between friends are rebuilt.
 *
 * It plays every kind of bet between friends, step by step, and after each step compares every table
 * of the database with what it was. Only the tables in MAY_CHANGE may differ. A table or a bet
 * function that is added later takes part by itself: nothing to keep up to date here, except that a
 * new function has to be played, or the last check says so.
 */
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getClient, closeClient, beginTx, rollbackTx, callRpc, query, queryOne } from './helpers.js';
import { readFileSync } from 'node:fs';
import { DATA, differences, PARTS } from '../../scripts/lib/league-guard.mjs';

const ANA = 'aaaaaaaa-0000-4000-a000-000000000001';
const BEN = 'aaaaaaaa-0000-4000-a000-000000000002';
const OWNER = 'aaaaaaaa-0000-4000-a000-000000000099'; // owns the Clubhouse, and is admin of the league
const CIRCLE = 'ffffffff-0000-4000-f000-000000000001';
const LEAGUE = 'bbbbbbbb-0000-4000-b000-000000000001';
const SQUAD = { [ANA]: 'cccccccc-0000-4000-c000-000000000001', [BEN]: 'cccccccc-0000-4000-c000-000000000002' };
const LEAGUE_BET = 'dddddddd-0000-4000-d000-000000000001'; // open, pays 5 points
const ROUND = 'TEST_429-r6';

/** What a bet between friends is allowed to write: itself, coins, the Room and notices of the Clubhouse. */
const MAY_CHANGE = /^(p2p_(bets|bet_\w+|challenges)|coin_(wallets|transactions)|clubhouse_(messages|notifications))$/;

const FRIENDS = `(p.proname ~ '(p2p|challenge|freeform|bet_outcome|bet_answer|bet_invite|settle_bet|(stale|expired|declared)_(bets?|disputes))' AND p.prosrc !~ 'bet_instances')`;
const LEAGUE_BETS = `p.prosrc ~ '\\m(bet_instances|bet_submissions|bet_templates)\\M'`;
/** These show or export everything a person has, or belong to the league admin. They are not part of a bet. */
const NOT_A_BET = ['delete_user_data', 'export_user_data', 'update_p2p_config'];

/** Every table that has to stay the same, as { name: fingerprint of all its rows }. */
async function leagues() {
  const tables = (await query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`)).map((t) => t.tablename);
  const look = tables.filter((t) => !MAY_CHANGE.test(t)).map((t) =>
    `SELECT '${t}' AS t, count(*) || ' rows ' || md5(coalesce(string_agg(x::text, '|' ORDER BY x::text), '')) AS f FROM "${t}" x`);
  return Object.fromEntries((await query(look.join(' UNION ALL '))).map((r) => [r.t, r.f]));
}

describe('bets between friends leave the leagues alone', () => {
  before(async () => { await getClient(); });
  after(async () => { await closeClient(); });
  beforeEach(async () => {
    await beginTx();
    // A league in the middle of its season: two people with points, and both answered an open league bet.
    await query('ALTER TABLE fantasy_points DROP CONSTRAINT IF EXISTS fantasy_points_matchday_id_format');
    for (const [user, answer] of [[ANA, 'England'], [BEN, 'France']]) {
      await query('INSERT INTO fantasy_points (squad_id, matchday_id, player_id, total) VALUES ($1, $2, NULL, 30)', [SQUAD[user], 'TEST_429-r5']);
      await query('INSERT INTO bet_submissions (bet_instance_id, user_id, squad_id, answer) VALUES ($1, $2, $3, $4)', [LEAGUE_BET, user, SQUAD[user], answer]);
      await query('UPDATE league_members SET total_points = 30 WHERE league_id = $1 AND user_id = $2', [LEAGUE, user]);
    }
  });
  afterEach(async () => { await rollbackTx(); });

  /** Does one step of a bet, and the leagues must be the same after it. */
  async function step(name, play) {
    const was = await leagues();
    const result = await play();
    const is = await leagues();
    assert.deepEqual(Object.keys(was).filter((t) => was[t] !== is[t]), [], `"${name}" changed something outside the bets`);
    return result;
  }
  const call = (user, fn, params = {}) => step(fn, () => callRpc(fn, params, { actingUserId: user }));
  const nightly = (fn) => call(null, fn);
  const past = (table, id, column) => query(`UPDATE ${table} SET ${column} = now() - interval '30 days' WHERE id = $1`, [id]);

  /** A group bet by `maker`. The limit per day is not the subject here, so the bet is moved to last week. */
  async function ask(maker, { type = 'multiple_choice', to = null } = {}) {
    const bet = await call(maker, 'create_p2p_bet', {
      p_circle_id: CIRCLE, p_question: 'TEST_Who wins?', p_stake_coins: 10, p_answer_mode: type,
      p_allow_multiple_answers: false, p_options: type === 'multiple_choice' ? ['Home', 'Away'] : null,
      p_target_mode: to ? 'selected_users' : 'whole_clubhouse', p_target_user_ids: to, p_starts_at: null, p_ends_at: null,
    });
    await past('p2p_bets', bet, 'created_at');
    const options = Object.fromEntries((await query('SELECT id, label FROM p2p_bet_options WHERE bet_id = $1', [bet])).map((o) => [o.label, o.id]));
    return { bet, options };
  }
  const answer = (user, bet, what) => call(user, 'submit_bet_answer', { p_bet_id: bet, ...what });

  /** A group bet that Ana and Ben are in, with the result given. */
  async function declared() {
    const { bet, options } = await ask(ANA);
    await call(BEN, 'join_p2p_bet', { p_bet_id: bet });
    await answer(ANA, bet, { p_option_ids: [options.Home] });
    await answer(BEN, bet, { p_option_ids: [options.Away] });
    await call(ANA, 'close_p2p_bet', { p_bet_id: bet });
    await call(ANA, 'declare_bet_outcome', { p_bet_id: bet, p_winning_option_ids: [options.Home] });
    return { bet, options };
  }

  async function duel({ to = BEN, take = true, ...more } = {}) {
    const { challenge_id: id } = await call(ANA, 'create_p2p_challenge', {
      p_circle_id: CIRCLE, p_opponent_id: to, p_bet_type: 'freeform', p_stake_coins: 10, p_question: `TEST_${Math.random()}`, ...more,
    });
    await past('p2p_challenges', id, 'created_at');
    if (take) await call(BEN, 'accept_p2p_challenge', { p_challenge_id: id });
    return id;
  }

  const status = async (table, id) => (await queryOne(`SELECT status FROM ${table} WHERE id = $1`, [id])).status;

  it('every kind of bet, played to its end, changes no table, budget, point, team or league bet', async () => {
    await query(`SET LOCAL track_functions = 'all'`);

    // Group bets: paid after a day, decided by the Clubhouse owner, never decided, typed answers, cancelled, declined, by link.
    const paid = await declared();
    await past('p2p_bets', paid.bet, 'objection_deadline');
    await nightly('finalize_declared_bets');
    assert.equal(await status('p2p_bets', paid.bet), 'resolved');

    const agreedByAll = await declared();
    await call(BEN, 'confirm_p2p_bet', { p_bet_id: agreedByAll.bet });
    assert.equal(await status('p2p_bets', agreedByAll.bet), 'resolved');

    const decided = await declared();
    await call(BEN, 'dispute_bet_outcome', { p_bet_id: decided.bet });
    await call(OWNER, 'arbitrate_bet_outcome', { p_bet_id: decided.bet, p_winning_option_ids: [decided.options.Away] });
    assert.equal(await status('p2p_bets', decided.bet), 'resolved');

    const undecided = await declared();
    await call(BEN, 'dispute_bet_outcome', { p_bet_id: undecided.bet });
    await past('p2p_bets', undecided.bet, 'dispute_deadline');
    await nightly('auto_void_stale_bet_disputes');
    assert.equal(await status('p2p_bets', undecided.bet), 'resolved');

    const typed = await ask(BEN, { type: 'freeform_text', to: [ANA] });
    await call(ANA, 'accept_bet_invite', { p_bet_id: typed.bet });
    await call(ANA, 'join_p2p_bet', { p_bet_id: typed.bet });
    await answer(ANA, typed.bet, { p_answer_text: '2-1' });
    await answer(BEN, typed.bet, { p_answer_text: '0-0' });
    await query(`UPDATE p2p_bets SET starts_at = now() - interval '2 days', ends_at = now() - interval '1 day' WHERE id = $1`, [typed.bet]);
    await nightly('auto_close_expired_bets');
    await call(BEN, 'declare_bet_outcome', { p_bet_id: typed.bet, p_winning_user_ids: [ANA] });

    const alone = await ask(OWNER);
    await call(OWNER, 'close_p2p_bet', { p_bet_id: alone.bet });
    assert.equal(await status('p2p_bets', alone.bet), 'cancelled');

    const refused = await ask(OWNER, { to: [BEN] });
    await call(BEN, 'decline_p2p_bet', { p_bet_id: refused.bet });
    await call(OWNER, 'cancel_p2p_bet', { p_bet_id: refused.bet });
    assert.equal(await status('p2p_bets', refused.bet), 'cancelled');

    // In one tap: for coins and for nothing, changed before anybody is in, and answered to join.
    for (const coins of [10, 0]) {
      const bet = await call(ANA, 'put_p2p_bet', { p_circle_id: CIRCLE, p_question: 'TEST_Is Dan on time?', p_my_answer: 'Yes', p_stake_coins: 50 });
      await past('p2p_bets', bet, 'created_at');
      await call(ANA, 'change_p2p_bet', { p_bet_id: bet, p_question: 'TEST_Is Dan late?', p_my_answer: 'No', p_stake_coins: coins, p_target_user_ids: [BEN] });
      const yes = await queryOne(`SELECT id FROM p2p_bet_options WHERE bet_id = $1 AND label = 'Yes'`, [bet]);
      await call(BEN, 'answer_p2p_bet', { p_bet_id: bet, p_option_id: yes.id });
      await call(ANA, 'close_p2p_bet', { p_bet_id: bet });
      await call(ANA, 'declare_bet_outcome', { p_bet_id: bet, p_winning_option_ids: [yes.id] });
      await call(BEN, 'confirm_p2p_bet', { p_bet_id: bet });
      assert.equal(await status('p2p_bets', bet), 'resolved');
    }

    // One friend, settled by the two of them: agreed, decided by the owner, never decided, and all the ways it does not start.
    const agreed = await duel();
    await call(ANA, 'declare_freeform_result', { p_challenge_id: agreed, p_winner_id: ANA });
    await call(BEN, 'confirm_freeform_result', { p_challenge_id: agreed });
    assert.equal(await status('p2p_challenges', agreed), 'resolved');

    const fought = await duel();
    await call(ANA, 'declare_freeform_result', { p_challenge_id: fought, p_winner_id: ANA });
    await call(BEN, 'dispute_freeform_result', { p_challenge_id: fought });
    await call(OWNER, 'arbitrate_freeform_result', { p_challenge_id: fought, p_winner_id: BEN });
    assert.equal(await status('p2p_challenges', fought), 'resolved');

    const silent = await duel();
    await past('p2p_challenges', silent, 'updated_at');
    await nightly('auto_void_stale_disputes');
    assert.equal(await status('p2p_challenges', silent), 'resolved');

    await call(BEN, 'decline_p2p_challenge', { p_challenge_id: await duel({ take: false }) });
    await call(ANA, 'cancel_p2p_challenge', { p_challenge_id: await duel({ take: false }) });
    const late = await duel({ take: false });
    await past('p2p_challenges', late, 'expires_at');
    await nightly('expire_stale_challenges');
    assert.equal(await status('p2p_challenges', late), 'expired');
    await call(BEN, 'claim_p2p_challenge', { p_challenge_id: await duel({ to: null, take: false }) });

    // One friend, on the points of a round: it reads the league, and must write nothing in it.
    const round = await duel({ p_bet_type: 'gw_total', p_question: null, p_league_id: LEAGUE, p_matchday_id: ROUND });
    await query('INSERT INTO fantasy_points (squad_id, matchday_id, player_id, total) VALUES ($1, $3, NULL, 60), ($2, $3, NULL, 40)', [SQUAD[ANA], SQUAD[BEN], ROUND]);
    await query(`INSERT INTO gazette_entries (league_id, entry_type, full_data) VALUES ($1, 'activity', jsonb_build_object('matchday_id', $2::text))`, [LEAGUE, ROUND]);
    await nightly('auto_resolve_p2p_challenges');
    assert.equal(await status('p2p_challenges', round), 'resolved');

    // Everybody, on the points of a round: the same, and the app settles it.
    for (const coins of [10, 0]) {
      const bet = await call(ANA, 'put_round_p2p_bet', { p_circle_id: CIRCLE, p_league_id: LEAGUE, p_stake_coins: coins });
      await call(BEN, 'join_p2p_bet', { p_bet_id: bet });
      const { matchday_id: next } = await queryOne('SELECT matchday_id FROM p2p_bets WHERE id = $1', [bet]);
      await query(`SELECT set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true)`); // the clock is not a person
      await past('p2p_bets', bet, 'starts_at');
      await query(`UPDATE p2p_bets SET ends_at = now() - interval '1 day' WHERE id = $1`, [bet]);
      if (coins) await query(`INSERT INTO gazette_entries (league_id, entry_type, full_data) VALUES ($1, 'activity', jsonb_build_object('matchday_id', $2::text))`, [LEAGUE, next]);
      await nightly('settle_round_p2p_bets');
      assert.equal(await status('p2p_bets', bet), 'resolved');
    }

    // A new Clubhouse has these bets too. Making it touches only itself.
    const was = await leagues();
    await callRpc('create_circle', { p_name: 'TEST_New' }, { actingUserId: ANA });
    const is = await leagues();
    assert.deepEqual(Object.keys(was).filter((t) => was[t] !== is[t] && !/^(circles|circle_members|clubhouse_channels|p2p_bet_circles)$/.test(t)), []);

    // Nothing was left out: every function of these bets that can write has run.
    const notPlayed = await query(`SELECT p.proname FROM pg_proc p LEFT JOIN pg_stat_xact_user_functions s ON s.funcid = p.oid
      WHERE p.pronamespace = 'public'::regnamespace AND ${FRIENDS} AND p.provolatile = 'v' AND p.proname !~ '^get_'
        AND p.proname <> ALL ($1) AND s.calls IS NULL ORDER BY 1`, [NOT_A_BET]);
    assert.deepEqual(notPlayed.map((p) => p.proname), [], 'these bet functions are not played in this test yet: add a step');
  });

  it('a league bet pays what it promised while friends bet, and moves no coins', async () => {
    await declared();
    const coins = () => query('SELECT user_id, balance, escrow FROM coin_wallets ORDER BY 1');
    const points = async (user) => Number((await queryOne('SELECT total_points FROM league_members WHERE league_id = $1 AND user_id = $2', [LEAGUE, user])).total_points);
    const had = await coins();
    await callRpc('resolve_bet', { p_instance_id: LEAGUE_BET, p_answers: ['England'] }, { actingUserId: OWNER });
    assert.deepEqual([await points(ANA), await points(BEN)], [35, 30], 'both had 30 points, and Ana was right');
    assert.deepEqual(await coins(), had);
  });

  it('league bets and bets between friends share no function', async () => {
    const both = await query(`SELECT p.proname FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND ${LEAGUE_BETS}
      AND p.prosrc ~ '(p2p_|coin_|credit_coins|escrow)' AND p.proname <> ALL ($1)`, [NOT_A_BET]);
    assert.deepEqual(both, []);
    const { n } = await queryOne(`SELECT count(*)::int AS n FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND ${LEAGUE_BETS}`);
    assert.ok(n >= 5, `only ${n} league bet functions found: this check looks at the wrong thing`);
  });

  it('the check before and after a step on the live database tells a change in the leagues from one in the bets', async () => {
    const { features } = JSON.parse(readFileSync('docs/blueprint/blueprint.json', 'utf8'));
    const look = async () => [...await query(PARTS), ...await query(DATA)];
    const was = await look();
    assert.deepEqual(differences(was, await look(), features), { broken: [], people: [], bets: [] });

    await query('ALTER TABLE p2p_bets ADD COLUMN test_note text');
    await query("CREATE FUNCTION settle_test_bet() RETURNS void LANGUAGE sql AS 'SELECT'");
    assert.deepEqual(differences(was, await look(), features), { broken: [], people: [], bets: ['table p2p_bets is different', 'function settle_test_bet() is new'] });

    await query('ALTER FUNCTION submit_bet RESET ALL');
    await query('ALTER TABLE squads DISABLE ROW LEVEL SECURITY');
    await query('DROP TRIGGER bet_resolution_update_points ON bet_submissions');
    await query('UPDATE squads SET budget_remaining = budget_remaining - 1 WHERE id = $1', [SQUAD[ANA]]);
    const { broken, people } = differences(was, await look(), features);
    assert.deepEqual(broken.map((b) => b.replace(/\(.*\)/, '')).sort(), [
      'function submit_bet is different', 'table squads is different', 'trigger bet_submissions.bet_resolution_update_points is gone']);
    assert.deepEqual(people, ['data squads is different']);
  });
});
