// What the matches of a tennis draw say about each player: how many rounds won, and where it ended.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { keepSeeds, missingSeeds, enoughToPick, lastEight, playersIn, roundName, standings, tierOf } from '../../supabase/functions/sync-tennis-results/draw.js';

const day = n => new Date(Date.UTC(2027, 0, 17 + n)).toISOString();
/** Plays a draw in which the lower number always wins. Number n is seed n; the best ones skip the first round if it is not full. */
function play(size, { until = 99, ...changes } = {}) {
  const bracket = 2 ** Math.ceil(Math.log2(size));
  let left = Array.from({ length: bracket }, (_, i) => (i < size ? i + 1 : null));
  const matches = [];
  for (let round = 1; left.length > 1 && round <= until; round++) {
    const next = [];
    for (let i = 0; i < left.length / 2; i++) {
      const [a, b] = [left[i], left[left.length - 1 - i]];
      if (b) matches.push({ player1Id: b, player2Id: a, match_winner: a, result_type: 'completed', date: day(round), ...changes });
      next.push(a);
    }
    left = next;
  }
  return matches;
}
const count = (results, name) => [...results.values()].filter(r => r.round_reached === name).length;

describe('a full draw of 128', () => {
  const results = standings(play(128), 128);
  it('ends with one champion, and half goes out in every round', () => {
    assert.deepEqual(['r128', 'r64', 'r32', 'r16', 'qf', 'sf', 'runner_up', 'champion'].map(n => count(results, n)), [64, 32, 16, 8, 4, 2, 1, 1]);
    assert.deepEqual(results.get(1), { rounds_won: 7, eliminated: false, round_reached: 'champion' });
    assert.deepEqual(results.get(2), { rounds_won: 6, eliminated: true, round_reached: 'runner_up' });
    assert.deepEqual(results.get(128), { rounds_won: 0, eliminated: true, round_reached: 'r128' });
  });
  it('counts a match that ended early or was not played, for both', () => {
    for (const how of ['retired', 'walkover']) assert.deepEqual(standings(play(128, { result_type: how }), 128), results);
  });
  it('does not mind the order, a match twice, or a match without a winner', () => {
    const matches = play(128);
    assert.deepEqual(standings([...matches].reverse().concat(matches[5], { ...matches[126], match_winner: null }), 128), results);
    const sameDay = play(128).map(m => ({ ...m, date: '2027-01-17' }));
    assert.deepEqual(Object.fromEntries(standings(sameDay, 128)), Object.fromEntries(results));
  });
});

describe('a draw in which the best seeds skip the first round', () => {
  it('96 players: a seed that loses its first match has won nothing, in the second round', () => {
    const matches = play(96, { until: 1 }).concat({ player1Id: 32, player2Id: 33, match_winner: 33, date: day(2) });
    assert.deepEqual(standings(matches, 96).get(32), { rounds_won: 0, eliminated: true, round_reached: 'r64' });
    assert.deepEqual(standings(matches, 96).get(33), { rounds_won: 2, eliminated: false, round_reached: null });
  });
  it('the champion of 96 won six matches, that of 56 five', () => {
    assert.deepEqual(standings(play(96), 96).get(1), { rounds_won: 6, eliminated: false, round_reached: 'champion' });
    assert.deepEqual(standings(play(56), 56).get(1), { rounds_won: 5, eliminated: false, round_reached: 'champion' });
    assert.equal(count(standings(play(56), 56), 'r64'), 24);
  });
});

describe('while it is being played', () => {
  it('the wins of those still in are known', () => {
    assert.deepEqual(standings(play(128, { until: 3 }), 128).get(5), { rounds_won: 3, eliminated: false, round_reached: null });
  });
  it('eight are left once the round of 16 is over, not before', () => {
    for (const size of [56, 96, 128]) {
      const roundOf16 = Math.ceil(Math.log2(size)) - 3;
      assert.equal(lastEight(standings(play(size, { until: roundOf16 }), size)), true, size);
      assert.equal(lastEight(standings(play(size, { until: roundOf16 }).slice(0, -1), size)), false, size);
    }
  });
  it('rounds are named from the end', () => {
    assert.deepEqual([roundName(1, 128), roundName(1, 96), roundName(1, 56), roundName(6, 56)], ['r128', 'r128', 'r64', 'runner_up']);
  });
});

describe('the players of a draw', () => {
  const side = (id, more) => ({ id, name: `P${id}`, countryAcr: 'POR', ...more });
  it('come out once, with the seed from whichever match has it', () => {
    const players = playersIn([
      { player1: side(1), player2: side(2), seed1: null, seed2: 'q' },
      { player1: side(1), player2: side(3), seed1: '7', seed2: null },
      { player1: side(4, { seed: 20 }), player2: null },
    ], 128);
    assert.deepEqual(players.map(p => [p.player_name, p.seed, p.tier]), [['P1', 7, 2], ['P2', null, 4], ['P3', null, 4], ['P4', 20, 3]]);
  });
  it('fall in four tiers, also when there are only 16 seeds', () => {
    const tiers = size => [1, 4, 5, 10, 11, 16, 17, 32, 33, null].map(seed => tierOf(seed, size));
    assert.deepEqual(tiers(128), [1, 1, 2, 2, 2, 2, 3, 3, 4, 4]);
    assert.deepEqual(tiers(96), tiers(128));
    assert.deepEqual(tiers(56), [1, 1, 2, 2, 3, 3, 4, 4, 4, 4]);
  });
  it('keep a seed that was known before, when the feed leaves it out later', () => {
    const now = [{ external_player_id: 1, seed: null, tier: 4 }, { external_player_id: 2, seed: 3, tier: 1 }, { external_player_id: 3, seed: null, tier: 4 }];
    const before = [{ external_player_id: 1, seed: 6 }, { external_player_id: 2, seed: 9 }, { external_player_id: 3, seed: null }];
    assert.deepEqual(keepSeeds(now, before, 128).map(p => [p.seed, p.tier]), [[6, 2], [3, 1], [null, 4]]);
  });
  it('say which seeds nobody has', () => {
    const seeds = n => Array.from({ length: n }, (_, i) => ({ seed: i + 1 }));
    assert.deepEqual(missingSeeds(seeds(32).filter(p => ![4, 30].includes(p.seed)), 128), [4, 30]);
    assert.deepEqual(missingSeeds(seeds(16), 56), []);
  });
  it('are enough to pick from only when every tier has some', () => {
    const field = n => Array.from({ length: n }, (_, i) => ({ tier: tierOf(i + 1, 128) }));
    assert.equal(enoughToPick(field(40)), true);
    assert.equal(enoughToPick(field(32)), false);
    assert.equal(enoughToPick([]), false);
  });
});
