import { describe, expect, it } from 'vitest';
import { draftReports, mostWanted, movesByRound, namedIn } from '../../src/lib/leagueTransfers';

const move = (user_id, matchday_id, event_at, player_in, player_out) => ({ user_id, matchday_id, event_at, player_in, player_out });

describe('the transfers of a league', () => {
  it('newest round first, in it who moved last, and nothing from before the first round', () => {
    const rounds = movesByRound([
      move('ana', '1593-r9', '2026-12-01T10:00:00Z', 'a'), move('ben', '1593-r9', '2026-12-01T09:00:00Z', 'b'), move('ben', '1593-r9', '2026-12-02T09:00:00Z', null, 'c'),
      move('ana', '1593-r10', '2026-12-08T10:00:00Z', 'd'), move('ana', null, '2026-08-01T10:00:00Z', 'e'),
    ]);
    expect(rounds.map(r => [r.round, r.moves])).toEqual([[10, 1], [9, 3]]);
    expect(rounds[1].managers).toMatchObject([{ user_id: 'ben', ins: ['b'], outs: ['c'], latest: '2026-12-02T09:00:00Z' }, { user_id: 'ana', ins: ['a'] }]);
  });

  it('the most wanted are at most ten, most wished for first', () => {
    const ids = [...Array.from({ length: 12 }, (_, i) => `p${i}`), 'p7', 'p7', 'p3', null];
    expect(mostWanted(ids).slice(0, 2)).toEqual([{ id: 'p7', count: 3 }, { id: 'p3', count: 2 }]);
    expect(mostWanted(ids)).toHaveLength(10);
  });

  it('reads a report stored as an object or as text, and takes the last season draft', () => {
    const entry = (id, entry_type, published_at, bullets, full_data) => ({ id, entry_type, published_at, headline: id, bullets, full_data });
    const { season, rounds } = draftReports([
      entry('old', 'draft_report', '2026-08-01T00:00:00Z', [], { snake_order: ['x'] }), entry('new', 'draft_report', '2026-09-01T00:00:00Z', '[{"text":"hi"}]', { snake_order: ['ana'] }),
      entry('w1', 'wishlist_draft_report', '2026-10-01T00:00:00Z', 'broken', '{"round_number":5}'), entry('w2', 'wishlist_draft_report', '2026-11-01T00:00:00Z', null, null),
    ]);
    expect(season).toMatchObject({ id: 'new', bullets: [{ text: 'hi' }], snake_order: ['ana'] });
    expect(rounds).toMatchObject([{ id: 'w2', bullets: [] }, { id: 'w1', round_number: 5, bullets: [] }]);
  });

  it('looks up everybody a report names, once', () => {
    const report = { bullets: [{ player_id: 'a', winner_id: 'ana' }], pick_log: [{ player_id: 'a', user_id: 'ben' }], skip_log: [{ player_id: 'b', user_id: 'ana', picked_by: 'cat', owner_user_id: 'dan' }], submissions: [{ user_id: 'ben', target_ids: ['c'], drop_ids: ['d'] }], formation_safety_net: [{ user_id: 'eva', player_id: 'e' }], order: ['fay'], allocations: [{ user_id: 'gus' }] };
    const named = namedIn({ season: { bullets: [], snake_order: ['ivy'] }, rounds: [report] }, [{ user_id: 'hal', player_ids: ['f'] }]);
    expect([...named.players].sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    expect([...named.users].sort()).toEqual(['ana', 'ben', 'cat', 'dan', 'eva', 'fay', 'gus', 'hal', 'ivy']);
  });
});
