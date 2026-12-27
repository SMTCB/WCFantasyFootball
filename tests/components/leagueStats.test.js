import { describe, expect, it } from 'vitest';
import { leagueNumbers } from '../../src/lib/leagueStats';

const players = [['k', 'GK', 5], ['K', 'GK', 4], ['d', 'DEF', 5], ['m', 'MID', 8], ['M', 'MID', 6], ['f', 'FWD', 10]].map(([id, position, price]) => ({ id, name: id.toUpperCase(), position, price }));
const round = (n, total, more = {}) => ({ squad_id: 's1', matchday_id: `T-r${n}`, total, points_breakdown: { effective_xi: ['k', 'd', 'm', 'f'], bench_players: ['K', 'M'], effective_captain_id: 'f', ...more } });
const scored = (fixture_id, all) => Object.entries(all).map(([player_id, fantasy_points]) => ({ player_id, fixture_id, fantasy_points, minutes_played: 90 }));
const numbers = ({ total = 0, points = [], stats = [], over = ['T-r1', 'T-r2', 'T-r10'], members = [{ user_id: 'ana', username: 'Ana', total_points: total }] } = {}) => leagueNumbers({
  members, squads: [{ id: 's1', user_id: 'ana', players: ['k', 'd', 'm', 'f', 'K', 'M'], starting_xi: ['k', 'd', 'm', 'f'] }],
  points, players, stats, rounds: { a: 'T-r1', b: 'T-r1', c: 'T-r2', d: 'T-r10' }, over: new Set(over),
});

describe('the league statistics', () => {
  it('counts every manager in the total, the average and the leader', () => {
    const members = Array.from({ length: 12 }, (_, i) => ({ user_id: `u${i}`, username: `U${i}`, total_points: 12 - i }));
    expect(numbers({ members }).head).toEqual({ total: 78, average: 7, leader: 12, rounds: 0 });
  });

  it('puts round 10 after round 2, and lets a round below zero count', () => {
    const { progress, best } = numbers({ points: [round(10, 7), round(2, -3), round(1, 5)] });
    expect(progress).toMatchObject({ rounds: ['T-r1', 'T-r2', 'T-r10'], lines: [{ username: 'Ana', points: [5, 2, 9] }] });
    expect(best).toMatchObject([{ points: 7, round: 'T-r10' }]);
  });

  it('shows where the points came from: the captain and the Joker at their position, bets apart', () => {
    // keeper 2, back 6, captain 3 three times, Joker M 4 twice: 25, less 4 for an extra transfer. And 9 from bets.
    const [ana] = numbers({ total: 30, points: [round(1, 21, { is_triple_captain: true, joker_player_id: 'M', transfer_penalty_deduction: 4 })], stats: scored('a', { k: 2, d: 6, f: 3, M: 4 }) }).totals;
    expect(ana).toMatchObject({ total: 30, other: 9, transferCosts: 4, unplaced: 0, parts: { GK: 1, DEF: 5, MID: 6, FWD: 9 } });
  });

  it('adds up two matches of a round before rounding', () => {
    const { captains } = numbers({ points: [round(1, 0)], stats: [...scored('a', { f: 1.4, d: 2 }), ...scored('b', { f: 1.4 })] });
    expect(captains[0]).toMatchObject({ hits: 1, rate: 1, rounds: [{ captain: 'F', points: 3, best: 2, hit: true }] });
  });

  it('a captain who was not the best is no hit, and a round being played does not count', () => {
    const { captains, bench } = numbers({ points: [round(1, 0), round(2, 0)], stats: scored('a', { f: 2, m: 6 }), over: ['T-r1'] });
    expect(captains).toMatchObject([{ hits: 0, rounds: [{ round: 'T-r1', points: 2, best: 6, hit: false }] }]);
    expect(bench[0].rounds.map(r => r.round)).toEqual(['T-r1']);
  });

  it('a keeper on the bench only replaces the keeper', () => {
    const missed = all => numbers({ points: [round(1, 0)], stats: scored('a', all) }).bench[0].rounds[0].points;
    expect(missed({ k: 5, K: 9, d: 1, m: 1, f: 1, M: 0 })).toBe(4);
    expect(missed({ k: 9, K: 8, d: 1, m: 5, f: 2, M: 4 })).toBe(3);
    expect(missed({ k: 9, d: 5, m: 5, f: 5, M: 5 })).toBe(0);
  });

  it('value is points for each million, of players in an eleven who have played', () => {
    const { managerValue, playerValue } = numbers({ total: 56, stats: scored('a', { f: 20, k: 1, M: 30 }) });
    expect(managerValue).toMatchObject([{ username: 'Ana', cost: 28, value: 2 }]);
    expect(playerValue.map(p => [p.name, p.value, p.owners])).toEqual([['F', 2, ['Ana']], ['K', 0.2, ['Ana']]]);
  });
});
