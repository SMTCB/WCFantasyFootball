// Trades between two managers, and auctions that run out. The seed data has two teams in one league:
// Ana (SQUAD_A) and Ben (SQUAD_B), who share most players. The tests give each one the other lacks.
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getClient, closeClient, beginTx, rollbackTx, callRpc, query, queryOne } from './helpers.js';

const ANA = 'aaaaaaaa-0000-4000-a000-000000000001';
const BEN = 'aaaaaaaa-0000-4000-a000-000000000002';
const LEAGUE = 'bbbbbbbb-0000-4000-b000-000000000001';
const SQUAD_A = 'cccccccc-0000-4000-c000-000000000001'; // has test-def-arg-02, Ben does not
const SQUAD_B = 'cccccccc-0000-4000-c000-000000000002'; // has test-def-fra-01, Ana does not
const [HERS, HIS] = ['test-def-arg-02', 'test-def-fra-01'];

const team = id => queryOne('SELECT players, starting_xi, captain_id, budget_remaining::float AS budget FROM squads WHERE id = $1', [id]);
const offer = (hers, his, { cash = 0, points = 0 } = {}) => callRpc('submit_trade_proposal', {
  p_league_id: LEAGUE, p_proposer_squad_id: SQUAD_A, p_target_squad_id: SQUAD_B,
  p_proposer_player_id: hers, p_target_player_id: his, p_cash_sweetener: cash, p_points_sweetener: points,
}, { actingUserId: ANA });
const lastOffer = async () => (await queryOne('SELECT id FROM trade_proposals ORDER BY created_at DESC LIMIT 1')).id;
const accept = async (person = BEN) => callRpc('accept_trade_proposal', { p_proposal_id: await lastOffer() }, { actingUserId: person });

describe('trades', () => {
  before(getClient);
  after(closeClient);
  beforeEach(async () => {
    await beginTx();
    await query("DELETE FROM auction_listings");
    await query("DELETE FROM trade_proposals");
    await query("UPDATE matchday_deadlines SET deadline_at = NOW() + INTERVAL '1 day' WHERE tournament_id = 'TEST_429'");
  });
  afterEach(rollbackTx);

  it('an accepted trade swaps both players at once, on the pitch too', async () => {
    const before = [await team(SQUAD_A), await team(SQUAD_B)];
    assert.deepEqual(await offer(HERS, HIS, { cash: 1.5 }), { ok: true });
    assert.deepEqual([await team(SQUAD_A), await team(SQUAD_B)], before, 'an offer alone changes nothing');
    assert.equal((await accept(ANA)).ok, false, 'only the one it was offered to can accept');
    assert.deepEqual(await accept(), { ok: true });

    const [a, b] = [await team(SQUAD_A), await team(SQUAD_B)];
    const swapped = (list, out, into) => [...list.filter(p => p !== out), into].sort();
    assert.deepEqual([...a.players].sort(), swapped(before[0].players, HERS, HIS));
    assert.deepEqual([...b.players].sort(), swapped(before[1].players, HIS, HERS));
    assert.equal(a.budget, before[0].budget - 1.5);
    assert.equal(b.budget, before[1].budget + 1.5);
    assert.deepEqual([...a.starting_xi].sort(), swapped(before[0].starting_xi, HERS, HIS));
    assert.deepEqual([...b.starting_xi].sort(), swapped(before[1].starting_xi, HIS, HERS));
    assert.equal((await accept()).ok, false, 'an offer can be accepted once');
  });

  it('only players in the same position can be traded', async () => {
    assert.equal((await offer(HERS, 'test-mid-fra-01')).error, 'POSITION_MISMATCH');
    assert.equal((await query('SELECT 1 FROM trade_proposals')).length, 0);
  });

  it('nobody ends up with the same player twice', async () => {
    assert.equal((await offer(HERS, 'test-def-arg-01')).error, 'ALREADY_IN_SQUAD'); // both have him
    // Fine when it was offered, but by the time Ben says yes he already has the player.
    assert.equal((await offer(HERS, HIS)).ok, true);
    await query('UPDATE squads SET players = array_append(players, $1) WHERE id = $2', [HERS, SQUAD_B]);
    assert.equal((await accept()).error, 'ALREADY_IN_SQUAD');
  });

  it('a captain who is traded hands over the armband', async () => {
    await query('UPDATE squads SET captain_id = $1 WHERE id = $2', [HERS, SQUAD_A]);
    await offer(HERS, HIS);
    await accept();
    const a = await team(SQUAD_A);
    assert.ok(a.starting_xi.includes(a.captain_id), `the captain is ${a.captain_id}`);
  });

  it('points that are part of the deal stay moved when the table is worked out again', async () => {
    const points = async () => {
      for (const person of [ANA, BEN]) await queryOne('SELECT aggregate_league_member_points($1, $2)', [LEAGUE, person]);
      return Promise.all([ANA, BEN].map(async p => (await queryOne('SELECT total_points::float AS t FROM league_members WHERE league_id = $1 AND user_id = $2', [LEAGUE, p])).t));
    };
    const [a, b] = await points();
    await query('UPDATE league_members SET total_points = 100 WHERE league_id = $1', [LEAGUE]);
    assert.deepEqual(await offer(HERS, HIS, { points: 5 }), { ok: true });
    assert.deepEqual(await accept(), { ok: true });
    assert.deepEqual(await points(), [a - 5, b + 5]);
  });
});

describe('auctions that run out', () => {
  before(getClient);
  after(closeClient);
  beforeEach(beginTx);
  afterEach(rollbackTx);

  it('an auction closes by itself when its time is up', async () => {
    await query('DELETE FROM auction_listings');
    const list = async (player, hours, bidder = null) => (await queryOne(`INSERT INTO auction_listings
      (league_id, seller_id, player_id, starting_bid, current_bid, highest_bidder_id, status, deadline_at)
      VALUES ($1, $2, $3, 2, 2, $4, 'open', NOW() + $5 * INTERVAL '1 hour') RETURNING id`, [LEAGUE, SQUAD_B, player, bidder, hours])).id;
    const status = async id => (await queryOne('SELECT status FROM auction_listings WHERE id = $1', [id])).status;
    const won = await list(HIS, -1, ANA);
    const nobody = await list('test-mid-bra-01', -1);
    const running = await list('test-mid-bra-02', 1, ANA);

    await query('SELECT process_auction_deadlines()'); // what the timed job runs, see docs/blueprint/jobs.json
    assert.deepEqual([await status(won), await status(nobody), await status(running)], ['pending_confirmation', 'cancelled', 'open']);
  });
});
