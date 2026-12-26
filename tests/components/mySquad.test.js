// Who starts and what everyone scored on My team, worked out from the database rows.
import { describe, it, expect } from 'vitest';
import { mySquad, startingEleven } from '../../src/lib/mySquad';

const cfg = { minFormation: { GK: 1, DEF: 3, MID: 2, FWD: 1 }, budgetTotal: 100 };
// 'G' or 'g': a capital starts, a small letter is on the bench. Ids follow the order.
const POS = { g: 'GK', d: 'DEF', m: 'MID', f: 'FWD' };
const squadOf = letters => [...letters].map((l, i) => ({ id: `p${i + 1}`, position: POS[l.toLowerCase()], isBench: l !== l.toUpperCase() }));
const formation = ({ pitch }) => ['GK', 'DEF', 'MID', 'FWD'].map(pos => pitch.filter(p => p.position === pos).length).join('-');

describe('the starting eleven', () => {
  it('stays as it is when it is valid', () => {
    const r = startingEleven(squadOf('GgDDDDdMMMMmFFf'), cfg.minFormation);
    expect([formation(r), r.changed]).toEqual(['1-4-4-2', false]);
  });
  it('is repaired when it breaks a rule', () => {
    expect(formation(startingEleven(squadOf('GGDDDDdMMMMmFff'), cfg.minFormation))).toBe('1-5-4-1'); // two keepers
    expect(formation(startingEleven(squadOf('GgDDDDDMMMMMfff'), cfg.minFormation))).toBe('1-5-4-1'); // no forward
  });
  it('has a goalkeeper, also when eleven others were bought first', () => {
    expect(formation(startingEleven(squadOf('DDDDDMMMMFFggmf'), cfg.minFormation))).toBe('1-5-4-1');
  });
  it('brings the first forward in for the last one of the position with most to spare', () => {
    const r = startingEleven(squadOf('GgDDDDDMMMMMfff'), cfg.minFormation);
    expect(r.changed).toBe(true);
    expect(r.pitch.map(p => p.id)).toContain('p13');
    expect(r.bench.map(p => p.id)).toEqual(['p2', 'p14', 'p15', 'p12']);
  });
  it('does what it can with a few players', () => {
    const r = startingEleven(squadOf('Gdm'), cfg.minFormation);
    expect([r.pitch.length, r.bench.length]).toEqual([3, 0]);
  });
});

describe('my squad', () => {
  const ids = squadOf('GgDDDDdMMMMmFFf').map(p => p.id);
  const players = squadOf('GgDDDDdMMMMmFFf').map(({ id, position }) => ({ id, position, name: id, club: 'Home FC', price: 5 }));
  const xi = ids.filter((_, i) => ![1, 6, 11, 14].includes(i));
  const row = { id: 's1', matchday_id: 'M2', players: ids, starting_xi: xi, captain_id: 'p8', budget_remaining: 3.5, lineup_locks: { M1: ['p2'], M2: ['p7'] } };
  const fixtures = [{ id: 'f1', status: 'finished', home_team: 'Home FC', away_team: 'Away FC' }, { id: 'f2', status: 'live', home_team: 'X', away_team: 'Y' }];
  const stats = [
    { player_id: 'p8', fixture_id: 'f1', fantasy_points: 4.75 }, { player_id: 'p8', fixture_id: 'f2', fantasy_points: 3 },
    { player_id: 'p8', fixture_id: 'last round', fantasy_points: 9 }, { player_id: 'p7', fixture_id: 'f1', fantasy_points: 2 },
  ];
  const see = (squad = {}, more = {}) => mySquad({ squad: { ...row, ...squad }, players: [...players].reverse(), status: [], stats, fixtures, tripleCaptain: false, cfg, ...more });
  const find = (r, id) => [...r.players, ...r.bench].find(p => p.id === id);

  it('counts the finished matches of this round, the captain twice or three times', () => {
    expect([find(see(), 'p8').points, find(see(), 'p8').rawPoints]).toEqual([10, 5]);
    expect(find(see({}, { tripleCaptain: true }), 'p8').points).toBe(15);
    expect(find(see({ captain_id: 'p7' }), 'p7').points).toBe(2); // a captain on the bench does not count twice
  });
  it('locks only who was taken off this round', () => {
    expect(see().bench.filter(p => p.isLineupLocked).map(p => p.id)).toEqual(['p7']);
  });
  it('saves only what the database does not know', () => {
    expect(see().toSave).toEqual({});
    expect(see({ captain_id: null }).toSave).toEqual({ captain_id: 'p1' });
    const fresh = see({ starting_xi: [] });
    expect(fresh.toSave.starting_xi).toEqual(fresh.players.map(p => p.id));
    expect(fresh.toSave.starting_xi).toHaveLength(11);
  });
  it('leaves out a starter who is no longer in the squad', () => {
    const r = see({ starting_xi: ['sold', ...xi.slice(1)] });
    expect(r.players).toHaveLength(11);
    expect(r.toSave.starting_xi).not.toContain('sold');
  });
});
