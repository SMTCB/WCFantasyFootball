/** Group bets: who gets the pot, and what happens to the coins when nobody settles it. */
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getClient, closeClient, beginTx, rollbackTx, callRpc, query, queryOne } from './helpers.js';

const ANA = 'aaaaaaaa-0000-4000-a000-000000000001';
const BEN = 'aaaaaaaa-0000-4000-a000-000000000002';
const OWNER = 'aaaaaaaa-0000-4000-a000-000000000099'; // owns the Clubhouse
const CIRCLE = 'ffffffff-0000-4000-f000-000000000001';
const EVERYONE = [ANA, BEN, OWNER];
const STAKE = 50;

const wallet = (user) => queryOne('SELECT balance, escrow FROM coin_wallets WHERE user_id = $1', [user]);
const status = async (bet) => (await queryOne('SELECT status FROM p2p_bets WHERE id = $1', [bet])).status;
const nightly = (job) => callRpc(job, {}, { actingUserId: null });

describe('group bets', () => {
  let start;

  before(async () => { await getClient(); });
  after(async () => { await closeClient(); });
  beforeEach(async () => {
    await beginTx();
    start = {};
    for (const user of EVERYONE) start[user] = await wallet(user);
  });
  afterEach(async () => { await rollbackTx(); });

  /** Ana asks, everyone stakes 50 and answers, betting closes. */
  async function closedBet(answers, joining = [BEN, OWNER]) {
    const bet = await callRpc('create_p2p_bet', {
      p_circle_id: CIRCLE, p_question: 'TEST_Who wins?', p_stake_coins: STAKE,
      p_answer_mode: 'multiple_choice', p_allow_multiple_answers: false, p_options: ['Home', 'Away', 'Draw'],
      p_target_mode: 'whole_clubhouse', p_target_user_ids: null, p_starts_at: null, p_ends_at: null,
    }, { actingUserId: ANA });
    const options = Object.fromEntries((await query('SELECT id, label FROM p2p_bet_options WHERE bet_id = $1', [bet])).map((o) => [o.label, o.id]));
    for (const user of joining) await callRpc('join_p2p_bet', { p_bet_id: bet }, { actingUserId: user });
    for (const [user, answer] of Object.entries(answers)) {
      await callRpc('submit_bet_answer', { p_bet_id: bet, p_option_ids: [options[answer]] }, { actingUserId: user });
    }
    await callRpc('close_p2p_bet', { p_bet_id: bet }, { actingUserId: ANA });
    return { bet, options };
  }

  /** What each person won or lost, with nothing left set aside and every coin in the history. */
  async function outcome(bet) {
    const change = {};
    for (const user of EVERYONE) {
      const now = await wallet(user);
      change[user] = now.balance - start[user].balance;
      assert.equal(now.escrow, start[user].escrow, 'no coins may stay set aside');
      const { total } = await queryOne('SELECT COALESCE(SUM(amount), 0)::int AS total FROM coin_transactions WHERE user_id = $1 AND bet_id = $2', [user, bet]);
      assert.equal(total, change[user], 'the history must add up to the change in balance');
    }
    return change;
  }

  const past = (bet, column) => query(`UPDATE p2p_bets SET ${column} = now() - interval '1 minute' WHERE id = $1`, [bet]);

  it('everyone who was right shares the pot, and the wrong answer loses its stake', async () => {
    const { bet, options } = await closedBet({ [ANA]: 'Home', [BEN]: 'Home', [OWNER]: 'Away' });
    await callRpc('declare_bet_outcome', { p_bet_id: bet, p_winning_option_ids: [options.Home] }, { actingUserId: ANA });

    await nightly('finalize_declared_bets');
    assert.equal(await status(bet), 'closed', 'not paid while people can still object');

    await past(bet, 'objection_deadline');
    await nightly('finalize_declared_bets');
    // 150 in the pot, 7 (5%) removed, 143 shared by two: 71 each for a stake of 50.
    assert.deepEqual(await outcome(bet), { [ANA]: 21, [BEN]: 21, [OWNER]: -50 });

    await nightly('finalize_declared_bets');
    assert.deepEqual(await outcome(bet), { [ANA]: 21, [BEN]: 21, [OWNER]: -50 }, 'paid once, not twice');
  });

  it('when nobody was right, everyone gets the whole stake back', async () => {
    const { bet, options } = await closedBet({ [ANA]: 'Home', [BEN]: 'Home', [OWNER]: 'Away' });
    await callRpc('declare_bet_outcome', { p_bet_id: bet, p_winning_option_ids: [options.Draw] }, { actingUserId: ANA });
    await past(bet, 'objection_deadline');
    await nightly('finalize_declared_bets');
    assert.deepEqual(await outcome(bet), { [ANA]: 0, [BEN]: 0, [OWNER]: 0 });
  });

  it('a bet with no result gives the coins back after 7 days, not before', async () => {
    const { bet } = await closedBet({ [ANA]: 'Home', [BEN]: 'Away', [OWNER]: 'Away' });
    await query(`UPDATE p2p_bets SET updated_at = now() - interval '6 days' WHERE id = $1`, [bet]);
    await nightly('finalize_declared_bets');
    assert.equal(await status(bet), 'closed');

    await query(`UPDATE p2p_bets SET updated_at = now() - interval '7 days' WHERE id = $1`, [bet]);
    await nightly('finalize_declared_bets');
    assert.equal(await status(bet), 'resolved');
    assert.deepEqual(await outcome(bet), { [ANA]: 0, [BEN]: 0, [OWNER]: 0 });
  });

  it('an objection nobody decides on gives the coins back, and stops the payout until then', async () => {
    const { bet, options } = await closedBet({ [ANA]: 'Home', [BEN]: 'Away', [OWNER]: 'Away' });
    await callRpc('declare_bet_outcome', { p_bet_id: bet, p_winning_option_ids: [options.Home] }, { actingUserId: ANA });
    await callRpc('dispute_bet_outcome', { p_bet_id: bet }, { actingUserId: BEN });
    await past(bet, 'objection_deadline');
    await nightly('finalize_declared_bets');
    await nightly('auto_void_stale_bet_disputes');
    assert.equal(await status(bet), 'disputed', 'the owner still has time to decide');

    await past(bet, 'dispute_deadline');
    await nightly('auto_void_stale_bet_disputes');
    assert.deepEqual(await outcome(bet), { [ANA]: 0, [BEN]: 0, [OWNER]: 0 });
  });

  const told = async (bet) => (await query("SELECT user_id FROM clubhouse_notifications WHERE source_id = $1 AND type = 'dispute'", [bet])).map((n) => n.user_id);

  it('a Clubhouse owner with coins in the bet cannot settle it, and is not asked to', async () => {
    const { bet, options } = await closedBet({ [ANA]: 'Home', [BEN]: 'Away', [OWNER]: 'Away' });
    await callRpc('declare_bet_outcome', { p_bet_id: bet, p_winning_option_ids: [options.Home] }, { actingUserId: ANA });
    await callRpc('dispute_bet_outcome', { p_bet_id: bet }, { actingUserId: BEN });
    assert.deepEqual(await told(bet), []);
    await assert.rejects(callRpc('arbitrate_bet_outcome', { p_bet_id: bet, p_winning_option_ids: [options.Away] }, { actingUserId: OWNER }), /OWNER_IN_BET/);
  });

  it('a Clubhouse owner who is not in the bet is asked, decides, and the right people are paid', async () => {
    const { bet, options } = await closedBet({ [ANA]: 'Home', [BEN]: 'Away' }, [BEN]);
    await callRpc('declare_bet_outcome', { p_bet_id: bet, p_winning_option_ids: [options.Home] }, { actingUserId: ANA });
    await callRpc('dispute_bet_outcome', { p_bet_id: bet }, { actingUserId: BEN });
    assert.deepEqual(await told(bet), [OWNER]);
    await callRpc('arbitrate_bet_outcome', { p_bet_id: bet, p_winning_option_ids: [options.Away] }, { actingUserId: OWNER });
    assert.deepEqual(await outcome(bet), { [ANA]: -50, [BEN]: 45, [OWNER]: 0 });
  });
});
