// A whole transfer basket: everything is saved, or nothing.
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getClient, closeClient, beginTx, rollbackTx, query, queryOne, as } from './helpers.js';

const ANA = 'aaaaaaaa-0000-4000-a000-000000000001';
const LEAGUE = 'bbbbbbbb-0000-4000-b000-000000000001';
const DRAFT_LEAGUE = 'bbbbbbbb-0000-4000-b000-000000000002';
const TEAM = 'cccccccc-0000-4000-c000-000000000001';
const ROUND = 'TEST_429-r1';

const confirm = async (sells, buys, { team = TEAM, league = LEAGUE, club = 3, round = ROUND, others = null } = {}) =>
  (await queryOne('SELECT execute_transfers_atomic($1, $2, $3, $4, 15, $5, $6, $7, $8) r',
    [team, sells, buys, { GK: 2, DEF: 5, MID: 5, FWD: 3 }, club, league, round, others])).r;
const stored = (id = TEAM) => queryOne('SELECT players, budget_remaining, round_transfers, penalty_transfers FROM squads WHERE id = $1', [id]);

describe('a transfer basket', () => {
  before(getClient);
  after(closeClient);
  beforeEach(beginTx);
  afterEach(rollbackTx);

  it('sells and buys several players at once, and counts each buy', async () => {
    const before = await stored();
    const answer = await confirm(['test-mid-fra-01', 'test-fwd-fra-01'], ['test-def-ger-01', 'test-gk-ger-01']);
    assert.equal(answer.ok, true, JSON.stringify(answer));
    const now = await stored();
    assert.deepEqual(now.players, [...before.players.filter(p => !p.includes('fra')), 'test-def-ger-01', 'test-gk-ger-01']);
    assert.equal(Number(now.budget_remaining), Number(before.budget_remaining) + 6 + 7.5 - 5 - 6);
    assert.equal(Number(answer.budget_remaining), Number(now.budget_remaining));
    assert.equal((now.round_transfers[ROUND] ?? 0) - (before.round_transfers?.[ROUND] ?? 0), 2);
  });

  it('changes nothing when one of them is refused, and says which one', async () => {
    const before = await stored();
    const answer = await confirm(['test-mid-fra-01'], ['test-def-ger-01', 'test-def-ger-02', 'test-gk-ger-01'], { club: 2 });
    assert.equal(answer.code, 'CLUB_LIMIT');
    assert.equal(answer.player_id, 'test-gk-ger-01');
    assert.deepEqual(await stored(), before);
    assert.equal((await query("SELECT 1 FROM squad_events WHERE squad_id = $1", [TEAM])).length, 0, 'the history is undone too');
  });

  it('charges only the transfers above the free ones', async () => {
    await query('UPDATE squads SET initial_build_complete = true, round_transfers = $1 WHERE id = $2', [{ [ROUND]: 2 }, TEAM]);
    const answer = await confirm(['test-mid-fra-01'], ['test-def-ger-01', 'test-gk-ger-01']);
    assert.equal(answer.penalty_buy, true);
    const now = await stored();
    assert.deepEqual([now.round_transfers[ROUND], now.penalty_transfers[ROUND]], [3, 1]);
  });

  it('in a draft league a player has one owner, however quickly the other manager was', async () => {
    const team = 'cccccccc-0000-4000-c000-000000000003';
    await query(`UPDATE squads SET league_id = $1, players = ARRAY['test-gk-ger-01'] WHERE id = 'cccccccc-0000-4000-c000-000000000002'`, [DRAFT_LEAGUE]);
    const before = await stored(team);
    const draft = { team, league: DRAFT_LEAGUE, round: null };
    const answer = await confirm([], ['test-def-ger-01', 'test-gk-ger-01'], { ...draft, others: 0 });
    assert.deepEqual([answer.code, answer.player_id], ['PLAYER_TAKEN', 'test-gk-ger-01']);
    assert.deepEqual(await stored(team), before);
    assert.equal((await confirm([], ['test-def-ger-01', 'test-gk-ger-01'], { ...draft, others: 1 })).ok, true, 'allowed once sharing is');
  });

  it('nobody can call it around the app', async () => {
    await assert.rejects(as(ANA, `SELECT execute_transfers_atomic($1, '{}', ARRAY['test-gk-ger-01'], '{}', 99, 99, $2, NULL)`, [TEAM, LEAGUE]), /permission denied/);
  });
});
