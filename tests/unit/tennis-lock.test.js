// Tennis picks lock when the countdown ends, also when no admin has started the tournament yet.
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getClient, closeClient, beginTx, rollbackTx, callRpc, query } from './helpers.js';

const USER = 'aaaaaaaa-0000-4000-a000-000000000001';
const YEAR = 2099;
const SLOTS = { p_tier1: 1, p_tier2a: 2, p_tier2b: 2, p_tier3a: 3, p_tier3b: 3, p_tier4a: 4, p_tier4b: 4 };

async function tournament(type, lockAt) {
  const [{ id }] = await query(`
    INSERT INTO tennis_tournaments (season_year, name, tournament_type, surface, start_date, end_date, status, sort_order, roster_lock_at)
    VALUES ($1, 'TEST_Open ' || gen_random_uuid(), $2, 'hard', CURRENT_DATE, CURRENT_DATE + 7, 'roster_open', 1, now() + $3::interval) RETURNING id`, [YEAR, type, lockAt]);
  const players = [];
  for (const [slot, tier] of Object.entries(SLOTS)) {
    const rows = await query('INSERT INTO tennis_tournament_players (tournament_id, player_name, tier) VALUES ($1, $2, $3) RETURNING id', [id, `TEST_${slot}`, tier]);
    players.push([slot, rows[0].id]);
  }
  return { id, players: Object.fromEntries(players) };
}

async function pickSquad(lockAt) {
  const { id, players } = await tournament('grand_slam', lockAt);
  return callRpc('submit_tennis_roster', { p_tournament_id: id, ...players }, { actingUserId: USER });
}

async function pickGroups(lockAt) {
  const { players } = await tournament('atp_finals', lockAt);
  const picks = [];
  for (let n = 1; n <= 12; n++) {
    await query("INSERT INTO tennis_atp_finals_matches (season_year, match_number, match_type, player_a_id, player_b_id) VALUES ($1, $2, 'group', $3, $4)",
      [YEAR, n, players.p_tier1, players.p_tier2a]);
    picks.push({ match_number: n, picked_player_id: players.p_tier1 });
  }
  return callRpc('submit_atp_finals_group_picks', { p_season_year: YEAR, p_picks: JSON.stringify(picks) }, { actingUserId: USER });
}

describe('tennis picks lock on time', () => {
  before(async () => { await getClient(); });
  after(async () => { await closeClient(); });
  beforeEach(async () => {
    await beginTx();
    await query('INSERT INTO tennis_seasons (year) VALUES ($1)', [YEAR]);
  });
  afterEach(async () => { await rollbackTx(); });

  it('a squad can be saved before the countdown ends, not after', async () => {
    assert.ok((await pickSquad('1 hour')).locked_at);
    assert.ok((await pickSquad(null)).locked_at, 'no lock time: the status decides');
    await assert.rejects(pickSquad('-1 minute'), /ROSTER_LOCKED/);
  });

  it('ATP Finals group picks can be saved before the countdown ends', async () => {
    assert.equal((await pickGroups('1 hour')).locked_count, 12);
  });

  it('ATP Finals group picks cannot be saved after it', async () => {
    await assert.rejects(pickGroups('-1 minute'), /GROUP_PICKS_LOCKED/);
  });

  it('the semi-finals can be picked first, the final once its players are known, and nothing that was played', async () => {
    const { id, players: p } = await tournament('atp_finals', null);
    await query("UPDATE tennis_tournaments SET status = 'qf_captain_open' WHERE id = $1", [id]);
    const match = (n, type, a, b) => query(`INSERT INTO tennis_atp_finals_matches (season_year, match_number, match_type, player_a_id, player_b_id) VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (season_year, match_number) DO UPDATE SET player_a_id = EXCLUDED.player_a_id, player_b_id = EXCLUDED.player_b_id`, [YEAR, n, type, a, b]);
    const pick = async (...picks) => {
      await query('SAVEPOINT pick');
      try {
        return (await callRpc('submit_atp_finals_knockout_picks', { p_season_year: YEAR, p_picks: JSON.stringify(picks.map(([n, who]) => ({ match_number: n, picked_player_id: who }))) }, { actingUserId: USER })).locked_count;
      } catch (e) { await query('ROLLBACK TO SAVEPOINT pick'); return e.message; }
    };
    await match(13, 'sf', p.p_tier1, p.p_tier2a);
    await match(14, 'sf', p.p_tier2b, p.p_tier3a);
    await match(15, 'final', null, null);

    assert.equal(await pick([13, p.p_tier1], [14, p.p_tier3a]), 2);
    assert.match(String(await pick([15, p.p_tier1])), /KNOCKOUT_MATCH_NOT_SEEDED/);
    assert.match(String(await pick([13, p.p_tier4a])), /INVALID_PICK_FOR_KNOCKOUT_MATCH/);

    await query('UPDATE tennis_atp_finals_matches SET winner_player_id = player_b_id, result_entered_at = now() WHERE season_year = $1 AND match_type = $2', [YEAR, 'sf']);
    await match(15, 'final', p.p_tier2a, p.p_tier3a);
    assert.match(String(await pick([13, p.p_tier2a])), /MATCH_ALREADY_DECIDED/);
    assert.equal(await pick([15, p.p_tier3a]), 1);
    const saved = await query('SELECT match_number n, picked_player_id p FROM tennis_atp_finals_picks WHERE season_year = $1 ORDER BY 1', [YEAR]);
    assert.deepEqual(saved, [{ n: 13, p: p.p_tier1 }, { n: 14, p: p.p_tier3a }, { n: 15, p: p.p_tier3a }]);
  });
});
