import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useLoaded } from '../../src/hooks/useLoaded';
import { ranked, teamBehind, teamLines, tradesByRound } from '../../src/lib/roundReport';

const squad = { id: 's1', user_id: 'ana', players: ['g', 'd', 'm', 'f', 'x'], starting_xi: ['g', 'd', 'm', 'f'], captain_id: 'f' };
const players = [['f', 'FWD'], ['m', 'MID'], ['g', 'GK'], ['d', 'DEF'], ['x', 'MID'], ['j', 'FWD']].map(([id, position]) => ({ id, name: id, position }));
const scored = (player_id, fantasy_points, more) => ({ player_id, fantasy_points, minutes_played: 90, ...more });
const show = lines => lines.map(l => `${l.id}${l.points ?? '-'}`).join(' ');

describe('the round report', () => {
  it('adds points won on bets, and puts a manager without points last', () => {
    const lines = ranked({
      round: 'T-r2', trades: { s3: { 'T-r2': -5 } },
      squads: [{ id: 's1', user_id: 'ana' }, { id: 's2', user_id: 'ben' }, { id: 's3', user_id: 'cleo' }],
      points: [{ squad_id: 's2', total: '30' }, { squad_id: 's3', total: -2, points_breakdown: { transfer_penalty_deduction: 4 } }],
      bets: { cleo: { 'T-r2': { total: 40, bets: [] }, 'T-r1': { total: 100, bets: [] } } },
    });
    expect(lines.map(l => [l.squad.user_id, l.points, l.penalty, l.traded])).toEqual([['cleo', 38, 4, -5], ['ben', 30, 0, 0], ['ana', null, 0, 0]]);
  });

  it('points of a trade go from one team to the other, in the round that closes next', () => {
    const rounds = [['T-r1', '2026-10-01'], ['T-r2', '2026-10-08']].map(([matchday_id, deadline_at]) => ({ matchday_id, deadline_at }));
    const trade = (from, to, points_sweetener, resolved_at) => ({ proposer_squad_id: from, target_squad_id: to, points_sweetener, resolved_at });
    expect(tradesByRound([trade('a', 'b', 5, '2026-09-30'), trade('b', 'a', 2, '2026-10-02'), trade('a', 'b', 3, '2026-10-20')], rounds))
      .toEqual({ a: { 'T-r1': -5, 'T-r2': -1 }, b: { 'T-r1': 5, 'T-r2': 1 } });
  });

  it('a settled round shows the team that was scored, not the one of today', () => {
    const team = teamBehind({ ...squad, players: ['q'], starting_xi: ['q'], captain_id: 'q' }, {
      effective_xi: ['g', 'x', 'm', 'f'], bench_players: ['d', 'j'], effective_captain_id: 'm', captain_reassigned: true, is_triple_captain: true, joker_player_id: 'j', auto_subs: [{ out: 'd', in: 'x' }],
    });
    const { played, bench } = teamLines(team, players, [scored('m', 2.6), scored('j', 4), scored('x', 1)]);
    expect(show(played)).toBe('g- x1 m9 f- j8');
    expect(played.filter(p => p.cameIn).map(p => p.id)).toEqual(['x']);
    expect(played.find(p => p.captain)).toMatchObject({ id: 'm', times: 3, armbandMoved: true });
    expect(show(bench)).toBe('d-');
  });

  it('while it is played: the last counted team, two matches added up, and the captain twice', () => {
    const team = teamBehind({ ...squad, starting_xi: ['x'] }, { live_xi: ['g', 'd', 'm', 'f'], live_players: squad.players });
    const { played, bench } = teamLines(team, players, [scored('f', 1.4, { goals: 1, breakdown: { goals: 5 } }), scored('f', 1.2, { goals: 1, breakdown: { goals: 5, saves: 1 } }), scored('x', 7)]);
    expect(show(played)).toBe('g- d- m- f6');
    expect(played[3].stats).toMatchObject({ goals: 2, minutes: 180, breakdown: { goals: 10, saves: 1 } });
    expect(show(bench)).toBe('x7');
  });

  for (const [when, mine, breakdown, captain, best = 5] of [
    ['the captain is not in the team', { ...squad, captain_id: 'gone' }, {}, 'm'],
    ['the Max Cap chip is played', squad, { is_max_cap: true }, 'm'],
    ['nobody has more than 0 points', { ...squad, captain_id: 'gone' }, {}, undefined, -1],
    ['nobody was made captain', { ...squad, captain_id: null }, {}, undefined],
  ]) {
    it(`the double goes where the points count it when ${when}`, () => {
      const { played } = teamLines(teamBehind(mine, breakdown), players, [scored('m', best), scored('f', -1)]);
      expect(played.find(p => p.captain)?.id).toBe(captain);
      expect(show(played)).toContain(captain ? 'm10' : `m${best}`);
    });
  }
});

describe('loading', () => {
  it('an answer for an earlier question is dropped, and a failure can be tried again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const waiting = {};
    const load = key => () => new Promise((resolve, reject) => { waiting[key] = { resolve, reject }; });
    const { result, rerender } = renderHook(({ key }) => useLoaded(key, load(key)), { initialProps: { key: 'one' } });
    const one = waiting.one;
    rerender({ key: 'two' });
    await act(async () => { waiting.two.resolve(2); one.resolve(1); });
    expect(result.current.data).toBe(2);
    rerender({ key: 'three' });
    expect(result.current.data).toBe(null);
    await act(async () => { waiting.three.reject(new Error('offline')); });
    expect(result.current.error.message).toBe('offline');
    act(() => result.current.retry());
    expect(result.current.error).toBe(null);
    await act(async () => { waiting.three.resolve(3); });
    expect(result.current.data).toBe(3);
    vi.restoreAllMocks();
  });
});
