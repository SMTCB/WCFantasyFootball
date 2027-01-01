/** A group bet made with one sentence: an answer is how you join, and it can change until a friend is in. */
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getClient, closeClient, beginTx, rollbackTx, callRpc, query, queryOne, as } from './helpers.js';

const ANA = 'aaaaaaaa-0000-4000-a000-000000000001';
const BEN = 'aaaaaaaa-0000-4000-a000-000000000002';
const OWNER = 'aaaaaaaa-0000-4000-a000-000000000099';
const CIRCLE = 'ffffffff-0000-4000-f000-000000000001';
const EVERYONE = [ANA, BEN, OWNER];

describe('a bet in one tap', () => {
  let start;
  const wallet = (user) => queryOne('SELECT balance, escrow FROM coin_wallets WHERE user_id = $1', [user]);
  before(async () => { await getClient(); });
  after(async () => { await closeClient(); });
  beforeEach(async () => {
    await beginTx();
    await query(`INSERT INTO clubhouse_channels (circle_id, name, is_default, created_by) VALUES ($1, 'TEST_Room', true, $2)`, [CIRCLE, OWNER]);
    start = {};
    for (const user of EVERYONE) start[user] = await wallet(user);
  });
  afterEach(async () => { await rollbackTx(); });

  const call = (user, fn, params) => callRpc(fn, params, { actingUserId: user });
  const put = (more = {}) => call(ANA, 'put_p2p_bet', { p_circle_id: CIRCLE, p_question: 'TEST_Is Dan on time?', ...more });
  const change = (bet, more = {}, user = ANA) => call(user, 'change_p2p_bet', { p_bet_id: bet, p_question: 'TEST_Is Dan on time?', ...more });
  const answer = async (user, bet, label) => {
    const option = await queryOne('SELECT id FROM p2p_bet_options WHERE bet_id = $1 AND label = $2', [bet, label]);
    return call(user, 'answer_p2p_bet', option ? { p_bet_id: bet, p_option_id: option.id } : { p_bet_id: bet, p_answer_text: label });
  };
  const seen = async (user, bet) => (await call(user, 'get_clubhouse_bets', { p_circle_id: CIRCLE })).find((b) => b.id === bet);
  const refused = async (work, why) => {
    await query('SAVEPOINT s');
    await assert.rejects(work(), why);
    await query('ROLLBACK TO s');
  };
  /** Coins each person has set aside for the bet; the history has to say the same. */
  async function down(bet) {
    const all = {};
    for (const user of EVERYONE) {
      const now = await wallet(user);
      all[user] = now.escrow - start[user].escrow;
      const { total } = await queryOne('SELECT COALESCE(SUM(amount), 0)::int AS total FROM coin_transactions WHERE user_id = $1 AND bet_id = $2', [user, bet]);
      assert.equal(total, now.balance - start[user].balance, 'the history must add up to the change in balance');
    }
    return all;
  }
  const finish = async (bet, right) => {
    await call(ANA, 'close_p2p_bet', { p_bet_id: bet });
    const option = await queryOne('SELECT id FROM p2p_bet_options WHERE bet_id = $1 AND label = $2', [bet, right]);
    await call(ANA, 'declare_bet_outcome', { p_bet_id: bet, p_winning_option_ids: [option.id] });
    await call(BEN, 'confirm_p2p_bet', { p_bet_id: bet });
  };

  it('one sentence is enough: for everyone, yes or no, 50 coins, closing in 24 hours', async () => {
    const bet = await put();
    const b = await seen(BEN, bet);
    assert.deepEqual([b.target_mode, b.options.map((o) => o.label), b.stake_coins, b.can_take], ['whole_clubhouse', ['Yes', 'No'], 50, true]);
    const { hours } = await queryOne('SELECT extract(epoch FROM ends_at - now()) / 3600 AS hours FROM p2p_bets WHERE id = $1', [bet]);
    assert.equal(Number(hours), 24);
  });

  it('an answer is how you join: coins go down with it, once, and another tap changes the answer', async () => {
    const bet = await put();
    assert.deepEqual(await down(bet), { [ANA]: 0, [BEN]: 0, [OWNER]: 0 }, 'who did not answer pays nothing, the maker too');
    assert.equal((await seen(ANA, bet)).can_take, true, 'the maker is asked as well');
    await answer(BEN, bet, 'Yes');
    await answer(BEN, bet, 'No');
    assert.deepEqual(await down(bet), { [ANA]: 0, [BEN]: 50, [OWNER]: 0 });
    const b = await seen(BEN, bet);
    assert.deepEqual([b.my_answer, b.participant_count, b.is_participant], ['No', 1, true]);
    assert.equal((await seen(OWNER, bet)).my_answer, null, 'nobody else reads it');
  });

  it('with my own answer in the sentence I am in at once, and the winner gets the whole pot', async () => {
    const bet = await put({ p_my_answer: 'Yes', p_stake_coins: 20 });
    await answer(BEN, bet, 'No');
    assert.deepEqual(await down(bet), { [ANA]: 20, [BEN]: 20, [OWNER]: 0 });
    await finish(bet, 'No');
    assert.equal((await wallet(BEN)).balance - start[BEN].balance, 20);
    assert.deepEqual([(await seen(BEN, bet)).i_was_right, (await seen(ANA, bet)).i_was_right], [true, false]);
  });

  it('a bet without coins moves none, from start to end, and still says who was right', async () => {
    const ends = {
      settled: async (bet) => { await answer(BEN, bet, 'No'); await finish(bet, 'No'); },
      cancelled: (bet) => call(ANA, 'cancel_p2p_bet', { p_bet_id: bet }),
      'left alone': (bet) => call(ANA, 'close_p2p_bet', { p_bet_id: bet }),
    };
    for (const [how, end] of Object.entries(ends)) {
      const bet = await put({ p_my_answer: 'Yes', p_stake_coins: 0 });
      await end(bet);
      for (const user of EVERYONE) assert.deepEqual(await wallet(user), start[user], how);
      assert.equal((await query('SELECT 1 FROM coin_transactions WHERE bet_id = $1', [bet])).length, 0, `${how}: nothing in the history of the coins`);
      if (how === 'settled') assert.equal((await seen(BEN, bet)).i_was_right, true);
    }
    const { content } = await queryOne(`SELECT content FROM clubhouse_messages WHERE bet_ref->>'event' = 'created' ORDER BY created_at DESC LIMIT 1`);
    assert.match(content, /just to be right$/);
  });

  it('until a friend is in I can change everything, and only the difference in coins moves', async () => {
    const bet = await put({ p_my_answer: 'Yes' });
    await call(BEN, 'decline_p2p_bet', { p_bet_id: bet });
    assert.equal((await seen(ANA, bet)).can_change, true);
    const until = new Date(Date.now() + 3600e3).toISOString();
    await change(bet, { p_question: 'TEST_Who is first?', p_options: ['Dan', 'Eva', 'Me'], p_my_answer: 'Eva', p_stake_coins: 80, p_target_user_ids: [BEN, ANA], p_ends_at: until });
    const b = await seen(ANA, bet);
    assert.deepEqual([b.question, b.options.map((o) => o.label), b.my_answer, b.stake_coins, b.target_mode, new Date(b.ends_at).toISOString()],
      ['TEST_Who is first?', ['Dan', 'Eva', 'Me'], 'Eva', 80, 'selected_users', until]);
    assert.deepEqual(await down(bet), { [ANA]: 80, [BEN]: 0, [OWNER]: 0 });
    assert.equal((await seen(BEN, bet)).can_take, true, 'who passed on the old one is asked again');
    assert.equal((await seen(OWNER, bet)).can_take, false, 'it is not for the owner any more');
    const said = await query(`SELECT content FROM clubhouse_messages WHERE bet_ref->>'ref_id' = $1`, [bet]);
    assert.deepEqual(said.map((m) => m.content), ['🎲 New bet: TEST_Who is first? · 80 coins'], 'the Room shows what it is now');

    await change(bet, { p_my_answer: 'No', p_stake_coins: 10 });
    assert.deepEqual(await down(bet), { [ANA]: 10, [BEN]: 0, [OWNER]: 0 });
    await change(bet, { p_typed: true, p_my_answer: 'Three' });
    assert.deepEqual([(await seen(ANA, bet)).my_answer, (await down(bet))[ANA]], ['Three', 50]);
    await change(bet);
    assert.deepEqual([(await seen(ANA, bet)).my_answer, (await down(bet))[ANA]], [null, 0], 'without an answer I am out of it');
  });

  it('who passes did not take the bet, and who was invited is not invited again when it changes', async () => {
    const bet = await put({ p_target_user_ids: [BEN] });
    await call(BEN, 'decline_p2p_bet', { p_bet_id: bet });
    const told = () => query(`SELECT content FROM clubhouse_messages WHERE bet_ref->>'ref_id' = $1 AND bet_ref->>'event' = 'taken'`, [bet]);
    assert.deepEqual(await told(), []);
    assert.deepEqual(await query(`SELECT 1 FROM clubhouse_notifications WHERE user_id = $1 AND type = 'friend_took_bet'`, [ANA]), []);
    await change(bet, { p_target_user_ids: [BEN, OWNER] });
    const invited = await query(`SELECT user_id FROM clubhouse_notifications WHERE source_id = $1 AND type = 'bet_offered' ORDER BY 1`, [bet]);
    assert.deepEqual(invited.map((n) => n.user_id), [BEN, OWNER]);
    await answer(BEN, bet, 'Yes');
    assert.equal((await told()).length, 1);
  });

  it('once a friend is in it is fixed, and only its maker could change it', async () => {
    const bet = await put({ p_my_answer: 'Yes' });
    await refused(() => change(bet, {}, BEN), /NOT_BET_CREATOR/);
    await answer(BEN, bet, 'No');
    await refused(() => change(bet, { p_stake_coins: 500 }), /SOMEBODY_IS_IN/);
    assert.equal((await seen(ANA, bet)).can_change, false);
    await call(ANA, 'close_p2p_bet', { p_bet_id: bet });
    await refused(() => change(bet), /BET_NOT_OPEN/);
  });

  it('what cannot be a bet is refused, when it is made and when it changes', async () => {
    const mine = await put();
    const wrong = [
      [{ p_question: '   ' }, /INVALID_QUESTION/],
      [{ p_question: 'x'.repeat(141) }, /INVALID_QUESTION/],
      [{ p_options: ['Only one'] }, /INVALID_OPTIONS/],
      [{ p_options: ['Same', ' same '] }, /INVALID_OPTIONS/],
      [{ p_options: ['One', '  '] }, /INVALID_OPTIONS/],
      [{ p_options: [...'123456789'] }, /INVALID_OPTIONS/],
      [{ p_my_answer: 'Maybe' }, /INVALID_OPTION/],
      [{ p_typed: true, p_my_answer: '  ' }, /ANSWER_REQUIRED/],
      [{ p_stake_coins: 5 }, /INVALID_STAKE/],
      [{ p_stake_coins: -50 }, /INVALID_STAKE/],
      [{ p_stake_coins: 501 }, /INVALID_STAKE/],
      [{ p_ends_at: '2020-01-01' }, /INVALID_TIME_WINDOW/],
      [{ p_target_user_ids: [ANA] }, /INVALID_TARGETS/],
      [{ p_target_user_ids: ['aaaaaaaa-0000-4000-a000-0000000000ff'] }, /TARGET_NOT_CIRCLE_MEMBER/],
    ];
    for (const [more, why] of wrong) {
      await refused(() => put(more), why);
      await refused(() => change(mine, more), why);
    }
  });

  it('five new bets a day, and no answer from outside the Clubhouse or after it closed', async () => {
    const first = await put({ p_target_user_ids: [BEN] });
    await refused(() => answer(OWNER, first, 'Yes'), /NOT_INVITED/);
    await answer(ANA, first, 'Yes'); // it is her own bet
    await refused(() => answer(null, first, 'Yes'), /AUTH_REQUIRED/);
    await call(ANA, 'close_p2p_bet', { p_bet_id: first });
    await refused(() => answer(BEN, first, 'Yes'), /BET_NOT_OPEN/);
    for (let i = 0; i < 4; i++) await put();
    await refused(() => put(), /DAILY_BET_LIMIT_EXCEEDED/);
  });

  it('a bet I cannot pay does not exist afterwards', async () => {
    await query('UPDATE coin_wallets SET balance = 30 WHERE user_id = $1', [ANA]);
    await refused(() => put({ p_my_answer: 'Yes' }), /INSUFFICIENT_BALANCE/);
    assert.equal((await query(`SELECT 1 FROM p2p_bets WHERE question = 'TEST_Is Dan on time?'`)).length, 0);
  });

  it('only people in a Clubhouse see that it has this, nobody can switch it on, and the inner functions are closed', async () => {
    assert.equal((await as(ANA, 'SELECT circle_id FROM p2p_bet_circles')).length, 1);
    const stranger = await queryOne('SELECT id FROM users u WHERE NOT EXISTS (SELECT 1 FROM circle_members m WHERE m.circle_id = $1 AND m.user_id = u.id) LIMIT 1', [CIRCLE]);
    if (stranger) assert.equal((await as(stranger.id, 'SELECT circle_id FROM p2p_bet_circles')).length, 0);
    for (const may of ['INSERT', 'UPDATE', 'DELETE']) {
      assert.equal((await queryOne(`SELECT has_table_privilege('authenticated', 'p2p_bet_circles', $1) AS ok`, [may])).ok, false, may);
    }
    for (const fn of ['_fill_p2p_bet(uuid,text[],uuid[],text)', '_p2p_bet_message(uuid)', '_close_p2p_bet(uuid)', '_check_p2p_bet(uuid,text,boolean,int,timestamptz,text[],uuid[])']) {
      assert.equal((await queryOne(`SELECT has_function_privilege('authenticated', $1, 'EXECUTE') OR has_function_privilege('anon', $1, 'EXECUTE') AS open`, [fn])).open, false, fn);
    }
  });

  it('a new Clubhouse has it from the start', async () => {
    const { circle_id } = await call(ANA, 'create_circle', { p_name: 'TEST_New' });
    assert.ok(await queryOne('SELECT 1 FROM p2p_bet_circles WHERE circle_id = $1', [circle_id]));
  });

  it('the page behind a bet link has the answers to tap, only where the Clubhouse has this', async () => {
    await query('DELETE FROM p2p_bet_circles');
    const bet = await put();
    const options = async () => (await call(null, 'get_bet_invite_preview', { p_bet_id: bet })).options?.map((o) => o.label) ?? null;
    assert.equal(await options(), null);
    await query('INSERT INTO p2p_bet_circles (circle_id) VALUES ($1)', [CIRCLE]);
    assert.deepEqual(await options(), ['Yes', 'No']);
  });
});
