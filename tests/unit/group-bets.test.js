/** Group bets: who gets the pot, and what happens to the coins when nobody settles it. */
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getClient, closeClient, beginTx, rollbackTx, callRpc, query, queryOne, as } from './helpers.js';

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

  /** Ana asks, everyone stakes 50 and gives the answers listed. Betting is still open. */
  async function openBet(answers, joining = [BEN, OWNER], more = {}) {
    const bet = await callRpc('create_p2p_bet', {
      p_circle_id: CIRCLE, p_question: 'TEST_Who wins?', p_stake_coins: STAKE,
      p_answer_mode: 'multiple_choice', p_allow_multiple_answers: false, p_options: ['Home', 'Away', 'Draw'],
      p_target_mode: 'whole_clubhouse', p_target_user_ids: null, p_starts_at: null, p_ends_at: null, ...more,
    }, { actingUserId: ANA });
    const options = Object.fromEntries((await query('SELECT id, label FROM p2p_bet_options WHERE bet_id = $1', [bet])).map((o) => [o.label, o.id]));
    for (const user of joining) await callRpc('join_p2p_bet', { p_bet_id: bet }, { actingUserId: user });
    for (const [user, answer] of Object.entries(answers)) {
      await callRpc('submit_bet_answer', { p_bet_id: bet, p_option_ids: [options[answer]] }, { actingUserId: user });
    }
    return { bet, options };
  }

  async function closedBet(...how) {
    const made = await openBet(...how);
    await callRpc('close_p2p_bet', { p_bet_id: made.bet }, { actingUserId: ANA });
    return made;
  }
  const declare = (bet, option) => callRpc('declare_bet_outcome', { p_bet_id: bet, p_winning_option_ids: [option] }, { actingUserId: ANA });
  const agree = (bet, user) => callRpc('confirm_p2p_bet', { p_bet_id: bet }, { actingUserId: user });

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
    // 150 in the pot, all of it shared by two: 75 each for a stake of 50.
    assert.deepEqual(await outcome(bet), { [ANA]: 25, [BEN]: 25, [OWNER]: -50 });

    await nightly('finalize_declared_bets');
    assert.deepEqual(await outcome(bet), { [ANA]: 25, [BEN]: 25, [OWNER]: -50 }, 'paid once, not twice');
  });

  it('a coin that cannot be shared goes to who joined first, and none is lost', async () => {
    const { bet, options } = await closedBet({ [ANA]: 'Away', [BEN]: 'Home', [OWNER]: 'Home' }, [BEN, OWNER], { p_stake_coins: 11 });
    await query(`UPDATE p2p_bet_participants SET joined_at = now() + interval '1 minute' WHERE bet_id = $1 AND user_id = $2`, [bet, OWNER]);
    await declare(bet, options.Home);
    await past(bet, 'objection_deadline');
    await nightly('finalize_declared_bets');
    assert.deepEqual(await outcome(bet), { [ANA]: -11, [BEN]: 6, [OWNER]: 5 }); // 33 is 17 and 16
  });

  it('it pays at once when everyone has agreed with the result, and not before', async () => {
    const { bet, options } = await closedBet({ [ANA]: 'Home', [BEN]: 'Home', [OWNER]: 'Away' });
    await declare(bet, options.Home);
    assert.deepEqual(await agree(bet, BEN), { paid: false, waiting_for: 1 });
    assert.deepEqual(await agree(bet, BEN), { paid: false, waiting_for: 1 }, 'saying it twice does not count twice');
    assert.equal(await status(bet), 'closed');
    assert.deepEqual(await agree(bet, OWNER), { paid: true, waiting_for: 0 });
    assert.equal(await status(bet), 'resolved');
    assert.deepEqual(await outcome(bet), { [ANA]: 25, [BEN]: 25, [OWNER]: -50 });
  });

  it('only somebody in the bet can agree, and only when there is a result', async () => {
    const { bet, options } = await closedBet({ [ANA]: 'Home', [BEN]: 'Away' }, [BEN]);
    const refused = async (user, why) => {
      await query('SAVEPOINT s');
      await assert.rejects(agree(bet, user), why);
      await query('ROLLBACK TO s');
    };
    await refused(BEN, /BET_NOT_DECLARED/);
    await declare(bet, options.Home);
    await refused(OWNER, /NOT_A_PARTICIPANT/);
    await refused(null, /AUTH_REQUIRED/);
    assert.equal(await status(bet), 'closed');
  });

  it('a corrected result takes the place of the first one, and everyone is asked again', async () => {
    const { bet, options } = await closedBet({ [ANA]: 'Home', [BEN]: 'Away', [OWNER]: 'Away' });
    await declare(bet, options.Home);
    await agree(bet, BEN);
    await declare(bet, options.Away);
    assert.deepEqual(await agree(bet, OWNER), { paid: false, waiting_for: 1 }, 'Ben agreed with the first result, not with this one');
    await agree(bet, BEN);
    assert.deepEqual(await outcome(bet), { [ANA]: -50, [BEN]: 25, [OWNER]: 25 });
  });

  it('who gave no answer when it closes gets the coins back, and the others play on', async () => {
    const { bet, options } = await closedBet({ [ANA]: 'Home', [BEN]: 'Away' });
    assert.equal(await status(bet), 'closed');
    await declare(bet, options.Away);
    assert.deepEqual(await agree(bet, BEN), { paid: true, waiting_for: 0 }, 'nobody waits for who is not in it');
    assert.deepEqual(await outcome(bet), { [ANA]: -50, [BEN]: 50, [OWNER]: 0 });
  });

  for (const [who, answers] of [['one person', { [BEN]: 'Away' }], ['nobody', {}]]) {
    it(`with an answer from ${who}, there is no bet when its time is up: everyone gets the coins back`, async () => {
      const { bet } = await openBet(answers);
      await query(`UPDATE p2p_bets SET created_at = now() - interval '2 days', starts_at = now() - interval '2 days' WHERE id = $1`, [bet]);
      await past(bet, 'ends_at');
      await nightly('auto_close_expired_bets');
      assert.equal(await status(bet), 'cancelled');
      assert.deepEqual(await outcome(bet), { [ANA]: 0, [BEN]: 0, [OWNER]: 0 });
    });
  }

  it('a bet always closes, a day later unless told otherwise, starts at once and takes one answer', async () => {
    const { bet, options } = await openBet({}, [], { p_allow_multiple_answers: true, p_starts_at: '2099-01-01' });
    const { now, hours } = await queryOne(`SELECT starts_at <= now() AS now, extract(epoch FROM ends_at - now()) / 3600 AS hours FROM p2p_bets WHERE id = $1`, [bet]);
    assert.deepEqual([now, Number(hours)], [true, 24]);
    await assert.rejects(callRpc('submit_bet_answer', { p_bet_id: bet, p_option_ids: [options.Home, options.Away] }, { actingUserId: ANA }), /SINGLE_ANSWER_ONLY/);
  });

  it('while a bet is open I see who is in it but not what they said; once it is closed I do', async () => {
    const typed = { p_answer_mode: 'freeform_text', p_options: null };
    for (const more of [{}, typed]) {
      const { bet, options } = await openBet({}, [BEN], more);
      for (const user of [ANA, BEN]) {
        await callRpc('submit_bet_answer', { p_bet_id: bet, ...(more === typed ? { p_answer_text: 'TEST_2-1' } : { p_option_ids: [options.Home] }) }, { actingUserId: user });
      }
      const read = async (user) => (await as(user, `SELECT p.user_id, p.answer_text, a.option_id FROM p2p_bet_participants p
        LEFT JOIN p2p_bet_participant_answers a ON a.participant_id = p.id WHERE p.bet_id = $1 ORDER BY 1`, [bet]))
        .map((r) => [r.user_id, !!(r.answer_text ?? r.option_id)]);
      assert.deepEqual(await read(BEN), [[BEN, true]], 'only my own while it is open');
      assert.deepEqual(await read(OWNER), []);
      assert.deepEqual((await as(OWNER, 'SELECT user_id FROM p2p_bet_people($1) ORDER BY 1', [bet])).map((r) => r.user_id), [ANA, BEN]);
      await callRpc('close_p2p_bet', { p_bet_id: bet }, { actingUserId: ANA });
      assert.deepEqual(await read(OWNER), [[ANA, true], [BEN, true]]);
    }
  });

  it('the list says what the result is, and whether I agreed with it', async () => {
    const { bet, options } = await closedBet({ [ANA]: 'Home', [BEN]: 'Away', [OWNER]: 'Away' });
    const mine = async () => {
      const b = (await callRpc('get_clubhouse_bets', { p_circle_id: CIRCLE }, { actingUserId: BEN })).find((x) => x.id === bet);
      return [b.declared, b.i_confirmed];
    };
    assert.deepEqual(await mine(), [null, false]);
    await declare(bet, options.Away);
    assert.deepEqual(await mine(), ['Away', false]);
    await agree(bet, BEN);
    assert.deepEqual(await mine(), ['Away', true]);
  });

  it('nobody can close or pay a bet by calling the inner functions', async () => {
    for (const fn of ['_close_p2p_bet(uuid)', '_pay_declared_p2p_bet(uuid)', 'settle_bet_coins(uuid)']) {
      const { open } = await queryOne(`SELECT has_function_privilege('authenticated', $1, 'EXECUTE') OR has_function_privilege('anon', $1, 'EXECUTE') AS open`, [fn]);
      assert.equal(open, false, fn);
    }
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
    assert.deepEqual(await outcome(bet), { [ANA]: -50, [BEN]: 50, [OWNER]: 0 });
  });
});
